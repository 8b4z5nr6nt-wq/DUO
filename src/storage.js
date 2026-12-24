import { dailyGoal, emptyState } from "./core.js";
export function createStorage(key, initialState) {
  let db,
    revision = 0;
  async function open() {
    if (db) db.close();
    db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("duo-personal", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("state");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () =>
        reject(Error("別のDUO画面を閉じてから再読み込みしてください。"));
    });
    db.onversionchange = () => db.close();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("state", "readonly"),
        r = tx.objectStore("state").get(key);
      r.onsuccess = () => {
        const value = r.result || initialState();
        revision = value._revision || 0;
        delete value._revision;
        resolve(value);
      };
      r.onerror = () => reject(r.error);
    });
  }
  function save(state) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction("state", "readwrite");
        const store = tx.objectStore("state");
        let error;
        const req = store.get(key);
        req.onsuccess = () => {
          try {
            if ((req.result?._revision || 0) !== revision) {
              error = Error(
                "別のDUO画面でデータが更新されました。この画面を再読み込みしてからやり直してください。",
              );
              error.name = "ConflictError";
              tx.abort();
              return;
            }
            store.put({ ...state, _revision: revision + 1 }, key);
          } catch (e) {
            error = e;
            tx.abort();
          }
        };
        tx.oncomplete = () => {
          revision++;
          window.dispatchEvent(new Event("study-saved"));
          resolve();
        };
        tx.onabort = () =>
          reject(error || tx.error || Error("保存が中断されました。"));
        tx.onerror = () => reject(error || tx.error);
      } catch (e) {
        reject(e);
      }
    });
  }
  return { open, save };
}
export const { open: openStorage, save: saveStorage } = createStorage(
  "current",
  emptyState,
);
export function storageMessage(e) {
  if (e?.name === "ConflictError") return e.message;
  return e?.name === "QuotaExceededError"
    ? "端末の保存容量が不足しています。バックアップ後、不要なデータや端末の空き容量を確認してください。保存は完了していません。"
    : `端末への保存に失敗しました。Safariの保存制限・空き容量を確認してください。保存前のデータは保持しています。${e?.message ? "（" + e.message + "）" : ""}`;
}

// Cross-subject views take a single consistent snapshot. Writes compare revisions
// inside the same transaction, including when restoring more than one subject.
let libraryDB;
async function getLibraryDB() {
  if (!libraryDB)
    libraryDB = new Promise((resolve, reject) => {
      const req = indexedDB.open("duo-personal", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("state");
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          libraryDB = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    }).catch((error) => {
      libraryDB = null;
      throw error;
    });
  return libraryDB;
}
export async function librarySnapshot(keys) {
  const db = await getLibraryDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("state"),
      values = Object.create(null);
    for (const key of keys) {
      const req = tx.objectStore("state").get(key);
      req.onsuccess = () => {
        values[key] = req.result;
      };
    }
    tx.oncomplete = () => resolve(values);
    tx.onabort = () => reject(tx.error);
  });
}
export async function commitLibrary(before, changes) {
  const db = await getLibraryDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("state", "readwrite"),
      store = tx.objectStore("state");
    let reason;
    for (const [key, value] of Object.entries(changes)) {
      const req = store.get(key);
      req.onsuccess = () => {
        if ((req.result?._revision || 0) !== (before[key]?._revision || 0)) {
          reason = Error(
            "別の画面で更新されました。この画面を開き直して内容を確認してください。",
          );
          tx.abort();
          return;
        }
        store.put(
          { ...value, _revision: (before[key]?._revision || 0) + 1 },
          key,
        );
      };
    }
    tx.oncomplete = () => {
      window.dispatchEvent(
        new CustomEvent("library-commit", { detail: Object.keys(changes) }),
      );
      resolve();
    };
    tx.onabort = () => reject(reason || tx.error);
  });
}

// Upgrade once in the same transaction as the marker. Later edits, including
// a deliberate return to 10, must survive reloads and backup restores.
export async function upgradeDailyGoal() {
  const db = await getLibraryDB();
  const marker = "upgrade:goal100";
  return new Promise((resolve, reject) => {
    const tx = db.transaction("state", "readwrite");
    const store = tx.objectStore("state");
    const check = store.get(marker);
    check.onsuccess = () => {
      if (check.result) return;
      for (const key of ["library", "current", "subject:geography", "subject:history"]) {
        const request = store.get(key);
        request.onsuccess = () => {
          const state = request.result;
          const settings = key === "library" ? state : state?.settings;
          if (!settings || (key !== "library" && settings.goal !== 10)) return;
          settings.goal = dailyGoal;
          state._revision = (state._revision || 0) + 1;
          store.put(state, key);
        };
      }
      store.put(true, marker);
    };
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}
