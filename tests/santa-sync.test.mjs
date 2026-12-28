import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, createWallet } from "../web/gift-wallet.mjs";
import { emptyLedger, replayAll, sameWallet } from "../web/gift-ledger.mjs";
import { checkBackup } from "../web/gift-wallet-core.mjs";
import { clearStore, createSync, readStore, recordOf, uploadRecord } from "../web/santa-sync.mjs";

const refuse = code => Object.assign(new Error(code), { code });

// The account server's contract, in memory. The real one is tested against PostgreSQL in new-knolstory.
function server() {
  const wallets = new Map();
  let active = null;
  const state = { wallets, get active() { return active && wallets.get(active); }, calls: 0, before: null, loseAnswer: false };
  state.api = async (path, body) => {
    state.calls += 1;
    await state.before?.(path);
    const [, , id, what, after] = path.split("/");
    if (path === "/wallets") { wallets.set(body.walletId, { walletId: body.walletId, profileId: body.profileId, ledger: emptyLedger(body.profileId), operations: [] }); return { seq: 0 }; }
    if (path === "/wallet") {
      if (!active) throw refuse("WALLET_NOT_FOUND");
      const w = wallets.get(active);
      return structuredClone({ walletId: active, seq: w.operations.length, profile: w.ledger.profile, deliveries: w.ledger.deliveries });
    }
    const wallet = wallets.get(id);
    if (!wallet) throw refuse("WALLET_CHANGED");
    if (what === "activate") {
      if (active !== body.replaces) throw refuse("WALLET_CHANGED");
      if (active) wallets.delete(active);
      active = id;
      return { walletId: id, seq: wallet.operations.length };
    }
    if (!body) return { operations: structuredClone(wallet.operations.slice(Number(after), Number(after) + 200)) };
    const known = wallet.operations.slice(body.seq, body.seq + body.operations.length);
    if (body.seq > wallet.operations.length || known.some((op, i) => op.operationId !== body.operations[i].operationId)
      || (known.length < body.operations.length && body.seq + known.length !== wallet.operations.length)) throw refuse("SEQ_CONFLICT");
    const fresh = body.operations.slice(known.length);
    const result = replayAll(wallet.ledger, fresh, { now: Date.now() });
    if (!result.ok) throw refuse("OPERATION_REFUSED");
    wallet.ledger = result.ledger;
    wallet.operations.push(...structuredClone(fresh));
    if (state.loseAnswer) { state.loseAnswer = false; throw refuse("OFFLINE"); }
    return { seq: body.seq + body.operations.length };
  };
  return state;
}

async function browser(remote) {
  const store = createMemoryStore();
  const wallet = createWallet(store, { channel: null });
  const sync = remote && createSync({ store, api: remote.api });
  return { store, wallet, sync,
    async punch(bundles) { const { receipt } = await wallet.startRun({ kind: "punch" }); return wallet.finishRun(receipt.runId, bundles); },
    async song(areaId) {
      const to = areaId ? { areaId, target: 3632 } : {};
      const { receipt } = await wallet.startRun({ kind: "delivery", songId: "carol", ...to });
      return wallet.finishRun(receipt.runId, 60, areaId, "great");
    } };
}
const agrees = async (remote, device) => {
  const local = await readStore(device.store);
  assert.ok(sameWallet(remote.active.ledger, local));
  assert.deepEqual(remote.active.operations.map(op => op.operationId), local.operations.map(op => op.operationId));
  assert.equal(local.mark.seq, remote.active.operations.length);
};

test("a browser record moves into the account once and arrives whole on another device", async () => {
  const remote = server();
  const guest = await browser();
  for (let i = 0; i < 130; i += 1) await guest.punch(i % 40);
  await guest.song("798");
  const record = recordOf(await readStore(guest.store));
  await uploadRecord(remote.api, record, null);
  assert.equal(remote.active.operations.length, 131);
  const before = await guest.wallet.summary();
  await clearStore(guest.store);
  assert.deepEqual([(await guest.wallet.summary()).owned, (await guest.wallet.history()).length], [5_000_000, 0]);
  const device = await browser(remote);
  assert.deepEqual(await device.sync.run(), { dropped: 0 });
  await agrees(remote, device);
  const after = await device.wallet.summary();
  for (const key of ["owned", "ready", "dispatched", "santaExp", "reindeerExp", "completedChild"]) assert.equal(after[key], before[key], key);
  // The file backup still works and still checks out from an account wallet.
  assert.equal(checkBackup(await device.wallet.exportBackup()).ok, true);
});

test("a record whose history does not add up is not offered to an account", async () => {
  const guest = await browser();
  await guest.punch(10);
  const data = await readStore(guest.store);
  data.profile.owned += 10_000;
  data.profile.earnedBundles += 1;
  assert.equal(recordOf(data), null);
});

test("play is saved in the background and a lost answer is not counted twice", async () => {
  const remote = server();
  await uploadRecord(remote.api, { profileId: "p", operations: [] }, null);
  const device = await browser(remote);
  await device.sync.run();
  await device.punch(30);
  remote.loseAnswer = true;
  await assert.rejects(device.sync.run(), { code: "OFFLINE" });
  assert.equal(await device.sync.unsent(), 1);
  await device.punch(12);
  await device.sync.run();
  assert.equal(await device.sync.unsent(), 0);
  await agrees(remote, device);
});

test("two devices that both played end with every round in one record", async () => {
  const remote = server();
  await uploadRecord(remote.api, { profileId: "p", operations: [] }, null);
  const [a, b] = [await browser(remote), await browser(remote)];
  await Promise.all([a.sync.run(), b.sync.run()]);
  await a.punch(30); await a.song(); await a.sync.run();
  await b.punch(50); await b.song("798"); await b.punch(7);
  assert.deepEqual(await b.sync.run(), { dropped: 0 });
  await agrees(remote, b);
  assert.equal(remote.active.operations.length, 5);
  await a.sync.run({ walletId: remote.active.walletId, seq: 5 });
  await agrees(remote, a);
});

test("a round that ends while the server's record is being read is kept, and a round in progress still settles", async () => {
  const remote = server();
  await uploadRecord(remote.api, { profileId: "p", operations: [] }, null);
  const [a, b] = [await browser(remote), await browser(remote)];
  await a.sync.run(); await b.sync.run();
  await a.punch(20); await a.sync.run();
  const open = await b.wallet.startRun({ kind: "punch" });
  let once = true;
  remote.before = async path => { if (once && path === "/wallet") { once = false; await b.punch(9); } };
  await b.sync.run({ walletId: remote.active.walletId, seq: 1 });
  assert.equal((await b.wallet.finishRun(open.receipt.runId, 33)).ok, true);
  await b.sync.run();
  assert.equal(remote.active.operations.length, 3);
  await agrees(remote, b);
});

test("a send that both devices made to the last children is settled once and the rest stays to send", async () => {
  const remote = server();
  await uploadRecord(remote.api, { profileId: "p", operations: [] }, null);
  const [a, b] = [await browser(remote), await browser(remote)];
  await a.song(); await a.sync.run(); await b.sync.run();
  const send = device => device.wallet.dispatch({ areaId: "798", amount: 3632, target: 3632 });
  await send(a); await send(b);
  await a.sync.run();
  assert.deepEqual(await b.sync.run(), { dropped: 1 });
  await agrees(remote, b);
  assert.equal((await b.wallet.deliveries())["798"], 3632);
});

test("replacing the account record moves every device to the new one", async () => {
  const remote = server();
  await uploadRecord(remote.api, { profileId: "p", operations: [] }, null);
  const a = await browser(remote);
  await a.sync.run(); await a.punch(20); await a.sync.run();
  const guest = await browser(); await guest.punch(77);
  await assert.rejects(uploadRecord(remote.api, recordOf(await readStore(guest.store)), null), { code: "WALLET_CHANGED" });
  await uploadRecord(remote.api, recordOf(await readStore(guest.store)), remote.active.walletId);
  await a.punch(5);
  await a.sync.run();
  await agrees(remote, a);
  assert.deepEqual(remote.active.operations.map(op => op.args.bundles), [77, 5]);
});

test("a page says why it was signed out only when a newer sign-in replaced it, and once", async () => {
  const { dismissElsewhere, signedOutElsewhere } = await import("../web/santa-account.mjs");
  const kept = new Map();
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) } });
  try {
    const now = { signedIn: false, replacedAt: 5 };
    for (const other of [null, { signedIn: false }, { signedIn: true, replacedAt: 5 }, { signedIn: false, replacedAt: "5" }]) assert.equal(signedOutElsewhere(other), false);
    assert.equal(signedOutElsewhere(now), true);
    dismissElsewhere(now);
    assert.deepEqual([signedOutElsewhere(now), signedOutElsewhere({ ...now, replacedAt: 6 })], [false, true]);
  } finally { if (before) Object.defineProperty(globalThis, "localStorage", before); else delete globalThis.localStorage; }
});

test("an old speed reward cannot block the next legitimate round or transfer on import", async () => {
  const remote = server();
  await uploadRecord(remote.api, { profileId: "p", operations: [] }, null);
  const device = await browser(remote);
  await device.sync.run();
  const run = await device.wallet.startRun({ kind: "delivery", songId: "carol", speed: 300 });
  await device.wallet.finishRun(run.receipt.runId, 60, "", "great");
  // A pre-update tab created a receipt without the time-based settlement marker.
  const old = [...device.store.tables.operations.values()].find(op => op.receipt.speed === 300);
  delete old.receipt.timeScaled;
  await device.punch(20);
  const guest = server();
  await uploadRecord(guest.api, { profileId: "guest", operations: (await readStore(device.store)).operations }, null);
  assert.equal(guest.active.operations.length, 1);
  assert.equal(guest.active.ledger.profile.ready, 0);
  const sync = createSync({ store: device.store, api: async (path, body) => {
    if (body?.operations?.some(op => op.receipt.speed === 300)) throw refuse("SPEED_NOT_REWARDED");
    return remote.api(path, body);
  } });
  assert.equal((await sync.run()).dropped, 1);
  await agrees(remote, device);
  assert.equal(remote.active.operations[0].receipt.kind, "punch");
  assert.equal(remote.active.ledger.profile.reindeerExp, 0);
  assert.equal(remote.active.ledger.profile.ready, 0);
});
