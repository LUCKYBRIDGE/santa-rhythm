import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, createWallet } from "../web/gift-wallet.mjs";
import { SONG_LIMITS } from "../web/gift-wallet-core.mjs";
import { byRevision, emptyLedger, rebase, replay, replayAll, sameWallet } from "../web/gift-ledger.mjs";
import { REGION_FIELDS, regions } from "../planning/world/data/regions.mjs";

const at = name => REGION_FIELDS.indexOf(name);
const targets = Object.fromEntries(regions.map(row => [row[at("id")], row[at("children")]]));
const START = Date.parse("2026-12-24T03:00:00Z");
const grades = ["perfect", "great", "good", "okay", "bad"];

// Play a long, repeatable mix of rounds, songs, destinations and sends through the real wallet.
async function play(steps, seed = 7) {
  const store = createMemoryStore();
  let now = START;
  const wallet = createWallet(store, { channel: null, now: () => now });
  let state = seed;
  const random = n => { state = (state * 1103515245 + 12345) % 2147483648; return state % n; };
  for (let i = 0; i < steps; i += 1) {
    now += 3_600_000;
    const kind = random(3);
    const area = ["410", "798", "768", "336"][random(4)];
    if (kind === 0) {
      const { receipt } = await wallet.startRun({ kind: "punch" });
      await wallet.finishRun(receipt.runId, random(200));
    } else if (kind === 1) {
      const songId = Object.keys(SONG_LIMITS)[random(6)];
      const load = Math.floor(SONG_LIMITS[songId] * [100, 150, 200][random(3)] / 100);
      const to = random(2) ? { areaId: area, target: targets[area] } : {};
      const run = await wallet.startRun({ kind: "delivery", songId, loadBundles: load, ...to });
      if (run.ok) await wallet.finishRun(run.receipt.runId, random(SONG_LIMITS[songId] + 1), to.areaId, grades[random(5)]);
    } else {
      const { ready } = await wallet.summary();
      if (ready) await wallet.dispatch({ areaId: area, amount: 1 + random(Math.min(ready, 50_000)), target: targets[area] });
    }
  }
  const data = await store.snapshot();
  const deliveries = Object.fromEntries(data.deliveries.map(row => [row.key, row.sent]));
  return { wallet, store, now, ledger: { profile: data.profile[0], deliveries }, operations: data.operations.sort(byRevision) };
}

test("replaying every stored operation from an empty ledger gives the wallet itself", async () => {
  for (const seed of [1, 7, 42]) {
    const { ledger, operations, now } = await play(300, seed);
    assert.ok(operations.length > 150);
    const result = replayAll(emptyLedger("x"), operations, { targets, now, maxPunch: 3000 });
    assert.equal(result.reason, undefined);
    assert.ok(sameWallet(result.ledger, ledger));
    assert.deepEqual(result.ledger.profile.vigor, ledger.profile.vigor);
    assert.equal(result.ledger.profile.revision, ledger.profile.revision);
  }
});

test("a changed receipt is refused where it was changed", async () => {
  const { operations, now } = await play(120);
  const options = { targets, now, maxPunch: 3000 };
  const punch = operations.findIndex(op => op.receipt.kind === "punch" && op.args.bundles > 0);
  const song = operations.findIndex(op => op.receipt.kind === "delivery" && op.args.bundles > 5);
  const send = operations.findIndex(op => op.kind === "dispatch");
  const edits = [
    [punch, op => { op.receipt.gifts += 10_000; }],
    [punch, op => { op.args.bundles = 1_000_000; }],
    [punch, op => { op.receipt.vigorExp += 1; }],
    [punch, op => { op.receipt.day = "2020-01-01"; }],
    [song, op => { op.receipt.strengthPct = 250; }],
    [song, op => { op.receipt.songId = "constructor"; }],
    [song, op => { op.args.bundles = 999; }],
    [send, op => { op.args.amount += 1; }],
    [send, op => { op.args.areaId = "nowhere"; }],
    [send, op => { op.args.target *= 2; }],
    [send, op => { op.receipt.at = now + 3 * 86_400_000; }],
    [send, op => { op.receipt.revision = 1; }],
    [send, op => { op.args.cohortId = "senior"; }],
  ];
  for (const [index, edit] of edits) {
    const copy = structuredClone(operations);
    edit(copy[index]);
    const result = replayAll(emptyLedger("x"), copy, options);
    assert.equal(result.ok, false, edit.toString());
    assert.equal(result.index, index, edit.toString());
  }
  for (const broken of [null, 3, {}, { operationId: "a", kind: "dispatch", args: {}, receipt: null }]) {
    assert.equal(replay(emptyLedger("x"), broken, options).ok, false);
  }
});

test("rebasing settles late operations again on the newer ledger and the result still replays", async () => {
  const first = await play(60, 3);
  const second = await play(40, 11);
  const base = replayAll(emptyLedger("x"), first.operations, { targets }).ledger;
  const { ledger, operations, dropped } = rebase(base, second.operations);
  assert.equal(operations.length + dropped, second.operations.length);
  assert.ok(operations.length > 20);
  const replayed = replayAll(base, operations, { targets });
  assert.equal(replayed.reason, undefined);
  assert.ok(sameWallet(replayed.ledger, ledger));
});

test("a send that no longer fits sends what is left, and one with nothing left is dropped", async () => {
  const store = createMemoryStore();
  const wallet = createWallet(store, { channel: null, now: () => START });
  const run = await wallet.startRun({ kind: "delivery", songId: "carol" });
  await wallet.finishRun(run.receipt.runId, 69, "", "okay");
  await wallet.dispatch({ areaId: "798", amount: 3_000, target: targets["798"] });
  const { operations } = await store.snapshot();
  const [song, send] = operations.sort(byRevision);
  const base = replayAll(emptyLedger("x"), [song], { targets }).ledger;
  const partly = { ...base, profile: { ...base.profile, ready: base.profile.ready - 2_000, dispatched: 2_000 }, deliveries: { "798/child": 2_000 } };
  assert.equal(rebase(partly, [send]).operations[0].args.amount, targets["798"] - 2_000);
  const full = { ...base, profile: { ...base.profile, ready: base.profile.ready - targets["798"], dispatched: targets["798"] }, deliveries: { "798/child": targets["798"] } };
  assert.deepEqual([rebase(full, [send]).operations.length, rebase(full, [send]).dropped], [0, 1]);
});
