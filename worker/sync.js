import { base64url } from "jose";

const pages = "https://8b4z5nr6nt-wq.github.io/DUO/";
const opaque = () =>
  base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
const valid = (value) => typeof value === "string" && /^[\w-]{43}$/.test(value);
const digest = async (value) =>
  base64url.encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  );
const fail = (status) => new Response(null, { status });
const limit = 8 * 1024 * 1024;

function storage(env, config) {
  return env.SYNC.get(env.SYNC.idFromName("github:" + config.id));
}

export function loginTarget(url, config) {
  const challenge = url.searchParams.get("sync");
  if (!valid(challenge)) return null;
  return {
    challenge,
    target:
      url.searchParams.get("app") === "private" ? config.origin + "/" : pages,
  };
}

// Only the verified OAuth callback can mint a grant. No GitHub credentials
// are sent to the app. A grant alone cannot be used outside the initiating tab.
export async function finishLogin(env, config, sync, login) {
  const response = await storage(env, config).fetch("https://internal/grant", {
    method: "POST",
    body: JSON.stringify({ challenge: sync.challenge, login }),
  });
  if (!response.ok) throw Error("grant");
  return sync.target + "#duo-sync=" + (await response.text());
}

export async function syncEndpoint(request, config, env) {
  const origin = request.headers.get("Origin");
  if (
    origin !== new URL(pages).origin &&
    origin !== config.origin &&
    !(origin === null && request.method === "GET")
  )
    return fail(403);
  const headers = new Headers({
    "Cache-Control": "private, no-store, no-transform",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
    "Access-Control-Allow-Origin": origin || config.origin,
    "Access-Control-Allow-Methods": "POST, GET, PUT, DELETE",
    "Access-Control-Allow-Headers":
      "Authorization, Content-Type, If-Match, If-None-Match",
    "Access-Control-Expose-Headers": "ETag",
  });
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (!["GET", "POST", "PUT", "DELETE"].includes(request.method))
    return fail(405);
  if (!env.SYNC) return new Response(null, { status: 503, headers });
  const res = await storage(env, config).fetch(request);
  for (const name of ["Content-Type", "ETag"])
    if (res.headers.has(name)) headers.set(name, res.headers.get(name));
  return new Response(res.body, { status: res.status, headers });
}

// One SQLite Durable Object per permitted GitHub ID. SQL operations after the
// last await run together, so two devices cannot both replace the same revision.
export class AccountSync {
  constructor(ctx) {
    this.db = ctx.storage;
    this.sql = this.db.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS credentials (hash TEXT PRIMARY KEY, challenge TEXT, login TEXT, expires INTEGER)",
    );
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY, revision INTEGER, data BLOB)",
    );
  }
  async fetch(req) {
    const sql = this.sql;
    const row = (query, ...args) => sql.exec(query, ...args).toArray()[0];
    if (req.method === "POST") {
      if (Number(req.headers.get("Content-Length")) > 1024) return fail(413);
      let input;
      try {
        input = await req.json();
      } catch {
        return fail(400);
      }
      const key = opaque(),
        hash = await digest(key);
      if (new URL(req.url).pathname === "/grant") {
        if (!valid(input?.challenge)) return fail(400);
        sql.exec("DELETE FROM credentials WHERE expires <= ?", Date.now());
        sql.exec(
          "INSERT INTO credentials VALUES (?,?,?,?)",
          hash,
          input.challenge,
          input.login,
          Date.now() + 300000,
        );
        return new Response(key);
      }
      if (!valid(input?.code) || !valid(input.verifier)) return fail(400);
      const code = await digest(input.code),
        challenge = await digest(input.verifier);
      const grant = row(
        "DELETE FROM credentials WHERE hash=? AND challenge=? AND expires>? RETURNING login",
        code,
        challenge,
        Date.now(),
      );
      if (!grant) return fail(401);
      const expires = Date.now() + 7 * 86400000;
      sql.exec(
        "INSERT INTO credentials VALUES (?,NULL,?,?)",
        hash,
        grant.login,
        expires,
      );
      return Response.json({ token: key, login: grant.login, expires });
    }
    const token = /^Bearer ([\w-]{43})$/.exec(
      req.headers.get("Authorization"),
    )?.[1];
    if (!token) return fail(401);
    const hash = await digest(token);
    const authorized = () =>
      row(
        "SELECT 1 FROM credentials WHERE hash=? AND challenge IS NULL AND expires>?",
        hash,
        Date.now(),
      );
    if (!authorized()) return fail(401);
    if (req.method === "DELETE") {
      sql.exec("DELETE FROM credentials WHERE hash=?", hash);
      return fail(204);
    }
    if (req.method === "GET") {
      const current = row("SELECT revision FROM snapshot WHERE id=0");
      if (
        current &&
        req.headers.get("If-None-Match") === '"' + current.revision + '"'
      )
        return new Response(null, {
          status: 304,
          headers: { ETag: '"' + current.revision + '"' },
        });
      const parts = sql
        .exec("SELECT revision,data FROM snapshot ORDER BY id")
        .toArray();
      const headers = {
        ETag: '"' + (parts[0]?.revision ?? 0) + '"',
        "Content-Type": "application/octet-stream",
      };
      return parts.length
        ? new Response(new Blob(parts.map((p) => p.data)), { headers })
        : new Response(null, { status: 204, headers });
    }
    if (req.method !== "PUT") return fail(405);
    if (Number(req.headers.get("Content-Length")) > limit) return fail(413);
    const data = await req.arrayBuffer();
    if (data.byteLength > limit) return fail(413);
    if (data.byteLength < 18 || new DataView(data).getUint16(0) !== 0x1f8b)
      return fail(400);
    if (!authorized()) return fail(401);
    const revision =
      row("SELECT revision FROM snapshot WHERE id=0")?.revision ?? 0;
    if (req.headers.get("If-Match") !== '"' + revision + '"') return fail(412);
    this.db.transactionSync(() => {
      sql.exec("DELETE FROM snapshot");
      for (let offset = 0; offset < data.byteLength; offset += 524288)
        sql.exec(
          "INSERT INTO snapshot VALUES (?,?,?)",
          offset,
          revision + 1,
          data.slice(offset, offset + 524288),
        );
    });
    return new Response(null, {
      status: 204,
      headers: { ETag: '"' + (revision + 1) + '"' },
    });
  }
}
