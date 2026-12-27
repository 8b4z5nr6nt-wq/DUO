import { librarySnapshot, commitLibrary } from "./storage.js";
import {
  checkedLibrary,
  localChanges,
  localLibrary,
  mergeLibraries,
  same,
  syncKeys,
} from "./sync-model.js";

const server = "https://duo-private.6hm8jp7tv6.workers.dev";
const account = "sync:account",
  baseline = "sync:baseline";
const proofKey = "duo-sign-in";
const syncOnOpen = () =>
  ["#hub/home", "#hub/ten", "#hub/tenlog"].includes(location.hash);
export const safeView = () =>
  syncOnOpen() || ["#hub/sync", "#hub/settings", "#hub/data"].includes(location.hash);
const encode = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
let handoff,
  activity,
  timer,
  status = "",
  conflict = false;
const changed = () => window.dispatchEvent(new Event("sync-status"));

export async function login() {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = encode(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  sessionStorage.setItem(proofKey, verifier);
  const target = new URL("/auth/login", server);
  target.searchParams.set("sync", challenge);
  if (location.origin === server) target.searchParams.set("app", "private");
  handoff = undefined;
  location.assign(target);
  // In installed iOS apps the OAuth round trip can finish in Safari.
  setTimeout(changed, 1200);
}

export function takeGrant() {
  if (!location.hash.startsWith("#duo-sync=")) return;
  const code = location.hash.slice("#duo-sync=".length);
  history.replaceState(null, "", "#hub/sync");
  return code;
}

async function api(method, token, body, revision) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  if (revision)
    headers[method === "GET" ? "If-None-Match" : "If-Match"] = revision;
  if (body)
    headers["Content-Type"] =
      method === "POST" ? "application/json" : "application/octet-stream";
  const response = await fetch(server + "/auth/sync", {
    method,
    headers,
    body,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "strict-origin",
    signal: AbortSignal.timeout(25000),
  });
  if (response.status === 304 && method === "GET" && revision) return response;
  if (response.status === 401) {
    if (token) {
      const snapshot = await librarySnapshot([account]);
      const saved = snapshot[account];
      if (saved?.token === token)
        await commitLibrary(snapshot, {
          [account]: { login: saved.login, expires: 0 },
        });
    }
    throw Error(
      "ログインの有効期限が切れました。もう一度ログインしてください。",
    );
  }
  if (response.status === 413)
    throw Error(
      "同期できる容量を超えています。端末のバックアップを保存してください。",
    );
  if (response.status === 412) return null;
  if (!response.ok)
    throw Error(
      "同期サーバーに接続できませんでした。時間をおいて再度お試しください。",
    );
  return response;
}

async function signIn(code) {
  const verifier = sessionStorage.getItem(proofKey);
  if (!verifier && /^[-\w]{43}$/.test(code)) {
    handoff = code;
    setTimeout(() => {
      if (handoff === code) {
        handoff = undefined;
        changed();
      }
    }, 300000);
    throw Error(
      "ログインを始めたアプリに戻り、5分以内に連携コードを貼り付けてください。",
    );
  }
  if (!verifier || !/^[-\w]{43}$/.test(code))
    throw Error("ログインを始めたブラウザで、もう一度お試しください。");
  const res = await api("POST", null, JSON.stringify({ code, verifier }));
  const auth = await res.json();
  if (
    !/^[-\w]{43}$/.test(auth.token) ||
    typeof auth.login !== "string" ||
    !Number.isFinite(auth.expires)
  )
    throw Error("本人確認を完了できませんでした。");
  handoff = undefined;
  sessionStorage.removeItem(proofKey);
  await commitLibrary(await librarySnapshot([account]), { [account]: auth });
}

async function pack(data) {
  const file = new Blob([JSON.stringify(data)]);
  if (file.size > 64 * 1024 * 1024)
    throw Error("同期データが大きすぎます。バックアップを保存してください。");
  return new Response(
    file.stream().pipeThrough(new CompressionStream("gzip")),
  ).blob();
}
async function unpack(response) {
  if (response.status === 204) return null;
  let bytes = 0;
  const stream = response.body
    .pipeThrough(new DecompressionStream("gzip"))
    .pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          bytes += chunk.length;
          if (bytes > 64 * 1024 * 1024)
            throw Error("同期データのサイズが不正です。");
          controller.enqueue(chunk);
        },
      }),
    );
  return checkedLibrary(await new Response(stream).json());
}

async function exchange(preference) {
  const snapshot = await librarySnapshot([account, baseline, ...syncKeys]);
  const auth = snapshot[account],
    prev = snapshot[baseline];
  if (!auth?.token || !snapshot.library) return;
  if (!navigator.onLine)
    throw Error("オフラインです。接続が戻ると同期を再開します。");
  const local = localLibrary(snapshot);
  // Never replace a running quiz or an editor. While studying, push only
  // against the known cloud revision and defer incoming edits to the home page.
  const background = !safeView();
  if (background && (!prev?.revision || same(local, prev.data))) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = background
      ? null
      : await api("GET", auth.token, undefined, prev?.revision);
    const revision = background ? prev.revision : res.headers.get("ETag");
    if (!/^"\d+"$/.test(revision))
      throw Error("同期先のバージョンを確認できません。");
    const remote =
      background || res.status === 304 ? prev.data : await unpack(res);
    if (!remote && prev?.revision)
      throw Error(
        "前回の同期先を確認できません。バックアップを保存してください。",
      );
    const data =
      background || res.status === 304
        ? local
        : mergeLibraries(
            local,
            remote,
            prev?.data,
            preference,
            snapshot.library.seeded,
          );
    if (!background && !safeView()) {
      schedule();
      return;
    }
    let next = revision;
    if (!same(data, remote)) {
      const uploaded = await api("PUT", auth.token, await pack(data), revision);
      if (!uploaded) {
        if (background) return;
        if (preference)
          throw Error(
            "別の端末で更新されました。もう一度内容を確認してください。",
          );
        continue;
      }
      next = uploaded.headers.get("ETag");
      if (!/^"\d+"$/.test(next))
        throw Error("保存結果を確認できません。もう一度同期してください。");
    }
    const updates = localChanges(snapshot, local, data);
    const refresh = Object.keys(updates).length > 0;
    if (refresh && !safeView()) {
      schedule();
      return;
    }
    await commitLibrary(snapshot, {
      ...updates,
      [baseline]: { revision: next, data, at: Date.now() },
    });
    if (refresh) window.dispatchEvent(new Event("sync-applied"));
    status = "同期が完了しました。";
    conflict = false;
    return;
  }
  throw Error("別の端末が同期中です。少し待ってからお試しください。");
}

async function disconnect() {
  const snapshot = await librarySnapshot([account]);
  const token = snapshot[account]?.token;
  await commitLibrary(snapshot, { [account]: {} });
  status = "同期を停止しました。この端末の学習データは残ります。";
  conflict = false;
  if (token)
    try {
      await api("DELETE", token);
    } catch {
      status =
        "この端末の同期を停止しました。サーバーのログインは最長7日で失効します。";
    }
}

export function runSync({ code, logout, preference } = {}) {
  if (activity) return activity;
  clearTimeout(timer);
  const work = async () => {
    if (logout) return disconnect();
    if (code !== undefined) await signIn(code);
    await exchange(preference);
  };
  activity = (
    navigator.locks ? navigator.locks.request("duo-sync", work) : work()
  )
    .catch((e) => {
      conflict = e.name === "SyncConflict";
      status =
        e.name === "Error" || conflict
          ? e.message
          : "同期できませんでした。端末のデータは残っています。通信状況や空き容量を確認してください。";
      if (location.hash !== "#hub/sync")
        window.dispatchEvent(
          new CustomEvent("sync-warning", {
            detail: status + " 設定の「アカウント同期」を確認してください。",
          }),
        );
    })
    .finally(() => {
      activity = null;
      changed();
    });
  changed();
  return activity;
}

function schedule(delay = 4000) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    let auth;
    try {
      auth = (await librarySnapshot([account]))[account];
    } catch {
      return;
    }
    if (!auth?.token || conflict || !navigator.onLine || handoff) return;
    if (auth.expires <= Date.now()) {
      if (!status && safeView())
        window.dispatchEvent(
          new CustomEvent("sync-warning", {
            detail:
              "同期を再開するには「設定」→「アカウント同期」で再ログインしてください。",
          }),
        );
      status = "ログインの有効期限が切れました。";
      return;
    }
    if (activity) {
      schedule();
      return;
    }
    await runSync();
  }, delay);
}

export function startSync(code) {
  if (code !== undefined) void runSync({ code });
  else if (syncOnOpen()) schedule(350);
  window.addEventListener("hashchange", () => {
    if (syncOnOpen()) schedule(350);
  });
  window.addEventListener("online", () => schedule(500));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && location.hash === "#hub/sync") changed();
    else if (!document.hidden && safeView()) schedule(500);
  });
  window.addEventListener("study-saved", () => schedule());
  window.addEventListener("library-commit", ({ detail }) => {
    if (!detail.includes(baseline) && detail.some((k) => syncKeys.includes(k)))
      schedule();
  });
}

export async function syncView() {
  const values = await librarySnapshot([account, baseline]);
  const auth = values[account];
  let pending = false;
  try {
    pending = !!sessionStorage.getItem(proofKey);
  } catch {
    /* Storage may be unavailable. */
  }
  return {
    pending,
    handoff,
    user: auth?.login,
    expired: auth?.expires <= Date.now(),
    at: values[baseline]?.at,
    busy: !!activity,
    status,
    conflict,
  };
}
