import { mergeTen } from "./translation-history.js";
import { courses, itemId } from "./library-model.js";
import { exportLibrary, importPlan } from "./library-transfer.js";

export const syncKeys = [
  "library",
  ...Object.values(courses).map((c) => c.key),
];
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The wire format is a validated library backup. Local draft state, device
// credentials and the merge baseline are deliberately outside that format.
export function checkedLibrary(data) {
  if (data?.format !== "duo-library")
    throw Error("同期データの形式を確認できません。");
  const { changes } = importPlan(data, {});
  return exportLibrary(changes, changes.library);
}
export function localLibrary(snapshot) {
  return checkedLibrary(exportLibrary(snapshot, snapshot.library));
}
const byId = (x) => x.id;
function join(left = [], right = [], id = byId, combine = (a) => a) {
  const map = new Map(right.map((x) => [id(x), x]));
  for (const item of left) {
    const key = id(item);
    map.set(key, map.has(key) ? combine(item, map.get(key)) : item);
  }
  return [...map.values()];
}
const startOrder = (a, b) => a.started - b.started;
function longest(a, b) {
  if (a.attempts.length !== b.attempts.length)
    return a.attempts.length > b.attempts.length ? a : b;
  return a.ended && !b.ended ? a : b;
}

// A missing item on an unpaired device is not a deletion. Once paired,
// compare both sides with the last successful sync, including removed stars.
export function mergeLibraries(
  local,
  remote,
  base,
  preference,
  seeded = false,
) {
  if (!remote || same(local, remote)) return local;
  if (base && same(base, local)) return remote;
  const conflicts = [];
  function choose(a, b, old, initial = b) {
    if (same(a, b) || same(b, old)) return a;
    if (same(a, old)) return b;
    if (old === undefined) return initial;
    return a;
  }
  function fields(a = {}, b = {}, old = {}) {
    return Object.fromEntries(
      [...new Set([...Object.keys(b), ...Object.keys(a)])]
        .map((k) => [k, choose(a[k], b[k], old[k])])
        .filter(([, v]) => v !== undefined),
    );
  }
  function rows(a, b, previous = [], id, label) {
    const [left, right, before] = [a, b, previous].map(
      (list) => new Map(list.map((x) => [id(x), x])),
    );
    const result = [];
    for (const key of new Set([...right.keys(), ...left.keys()])) {
      const x = left.get(key),
        y = right.get(key),
        z = before.get(key);
      if (same(x, y) || same(x, z) || same(y, z)) {
        const value = choose(x, y, z);
        if (value) result.push(value);
        continue;
      }
      const content = (item) => {
        if (!item || id === byId) return item;
        const { favorite, ...rest } = item;
        return rest;
      };
      const l = content(x),
        r = content(y),
        o = content(z);
      let value;
      if ((!same(l, r) && !same(l, o) && !same(r, o)) || !x || !y) {
        conflicts.push(label + " " + key);
        value = preference === "local" ? x : y;
      } else value = choose(l, r, o);
      if (!value) continue;
      if (id === itemId) {
        const favorite = choose(
          !!x?.favorite,
          !!y?.favorite,
          z ? !!z.favorite : undefined,
          !!(x?.favorite || y?.favorite),
        );
        value = { ...value, favorite };
      }
      result.push(value);
    }
    return result;
  }
  const p = local.preferences,
    q = remote.preferences,
    r = base?.preferences;
  const preferences = {
    ...fields(p, q, r),
    tests:
      !base && seeded
        ? q.tests
        : rows(p.tests, q.tests, r?.tests, byId, "テスト"),
  };
  if (p.translations || q.translations)
    preferences.translations = mergeTen(p.translations, q.translations);
  const subjects = { ...remote.subjects };
  for (const [id, a] of Object.entries(local.subjects)) {
    const b = remote.subjects[id],
      old = base?.subjects[id];
    if (!b) {
      subjects[id] = a;
      continue;
    }
    const data = (subjects[id] = { ...b });
    if (a.settings || b.settings)
      data.settings = fields(a.settings, b.settings, old?.settings);
    const key = a.items ? "items" : "cards";
    data[key] = rows(a[key], b[key], old?.[key], itemId, courses[id].name);
    if (a.items) {
      data.sessions = join(a.sessions, b.sessions, byId, longest).sort(
        startOrder,
      );
      data.records = { ...b.records };
      for (const [k, v] of Object.entries(a.records)) {
        if (!data.records[k] || data.records[k].updated < v.updated)
          data.records[k] = v;
      }
    } else {
      data.cardHistory = join(
        a.cardHistory,
        b.cardHistory,
        (x) => x.started,
      ).sort(startOrder);
      data.ratings = fields(a.ratings, b.ratings, old?.ratings);
      if (id === "history") {
        const allowed = new Set(data.cards.map(itemId));
        data.ratings = Object.fromEntries(
          Object.entries(data.ratings).filter(([k]) => allowed.has(k)),
        );
        if (a.attempts || b.attempts) {
          data.attempts = join(a.attempts, b.attempts).sort(
            (x, y) => x.at - y.at,
          );
          for (const t of data.attempts)
            if (allowed.has("general:" + t.number))
              data.ratings["general:" + t.number] = t.rating;
        }
      } else {
        data.selectedDeck = choose(
          a.selectedDeck,
          b.selectedDeck,
          old?.selectedDeck,
        );
        data.cardCounts = { ...b.cardCounts };
        // A removed card may also have lost its assessment on the other device.
        for (const k of Object.keys(data.cardCounts)) {
          if (!Object.hasOwn(data.ratings, k)) delete data.cardCounts[k];
        }
        for (const [k, v] of Object.entries(a.cardCounts || {})) {
          if (!Object.hasOwn(data.ratings, k)) continue;
          const prev = old?.cardCounts?.[k],
            other = b.cardCounts?.[k];
          if (
            prev &&
            other &&
            v.total >= prev.total &&
            other.total >= prev.total
          )
            data.cardCounts[k] = {
              correct: v.correct + other.correct - prev.correct,
              total: v.total + other.total - prev.total,
            };
          else if (!other || other.total < v.total) data.cardCounts[k] = v;
        }
      }
    }
  }
  if (conflicts.length && !preference) {
    const error = Error(
      "同じ番号の内容が異なります（" +
        conflicts.length +
        "件）。" +
        conflicts.slice(0, 3).join("、") +
        "。競合した項目の優先先を選んでください。",
    );
    error.name = "SyncConflict";
    throw error;
  }
  return checkedLibrary({ ...remote, subjects, preferences });
}

export function localChanges(snapshot, local, merged) {
  const changes = {};
  if (!same(local.preferences, merged.preferences))
    changes.library = {
      ...snapshot.library,
      ...merged.preferences,
      seeded: false,
    };
  for (const [id, data] of Object.entries(merged.subjects)) {
    if (same(local.subjects[id], data)) continue;
    const { key } = courses[id];
    changes[key] = { ...snapshot[key], ...data };
  }
  return changes;
}
