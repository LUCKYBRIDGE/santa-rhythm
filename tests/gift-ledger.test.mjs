import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, createWallet } from "../web/gift-wallet.mjs";
import { checkBackup, SONG_LIMITS } from "../web/gift-wallet-core.mjs";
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
      const songs = Object.keys(SONG_LIMITS);
      const songId = songs[random(songs.length)];
      const speed = [100, 125, 150][random(3)];
      const load = Math.floor(SONG_LIMITS[songId] * [100, 150, 200][random(3)] / 100);
      const to = random(2) ? { areaId: area, target: targets[area] } : {};
      const run = await wallet.startRun({ kind: "delivery", songId, loadBundles: load, speed, ...to });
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
    [song, op => { op.receipt.speed = 200; }],
    [song, op => { op.receipt.speed = op.receipt.speed === 150 ? 125 : 150; }],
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

// 학급 모드: gifts of the class never move the player's own, growth is shared, and every check still adds up.
const ROUND = "11111111-1111-4111-8111-111111111111";
async function playClass() {
  const played = await play(60);
  const { wallet, store } = played;
  const before = await wallet.summary();
  assert.equal((await wallet.startRun({ kind: "delivery", songId: "silent", classRound: ROUND })).code, "INSUFFICIENT_STOCK");
  const punch = await wallet.startRun({ kind: "punch", classRound: ROUND });
  const collected = await wallet.finishRun(punch.receipt.runId, 120);
  const song = await wallet.startRun({ kind: "delivery", songId: "carol", classRound: ROUND });
  const sent = await wallet.finishRun(song.receipt.runId, 60, undefined, "great");
  const own = await wallet.startRun({ kind: "punch" });
  await wallet.finishRun(own.receipt.runId, 10);
  const data = await store.snapshot();
  return { ...played, before, collected, sent, after: await wallet.summary(), operations: data.operations.sort(byRevision),
    ledger: { profile: data.profile[0], deliveries: Object.fromEntries(data.deliveries.map(row => [row.key, row.sent])) } };
}

test("class rounds keep their own gifts, grow the same santa and replay exactly", async () => {
  const { before, collected, sent, after, operations, ledger, wallet, now } = await playClass();
  assert.deepEqual(collected.summary.class, { owned: collected.receipt.gifts, sent: 0 });
  assert.equal(collected.summary.owned, before.owned);
  assert.ok(collected.summary.santaExp > before.santaExp);
  assert.deepEqual(sent.summary.class, { owned: collected.receipt.gifts - 600_000, sent: sent.receipt.gifts });
  assert.deepEqual([sent.summary.owned, sent.summary.ready, sent.summary.dispatched], [before.owned, before.ready, before.dispatched]);
  assert.ok(sent.summary.reindeerExp > before.reindeerExp);
  assert.ok(after.owned > before.owned);
  const replayed = replayAll(emptyLedger("x"), operations, { targets, now, maxPunch: 3000 });
  assert.equal(replayed.reason, undefined);
  assert.ok(sameWallet(replayed.ledger, ledger));
  assert.equal(checkBackup(await wallet.exportBackup(), { targets }).ok, true);
  const moved = rebase(emptyLedger("x"), operations);
  assert.equal(moved.dropped, 0);
  assert.ok(sameWallet(moved.ledger, ledger));
});

test("a class receipt cannot be changed into own gifts or the other way round", async () => {
  const { operations, wallet, now } = await playClass();
  const options = { targets, now, maxPunch: 3000 };
  const at = operations.findIndex(op => op.args.classRound);
  const change = edit => { const copy = structuredClone(operations); edit(copy[at]); return replayAll(emptyLedger("x"), copy, options); };
  assert.equal(change(op => { delete op.args.classRound; }).ok, false);
  assert.equal(change(op => { op.args.classRound = "nope"; }).index, at);
  assert.equal(change(op => { op.args.areaId = "410"; }).index, at);
  const backup = await wallet.exportBackup();
  backup.profile.class.owned += 10_000;
  assert.equal(checkBackup(backup, { targets }).reason, "class");
  assert.equal((await wallet.startRun({ kind: "punch", classRound: "x" })).code, "INVALID_AMOUNT");
});

test("precision history survives backup, destination overflow and offline rebase, rejects inflated claims", async () => {
  const wallet = createWallet(createMemoryStore(), { channel: null });
  const areaId = "798";
  const { receipt: run } = await wallet.startRun({ kind: "delivery", songId: "saint", areaId, target: targets[areaId] });
  const noteAccuracy = Array(48).fill(950);
  const cmd = { type:"finishRun", runId:run.runId, bundles:48, grade:"perfect", areaId, noteAccuracy };
  for (const bad of [null, [], noteAccuracy.slice(1), [1001,...noteAccuracy.slice(1)], Array(48).fill(800)]) {
    assert.equal((await wallet.command({ ...cmd, noteAccuracy:bad })).code, "INVALID_AMOUNT");
  }
  const { receipt } = await wallet.command(cmd);
  assert.equal(receipt.gifts, 1860000);
  assert.equal(receipt.arrival.amount, targets[areaId]);
  assert.equal(receipt.balances.ready, receipt.gifts - targets[areaId]);
  assert.equal(receipt.exp.after, 372);
  assert.equal((await wallet.command({ ...cmd, noteAccuracy:Array(48).fill(1000) })).code, "RUN_CONFLICT");
  const backup = await wallet.exportBackup();
  assert.equal(checkBackup(backup, {targets}).ok, true);
  const base = emptyLedger(backup.profile.profileId);
  assert.equal(replay(base, backup.operations[0], {targets}).ok, true);
  const rebased = rebase(base, backup.operations);
  assert.deepEqual(rebased.operations[0].args.noteAccuracy, noteAccuracy);
  assert.equal(rebased.ledger.profile.reindeerExp, 372);
  for (const edit of [op => op.args.noteAccuracy[0]=0, op => op.receipt.precisionBundles++, op => op.receipt.precisionPct++, op => delete op.args.noteAccuracy]) {
    const forged = structuredClone(backup);
    edit(forged.operations[0]);
    assert.equal(checkBackup(forged,{targets}).ok, false);
    assert.equal(replay(base,forged.operations[0],{targets}).ok, false);
  }
});

test("mandatory review: unanswered, wrong and duplicate answers do not unlock a run", async () => {
  const w = createWallet(createMemoryStore(), {channel:null});
  const runId = "review1-punch-check";
  await w.startRun({kind:"punch",runId});
  const cmd = {type:"finishRun",runId,bundles:100};
  const stats = {opened:8,missed:12,empty:5};
  const a = [2,2,2,2,2], b = [-4,-4,4,-4,4], c = [6,6,6,6,6];
  assert.equal((await w.command(cmd)).code, "REVIEW_REQUIRED");
  for (const answers of [[],[a],[a,b,a],[a,b,[6,6,6,6,8]],[a,b,[0,0,0,0,0]]]) {
    assert.equal((await w.command({...cmd,review:{...stats,answers}})).code,"REVIEW_REQUIRED");
  }
  assert.equal((await w.summary()).owned,5000000);
  const review = {...stats,answers:[a,b,c]};
  const paid = await w.command({...cmd,review});
  assert.equal(paid.receipt.playPct,20);
  assert.equal(paid.receipt.reviewPct,25);
  assert.equal(paid.receipt.gifts,250000);
  assert.equal((await w.command({...cmd,review})).receipt.replayed,true);
  assert.equal((await w.summary()).owned,5250000);
  const data=await w.exportBackup();
  const base=emptyLedger(data.profile.profileId);
  assert.ok(checkBackup(data).ok && replay(base,data.operations[0]).ok);
  assert.equal(rebase(base,data.operations).ledger.profile.owned,5250000);
  delete data.operations[0].args.review;
  assert.equal(checkBackup(data).ok,false);
  assert.equal(replay(base,data.operations[0]).ok,false);
});

test("delivery review scales with initial choices and cannot override missed beats", async () => {
  const play = async (notes,grade,hits,answers) => {
    const w = createWallet(createMemoryStore(), {channel:null});
    const runId="review1-delivery-check";
    await w.startRun({kind:"delivery",songId:"joy",runId});
    const result=await w.command({type:"finishRun",runId,grade,bundles:hits,noteAccuracy:notes,review:{answers}});
    const data=await w.exportBackup();
    assert.ok(result.ok && checkBackup(data).ok);
    const base=emptyLedger(data.profile.profileId);
    assert.ok(replay(base,data.operations[0]).ok);
    assert.equal(rebase(base,data.operations).ledger.profile.ready,result.receipt.gifts);
    data.operations[0].receipt.reviewPct=77;
    assert.equal(replay(base,data.operations[0]).ok,false);
    return result.receipt;
  };
  const a=[2,2,2,2,2], b=[-4,-4,4,-4,4], c=[6,6,6,6,6];
  const full=await play(Array(100).fill(900),"great",100,[a]);
  const retry=await play(Array(100).fill(900),"great",100,[[2,4,4,2,2]]);
  const low=await play([...Array(30).fill(800),...Array(70).fill(0)],"bad",30,[a,b,c]);
  assert.deepEqual([full.reviewPct,retry.reviewPct,low.playPct],[25,5,20]);
  assert.equal(full.gifts,5400000);
  assert.equal(retry.gifts,4530000);
  assert.ok(low.gifts > 0 && low.gifts < full.gifts/20);
  assert.equal(full.exp.after,1080);
});

test("review2 requires two measured holds with silence, including on a perfect song",async()=>{
  const wallet=createWallet(createMemoryStore(),{channel:null});
  const runId="review2-delivery-solo";
  await wallet.startRun({kind:"delivery",runId,songId:"saint"});
  const cmd={type:"finishRun",runId,bundles:48,noteAccuracy:Array(48).fill(1000),grade:"perfect"};
  const valid=[-4,0,0,0,750,2250,3000];
  for(const review of [undefined,{answers:[[2,2,2,2,2]]},...[
    [4,4,0,4],[-4,0,0],[-4,0,0,0,750,780,1530],[-4,0,0,0,20,2250,3000],
    [-4,0,0,0,750,2250,3000,3110],[-4,0,0,0,750,2250,2500]
  ].map(row=>({version:2,answers:[row]}))]){
    assert.equal((await wallet.command({...cmd,review})).code,"REVIEW_REQUIRED");
  }
  const done={...cmd,review:{version:2,answers:[valid]}};
  assert.equal((await wallet.command(done)).receipt.reviewPct,25);
  assert.equal((await wallet.command(done)).receipt.replayed,true);
  const backup=await wallet.exportBackup();
  const base=emptyLedger(backup.profile.profileId);
  assert.ok(checkBackup(backup).ok && replay(base,backup.operations[0]).ok);
  assert.equal(rebase(base,backup.operations).ledger.profile.ready,backup.profile.ready);
  backup.operations[0].args.review.answers[0][4]=20;
  assert.equal(checkBackup(backup).ok,false);
  assert.equal(replay(base,backup.operations[0]).ok,false);
});

test("all follow-up tasks require valid completion and retries lower rewards",async()=>{
  const wallet=createWallet(createMemoryStore(),{channel:null});
  const runId="review2-punch-follow";
  await wallet.startRun({kind:"punch",runId});
  const attempt=answers=>wallet.command({type:"finishRun",runId,bundles:60,review:{version:2,opened:30,missed:30,empty:1,answers}});
  const hold=[4,0,1,0,1800,2700,3600];
  for(const row of [[6,1,0,500,6],[4,1,0,10,4],[-2,2,0,0],[-8,3,0,2],[-3,4,0,1]]){
    assert.equal((await attempt([hold,row,[8,2,0,1]])).code,"REVIEW_REQUIRED");
  }
  const paid=await attempt([hold,[-3,3,2,5],[6,1,0,90,6]]);
  assert.equal(paid.receipt.reviewPct,16);
});
