// Shared gift wallet for the menu, both games and the world map.
// One readwrite transaction reads the records a command needs, applies the pure rules and writes the result.
import { buildBackup, checkBackup, newId, newProfile, plan, PROFILE_KEY, readsFor, restoredProfile, summarize, CODES } from "./gift-wallet-core.mjs";

export { BACKUP_MAX_BYTES, checkBackup, SONG_LIMITS } from "./gift-wallet-core.mjs";

export const DB_NAME = "santa-gift-wallet";
const STORES = ["profile", "runs", "operations", "deliveries"];

// In-memory store with the same transaction shape. Used by tests and native tools; never as a silent fallback.
export function createMemoryStore() {
  const tables = Object.fromEntries(STORES.map(name => [name, new Map()]));
  let queue = Promise.resolve();
  return {
    tables,
    transact(step) {
      const result = queue.then(() => {
        const read = (store, key) => structuredClone(tables[store].get(key));
        const writes = [];
        const output = step({
          read,
          write: (store, key, value) => writes.push([store, key, structuredClone(value)]),
          clear: store => writes.push([store]),
        });
        for (const [store, key, value] of writes) {
          if (key === undefined) tables[store].clear();
          else tables[store].set(key, value);
        }
        return output;
      });
      queue = result.catch(() => {});
      return result;
    },
    get(store, key) {
      return queue.then(() => structuredClone(tables[store].get(key)));
    },
    all(store) {
      return Promise.resolve([...tables[store].values()].map(value => structuredClone(value)));
    },
    snapshot() {
      return queue.then(() => Object.fromEntries(STORES.map(name => [name, [...tables[name].values()].map(value => structuredClone(value))])));
    },
  };
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function createIndexedDbStore(factory = globalThis.indexedDB, name = DB_NAME) {
  if (!factory) throw Object.assign(new Error("IndexedDB unavailable"), { code: CODES.SAVE_UNAVAILABLE });
  const open = factory.open(name, 1);
  open.onupgradeneeded = () => {
    const db = open.result;
    for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
  };
  const db = await request(open);
  db.onversionchange = () => db.close();
  return {
    // IndexedDB needs all reads issued synchronously within the transaction, so the step runs in two phases:
    // collect read keys, then compute once every read has returned.
    transact(step) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORES, "readwrite");
        let output;
        let failed;
        tx.oncomplete = () => (failed ? reject(failed) : resolve(output));
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(failed ?? tx.error ?? new Error("Transaction aborted"));
        const keys = step.keys;
        const values = {};
        let pending = keys.length;
        const finish = () => {
          try {
            output = step.compute({
              read: (store, key) => values[store + "\u0000" + key],
              write: (store, key, value) => tx.objectStore(store).put(value, key),
              clear: store => tx.objectStore(store).clear(),
            });
          } catch (error) {
            failed = error;
            tx.abort();
          }
        };
        if (!pending) finish();
        for (const [store, key] of keys) {
          const req = tx.objectStore(store).get(key);
          req.onsuccess = () => {
            values[store + "\u0000" + key] = req.result;
            pending -= 1;
            if (!pending) finish();
          };
        }
      });
    },
    get(store, key) {
      return request(db.transaction(store, "readonly").objectStore(store).get(key));
    },
    async all(store) {
      return request(db.transaction(store, "readonly").objectStore(store).getAll());
    },
    // Every store from one readonly transaction, so a backup never mixes two moments.
    snapshot() {
      const tx = db.transaction(STORES, "readonly");
      return Promise.all(STORES.map(name => request(tx.objectStore(name).getAll())))
        .then(lists => Object.fromEntries(STORES.map((name, index) => [name, lists[index]])));
    },
  };
}

// Wallet API on top of a store. Results are delivered only after the transaction commits.
export function createWallet(store, { now = () => Date.now(), channel } = {}) {
  const listeners = new Set();
  const broadcast = channel === undefined && typeof BroadcastChannel === "function" ? new BroadcastChannel(DB_NAME) : channel;
  if (broadcast) broadcast.onmessage = event => listeners.forEach(listener => listener(event.data));

  function keysFor(command) {
    const reads = readsFor(command);
    const keys = [["profile", PROFILE_KEY]];
    if (reads.run) keys.push(["runs", reads.run]);
    if (reads.operation) keys.push(["operations", reads.operation]);
    if (reads.delivery) keys.push(["deliveries", reads.delivery]);
    return { reads, keys };
  }

  function run(command) {
    const { reads, keys } = keysFor(command);
    const compute = ({ read, write }) => {
      let profile = read("profile", PROFILE_KEY);
      if (!profile) {
        profile = newProfile(newId("profile"), now());
        write("profile", PROFILE_KEY, profile);
      }
      if (command.type === "summary") return { ok: true, receipt: { balances: summarize(profile, now()) } };
      const view = {
        profile,
        run: reads.run && read("runs", reads.run),
        operation: reads.operation && read("operations", reads.operation),
        delivery: reads.delivery && read("deliveries", reads.delivery),
      };
      const result = plan(command, view, now());
      if (!result.ok) return result;
      const { writes } = result;
      if (writes.profile) write("profile", PROFILE_KEY, writes.profile);
      if (writes.run) write("runs", writes.run.runId, writes.run);
      if (writes.operation) write("operations", writes.operation.operationId, writes.operation);
      if (writes.delivery) write("deliveries", writes.delivery.key, writes.delivery);
      return { ok: true, receipt: result.receipt, summary: summarize(writes.profile ?? profile, now()), changed: Boolean(writes.profile) };
    };
    // Memory stores accept one function; IndexedDB stores take keys up front.
    const step = Object.assign(compute, { keys, compute });
    return store.transact(step).then(result => {
      if (result.ok && result.changed) notify({ type: "changed", summary: result.summary });
      return result;
    });
  }

  function notify(message) {
    listeners.forEach(listener => listener(message));
    broadcast?.postMessage(message);
  }

  // Replace every record with a checked backup in one transaction. The old epoch's runs and tabs are refused afterwards.
  function restore(backup, options) {
    const checked = checkBackup(backup, options);
    if (!checked.ok) return Promise.resolve(checked);
    const compute = ({ read, write, clear }) => {
      const profile = restoredProfile(backup.profile, read("profile", PROFILE_KEY), now());
      for (const name of ["profile", "runs", "operations", "deliveries"]) clear(name);
      write("profile", PROFILE_KEY, profile);
      for (const row of backup.deliveries) write("deliveries", row.key, row);
      for (const op of backup.operations) write("operations", op.operationId, op);
      for (const record of backup.runs) write("runs", record.runId, record);
      return { ok: true, summary: summarize(profile, now()) };
    };
    const step = Object.assign(compute, { keys: [["profile", PROFILE_KEY]], compute });
    return store.transact(step).then(result => {
      notify({ type: "changed", summary: result.summary, restored: true });
      return result;
    });
  }

  async function exportBackup() {
    await run({ type: "summary" }); // makes sure a profile exists
    const data = await store.snapshot();
    return buildBackup({ profile: data.profile.find(row => row.key === PROFILE_KEY), deliveries: data.deliveries, operations: data.operations, runs: data.runs }, now());
  }

  return {
    // Tell every listener and tab that the stored records changed outside a command (account sync).
    announce: async () => notify({ type: "changed", summary: await run({ type: "summary" }).then(result => result.receipt.balances) }),
    summary: () => run({ type: "summary" }).then(result => result.receipt.balances),
    exportBackup,
    restore,
    command: run,
    startRun: options => run({ type: "startRun", runId: options.runId ?? newId("run"), ...options }),
    finishRun: (runId, bundles, areaId, grade) => run({ type: "finishRun", runId, bundles, ...(areaId ? { areaId } : {}), ...(grade ? { grade } : {}) }),
    cancelRun: runId => run({ type: "cancelRun", runId }),
    dispatch: options => run({ type: "dispatch", operationId: options.operationId ?? newId("send"), cohortId: "child", ...options }),
    async songReceipt(runId) {
      const op = await store.get("operations", "finish/" + runId);
      return op?.receipt.kind === "delivery" && op.receipt.arrival ? op.receipt : null;
    },
    // 산타 체육관: settled punch and song receipts, oldest first (기록판, 도장 날짜, 훈련 수첩).
    async history() {
      const rows = await store.all("operations");
      return rows.filter(op => op.kind === "finish" && ["punch", "delivery"].includes(op.receipt?.kind))
        .map(op => op.receipt).sort((a, b) => (a.revision ?? 0) - (b.revision ?? 0));
    },
    async deliveries(cohortId = "child") {
      const rows = await store.all("deliveries");
      return Object.fromEntries(rows.filter(row => row.cohortId === cohortId).map(row => [row.areaId, row.sent]));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let shared;
// Browser entry: one wallet per page, backed by IndexedDB. Rejects with SAVE_UNAVAILABLE when storage is blocked.
// Someone signed in gets their account's own database (web/santa-account.mjs); everyone else the wallet of this browser.
export function openWallet() {
  shared ??= import("./santa-account.mjs").then(module => module.openActiveWallet()).catch(error => {
    shared = undefined;
    throw Object.assign(error, { code: error.code ?? CODES.SAVE_UNAVAILABLE });
  });
  return shared;
}

export const formatGifts = value => new Intl.NumberFormat("ko-KR").format(value);

// Short Korean amount for tight UI: 4,480,000 → "448만", 516,368 → "51.6만".
export function shortGifts(value) {
  if (value >= 100_000_000) return trim(value / 100_000_000) + "억";
  if (value >= 10_000) return trim(value / 10_000) + "만";
  return formatGifts(value);
}

function trim(number) {
  const fixed = number >= 100 ? Math.floor(number).toString() : (Math.floor(number * 10) / 10).toString();
  return fixed.replace(/\.0$/, "");
}
