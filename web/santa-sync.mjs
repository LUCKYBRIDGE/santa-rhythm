// Keeps one account wallet in step with the server (planning/world/account.md).
// The browser wallet is always written first; this file only sends what the server has not seen and brings in what it has.
import { newId, PROFILE_KEY } from "./gift-wallet-core.mjs";
import { byRevision, emptyLedger, rebase, replayAll, sameWallet } from "./gift-ledger.mjs";

// A 201-note delivery now includes its judgments. Keep even full 4 KB receipts below 256 KB.
export const BATCH = 60;
const PAGE = 200;
const rewarded = op => op.receipt?.kind !== "delivery" || (op.receipt.speed ?? 100) === 100 || op.receipt.timeScaled === true;
// The sync mark lives next to the profile: { key, walletId, seq, revision } of the last operation the server confirmed.
export const SYNC_KEY = "sync";
const uuid = () => newId("").slice(1);

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const deliveryRows = (deliveries, at) => Object.entries(deliveries).map(([key, sent]) => {
  const [areaId, cohortId] = key.split("/");
  return { key, areaId, cohortId, sent, updatedAt: at };
});

export async function readStore(store) {
  const data = await store.snapshot();
  return {
    profile: data.profile.find(row => row.key === PROFILE_KEY),
    mark: data.profile.find(row => row.key === SYNC_KEY),
    operations: data.operations.sort(byRevision),
    deliveries: Object.fromEntries(data.deliveries.map(row => [row.key, row.sent])),
  };
}

function transact(store, compute) {
  const step = Object.assign(compute, { keys: [["profile", PROFILE_KEY], ["profile", SYNC_KEY]], compute });
  return store.transact(step);
}

// Operations of a browser record in the form an account accepts, or null when the history does not add up to the wallet.
export function recordOf({ profile, operations, deliveries }) {
  if (!profile) return { profileId: newId("profile"), operations: [] };
  const replayed = replayAll(emptyLedger(profile.profileId), operations);
  if (!replayed.ok || !sameWallet(replayed.ledger, { profile, deliveries })) return null;
  return { profileId: profile.profileId, operations };
}

// Fill a new account wallet and switch the account to it in one step. A broken connection leaves the account as it was.
export async function uploadRecord(api, record, replaces) {
  // Historical account receipts stay intact. A device import is a new grant on the server.
  if (record.operations.some(op => !rewarded(op))) {
    const clean = rebase(emptyLedger(record.profileId), record.operations.filter(rewarded));
    record = { ...record, operations: clean.operations };
  }
  const walletId = uuid();
  await api("/wallets", { walletId, profileId: record.profileId });
  for (let seq = 0; seq < record.operations.length; seq += BATCH) {
    await api(`/wallets/${walletId}/operations`, { seq, operations: record.operations.slice(seq, seq + BATCH) });
  }
  return api(`/wallets/${walletId}/activate`, { seq: record.operations.length, replaces });
}

// Back to a first visit: used after this browser's record moved into an account.
export async function clearStore(store) {
  await transact(store, ({ clear }) => { for (const name of ["profile", "runs", "operations", "deliveries"]) clear(name); });
}

// onLate(n): n class rounds were kept for the player but reached the server after the class had closed.
// api(path, body?) resolves with the answer's data or rejects with { code }.
export function createSync({ store, api, onAdopted = () => {}, onLate = () => {} }) {
  let running;

  // Take the server's wallet as the base and settle this browser's unsent operations again after it.
  async function adopt() {
    for (let tries = 0; tries < 5; tries += 1) {
      const remote = await api("/wallet");
      const local = await readStore(store);
      const same = local.mark?.walletId === remote.walletId && local.mark.seq <= remote.seq;
      const known = same ? local.operations.filter(op => op.receipt.revision <= local.mark.revision) : [];
      const fetched = [];
      while (known.length + fetched.length < remote.seq) {
        const { operations } = await api(`/wallets/${remote.walletId}/operations/${known.length + fetched.length}`);
        if (!operations.length) break;
        fetched.push(...operations.slice(0, PAGE));
      }
      fetched.length = Math.min(fetched.length, remote.seq - known.length);
      if (known.length + fetched.length !== remote.seq) continue; // the record was replaced while it was being read
      const stored = new Set([...known, ...fetched].map(op => op.operationId));
      // Without a mark nothing here was ever confirmed, so everything is unsent.
      const unsent = local.operations.filter(op => op.receipt.revision > (local.mark?.revision ?? 0) && !stored.has(op.operationId));
      const settled = rebase({ profile: remote.profile, deliveries: remote.deliveries }, unsent.filter(rewarded));
      settled.dropped += unsent.filter(op => !rewarded(op)).length;
      const done = await transact(store, ({ read, write, clear }) => {
        const current = read("profile", PROFILE_KEY);
        if ((current?.revision ?? 0) !== (local.profile?.revision ?? 0)) return false; // a round ended meanwhile: look again
        // A run in progress keeps its epoch, so the round being played still settles.
        const profile = { ...settled.ledger.profile, key: PROFILE_KEY, epoch: current?.epoch ?? remote.profile.epoch };
        clear("operations");
        clear("deliveries");
        write("profile", PROFILE_KEY, profile);
        write("profile", SYNC_KEY, { key: SYNC_KEY, walletId: remote.walletId, seq: remote.seq, revision: remote.profile.revision });
        for (const op of [...known, ...fetched, ...settled.operations]) write("operations", op.operationId, op);
        for (const row of deliveryRows(settled.ledger.deliveries, Date.now())) write("deliveries", row.key, row);
        return true;
      });
      if (!done) continue;
      await onAdopted({ dropped: settled.dropped });
      return settled.dropped;
    }
    throw failure("SYNC_BUSY");
  }

  async function push() {
    for (;;) {
      const { mark, operations } = await readStore(store);
      const batch = operations.filter(op => op.receipt.revision > mark.revision).slice(0, BATCH);
      if (!batch.length) return;
      const { seq, late = 0 } = await api(`/wallets/${mark.walletId}/operations`, { seq: mark.seq, operations: batch });
      if (late) onLate(late);
      const revision = batch.at(-1).receipt.revision;
      await transact(store, ({ read, write }) => {
        const now = read("profile", SYNC_KEY);
        if (now.walletId === mark.walletId && now.seq < seq) write("profile", SYNC_KEY, { ...now, seq, revision });
      });
    }
  }

  // head: { walletId, seq } the server reported, when known. Without it only this browser's news is sent.
  async function cycle(head) {
    let dropped = 0;
    const { mark } = await readStore(store);
    if (!mark || (head && (head.walletId !== mark.walletId || head.seq > mark.seq))) dropped += await adopt();
    for (let tries = 0; ; tries += 1) {
      try {
        await push();
        return { dropped };
      } catch (error) {
        if (!["SEQ_CONFLICT", "WALLET_CHANGED", "SPEED_NOT_REWARDED"].includes(error.code) || tries === 3) throw error;
        dropped += await adopt();
      }
    }
  }

  return {
    // One cycle at a time in this page; a call during one waits for it and then runs, so nothing new is missed.
    run(head) {
      const next = (running ?? Promise.resolve()).catch(() => {}).then(() => cycle(head));
      running = next;
      return next;
    },
    async unsent() {
      const { mark, operations } = await readStore(store);
      return operations.filter(op => op.receipt.revision > (mark?.revision ?? 0)).length;
    },
  };
}
