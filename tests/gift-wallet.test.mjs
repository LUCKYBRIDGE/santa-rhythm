import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createMemoryStore, createWallet, shortGifts } from "../web/gift-wallet.mjs";
import { AREA_COUNT, BUNDLE, checkBackup, conserved, gradeBonus, levelPercent, plan, newProfile, songBonus, SONG_LEVELS, SONG_LIMITS, SPEED_BONUS, START_GIFTS } from "../web/gift-wallet-core.mjs";

const fixture = JSON.parse(readFileSync(new URL("../planning/world/examples.json", import.meta.url)));
const wallet = () => createWallet(createMemoryStore(), { channel: null });
const triple = ({ owned, ready, dispatched }) => [owned, ready, dispatched];

test("E01 a new profile is granted five million gifts exactly once, even when two tabs open together", async () => {
  const store = createMemoryStore();
  const first = createWallet(store, { channel: null });
  const second = createWallet(store, { channel: null });
  const [a, b] = await Promise.all([first.summary(), second.summary()]);
  assert.deepEqual(triple(a), fixture.wallet.start);
  assert.deepEqual(triple(b), fixture.wallet.start);
  assert.equal(store.tables.profile.size, 1);
  assert.deepEqual(triple(await first.summary()), [START_GIFTS, 0, 0]);
});

test("the design example: delivery 52, send 3,632 to Tuvalu, punch 3", async () => {
  const w = wallet();
  const tuvalu = fixture.population.samples["798"][0];
  const steps = fixture.wallet.steps;
  // Practice is free: no run, no change.
  assert.deepEqual(triple(await w.summary()), steps[0][2]);
  const run = await w.startRun({ kind: "delivery", songId: "jingle" });
  assert.ok(run.ok);
  const settled = await w.finishRun(run.receipt.runId, steps[1][1]);
  assert.deepEqual(triple(settled.receipt.balances), steps[1][2]);
  const sent = await w.dispatch({ areaId: "798", amount: steps[2][1], target: tuvalu });
  assert.ok(sent.ok && sent.receipt.completed && sent.receipt.firstArrival);
  assert.deepEqual(triple(sent.receipt.balances), steps[2][2]);
  const punch = await w.startRun({ kind: "punch" });
  const earned = await w.finishRun(punch.receipt.runId, steps[3][1]);
  assert.deepEqual(triple(earned.receipt.balances), steps[3][2]);
  assert.deepEqual(await w.deliveries(), { "798": tuvalu });
});

test("E04/E09 a finished run settles once; retries return the original receipt and different results are refused", async () => {
  const w = wallet();
  const { receipt: { runId } } = await w.startRun({ kind: "delivery", songId: "carol" });
  const first = await w.finishRun(runId, 52);
  const again = await w.finishRun(runId, 52);
  assert.equal(again.ok, true);
  assert.equal(again.receipt.replayed, true);
  assert.deepEqual(again.receipt.balances, first.receipt.balances);
  assert.equal((await w.finishRun(runId, 53)).code, "RUN_CONFLICT");
  assert.deepEqual(triple(await w.summary()), [4_480_000, 520_000, 0]);
});

test("canceled or unknown runs pay nothing, and over-limit results are refused", async () => {
  const w = wallet();
  const { receipt: { runId } } = await w.startRun({ kind: "delivery", songId: "carol" });
  assert.ok((await w.cancelRun(runId)).ok);
  assert.equal((await w.finishRun(runId, 10)).code, "RUN_CANCELED");
  assert.equal((await w.finishRun("missing", 1)).code, "UNKNOWN_RUN");
  const other = await w.startRun({ kind: "delivery", songId: "carol" });
  assert.equal((await w.finishRun(other.receipt.runId, SONG_LIMITS.carol + 1)).code, "INVALID_AMOUNT");
  assert.equal((await w.finishRun(other.receipt.runId, -1)).code, "INVALID_AMOUNT");
  assert.equal((await w.finishRun(other.receipt.runId, 1.5)).code, "INVALID_AMOUNT");
  assert.deepEqual(triple(await w.summary()), [START_GIFTS, 0, 0]);
});

test("formal songs need the chart maximum in stock; punch refills it", async () => {
  const w = wallet();
  for (let i = 0; i < 4; i += 1) {
    const run = await w.startRun({ kind: "delivery", songId: "jingle" });
    await w.finishRun(run.receipt.runId, SONG_LIMITS.jingle);
  }
  assert.equal((await w.summary()).owned, 0);
  const blocked = await w.startRun({ kind: "delivery", songId: "carol" });
  assert.equal(blocked.code, "INSUFFICIENT_STOCK");
  assert.equal(blocked.need, SONG_LIMITS.carol * BUNDLE);
  const punch = await w.startRun({ kind: "punch" });
  await w.finishRun(punch.receipt.runId, SONG_LIMITS.carol);
  assert.ok((await w.startRun({ kind: "delivery", songId: "carol" })).ok);
});

test("E05/E08 sending checks both the ready stock and the remaining target; the same id replays", async () => {
  const w = wallet();
  const run = await w.startRun({ kind: "delivery", songId: "jingle" });
  await w.finishRun(run.receipt.runId, 52);
  const target = 3632;
  for (const amount of [0, -1, 1.5, "1"]) {
    assert.equal((await w.dispatch({ areaId: "798", amount, target })).code, "INVALID_AMOUNT");
  }
  assert.equal((await w.dispatch({ areaId: "798", amount: 3633, target })).code, "OVER_TARGET");
  assert.equal((await w.dispatch({ areaId: "410", amount: 520_001, target: 6_446_600 })).code, "INSUFFICIENT_STOCK");
  const sent = await w.dispatch({ operationId: "send-1", areaId: "798", amount: 3632, target });
  const replay = await w.dispatch({ operationId: "send-1", areaId: "798", amount: 3632, target });
  assert.equal(replay.receipt.replayed, true);
  assert.deepEqual(replay.receipt.balances, sent.receipt.balances);
  assert.equal((await w.dispatch({ operationId: "send-1", areaId: "798", amount: 1, target })).code, "OPERATION_CONFLICT");
  assert.deepEqual(triple(await w.summary()), [4_480_000, 516_368, 3632]);
  assert.equal((await w.dispatch({ areaId: "798", amount: 1, target })).code, "OVER_TARGET");
});

test("E08 two tabs sending to the last remaining child: exactly one succeeds", async () => {
  const store = createMemoryStore();
  const [a, b] = [createWallet(store, { channel: null }), createWallet(store, { channel: null })];
  const run = await a.startRun({ kind: "delivery", songId: "carol" });
  await a.finishRun(run.receipt.runId, 1);
  await a.dispatch({ areaId: "798", amount: 3631, target: 3632 });
  const results = await Promise.all([a.dispatch({ areaId: "798", amount: 1, target: 3632 }),
    b.dispatch({ areaId: "798", amount: 1, target: 3632 })]);
  assert.deepEqual(results.map(result => result.ok).sort(), [false, true]);
  const summary = await a.summary();
  assert.equal(summary.dispatched, 3632);
  assert.equal(Object.values(await a.deliveries()).reduce((sum, sent) => sum + sent, 0), summary.dispatched);
});

test("E07 adult cohorts stay locked until every child area is complete", () => {
  let profile = { ...newProfile("p"), owned: 0, ready: AREA_COUNT, dispatched: START_GIFTS - AREA_COUNT };
  profile.completed = { child: AREA_COUNT - 1 };
  assert.equal(plan({ type: "dispatch", operationId: "x", areaId: "410", cohortId: "youth", amount: 1, target: 9 }, { profile }).code, "LOCKED_COHORT");
  const last = plan({ type: "dispatch", operationId: "y", areaId: "798", amount: 1, target: 3632 }, { profile, delivery: { sent: 3631 } });
  assert.ok(last.ok && last.receipt.unlocked);
  assert.equal(last.writes.profile.completed.child, AREA_COUNT);
  assert.ok(last.writes.profile.unlocked.includes("senior"));
  assert.ok(conserved(last.writes.profile));
});

test("conservation holds after every committed step", async () => {
  const store = createMemoryStore();
  const w = createWallet(store, { channel: null });
  for (let round = 0; round < 6; round += 1) {
    const punch = await w.startRun({ kind: "punch" });
    await w.finishRun(punch.receipt.runId, round * 7);
    const play = await w.startRun({ kind: "delivery", songId: round % 2 ? "carol" : "jingle" });
    await w.finishRun(play.receipt.runId, 30 + round);
    await w.dispatch({ areaId: String(100 + round), amount: 1234 * (round + 1), target: 10_000_000 });
    assert.ok(conserved(store.tables.profile.get("main")));
  }
});

test("short amounts read naturally in Korean", () => {
  assert.equal(shortGifts(4_480_000), "448만");
  assert.equal(shortGifts(516_368), "51.6만");
  assert.equal(shortGifts(3632), "3,632");
  assert.equal(shortGifts(250_000_000), "2.5억");
});

async function playedWallet(store = createMemoryStore()) {
  const w = createWallet(store, { channel: null });
  const punch = await w.startRun({ kind: "punch" });
  await w.finishRun(punch.receipt.runId, 12);
  const song = await w.startRun({ kind: "delivery", songId: "carol" });
  await w.finishRun(song.receipt.runId, 40);
  await w.dispatch({ areaId: "798", amount: 3632, target: 3632 });
  await w.dispatch({ areaId: "410", amount: 100_000, target: 6_446_600 });
  await w.dispatch({ areaId: "410", amount: 5, target: 6_446_600 });
  await w.startRun({ kind: "punch" }); // left unfinished on purpose
  return { w, store, song };
}

test("a backup restores the same balances and map on a fresh device, under a new epoch", async () => {
  const { w } = await playedWallet();
  const backup = JSON.parse(JSON.stringify(await w.exportBackup()));
  assert.equal(backup.runs.length, 2, "only settled runs travel");
  const checked = checkBackup(backup, { targets: { "798": 3632, "410": 6_446_600 } });
  assert.ok(checked.ok, checked.reason);
  assert.equal(checked.summary.completedChild, 1);
  assert.equal(checked.summary.areas, 2);

  const other = wallet();
  await other.summary();
  const restored = await other.restore(backup);
  assert.ok(restored.ok);
  assert.deepEqual(triple(await other.summary()), triple(await w.summary()));
  assert.deepEqual(await other.deliveries(), await w.deliveries());
  assert.ok(restored.summary.epoch > backup.profile.epoch);
  assert.ok(conserved((await other.exportBackup()).profile));
});

test("after a restore, runs and sends from before it are refused and the same send id replays", async () => {
  const store = createMemoryStore();
  const { w, song } = await playedWallet(store);
  const backup = await w.exportBackup();
  const late = await w.startRun({ kind: "punch" });
  assert.ok((await w.restore(backup)).ok);
  assert.equal((await w.finishRun(late.receipt.runId, 30)).code, "UNKNOWN_RUN");
  assert.equal((await w.finishRun(song.receipt.runId, 40)).code, "RUN_CANCELED");
  const before = await w.summary();
  const sendId = backup.operations.find(op => op.kind === "dispatch").operationId;
  const op = backup.operations.find(item => item.operationId === sendId);
  const replay = await w.dispatch({ operationId: sendId, ...op.args });
  assert.equal(replay.receipt.replayed, true);
  assert.deepEqual(await w.summary(), before);
});

test("broken or tampered backups are refused before anything is written", async () => {
  const { w } = await playedWallet();
  const good = await w.exportBackup();
  const copy = () => structuredClone(good);
  const cases = {
    format: [b => { b.format = "other"; }],
    version: [b => { b.schemaVersion = 2; }],
    dataset: [b => { b.datasetId = "x"; }],
    balance: [b => { b.profile.owned += BUNDLE; }, b => { b.deliveries[0].sent += 1; b.profile.dispatched += 1; b.profile.ready -= 1; }],
    history: [b => { b.profile.earnedBundles += 1; b.profile.owned += BUNDLE; }, b => { b.operations.push(structuredClone(b.operations[0])); }],
    delivery: [b => { b.deliveries.push(structuredClone(b.deliveries[0])); }],
    locked: [b => { b.profile.unlocked = ["child", "youth"]; }],
  };
  for (const [reason, edits] of Object.entries(cases)) {
    for (const edit of edits) {
      const b = copy();
      edit(b);
      const result = checkBackup(b);
      assert.equal(result.ok, false, reason);
      if (reason !== "balance" && reason !== "delivery") assert.equal(result.reason, reason);
    }
  }
  assert.equal(checkBackup(good, { targets: { "798": 3632 } }).reason, "delivery", "unknown area");
  assert.equal(checkBackup(good, { targets: { "798": 4000, "410": 6_446_600 } }).reason, "delivery", "completion count differs");

  const target = wallet();
  const start = await target.summary();
  const tampered = copy();
  tampered.profile.owned += 1;
  assert.equal((await target.restore(tampered)).code, "BAD_BACKUP");
  assert.deepEqual(await target.summary(), start);
});

test("a delivery run with a destination lands its gifts on that area; overflow waits as ready gifts", async () => {
  const w = wallet();
  const run = await w.startRun({ kind: "delivery", songId: "carol", areaId: "798", target: 3632 });
  assert.ok(run.ok);
  assert.equal((await w.finishRun(run.receipt.runId, 40, "410")).code, "RUN_CONFLICT", "the destination is fixed at start");
  const settled = await w.finishRun(run.receipt.runId, 40, "798");
  assert.ok(settled.ok);
  assert.deepEqual(settled.receipt.arrival, { areaId: "798", amount: 3632, sent: 3632, target: 3632,
    firstArrival: true, completed: true, unlocked: false });
  assert.deepEqual(triple(await w.summary()), [START_GIFTS - 400_000, 400_000 - 3632, 3632]);
  assert.equal((await w.summary()).completedChild, 1);
  assert.deepEqual(await w.deliveries(), { "798": 3632 });
  const again = await w.finishRun(run.receipt.runId, 40, "798");
  assert.equal(again.receipt.replayed, true);
  assert.deepEqual(triple(await w.summary()), [START_GIFTS - 400_000, 400_000 - 3632, 3632]);

  const korea = await w.startRun({ kind: "delivery", songId: "jingle", areaId: "410", target: 6_446_600 });
  const landed = await w.finishRun(korea.receipt.runId, 100, "410");
  assert.equal(landed.receipt.arrival.amount, 1_000_000);
  assert.equal((await w.deliveries())["410"], 1_000_000);
  assert.ok(conserved((await w.exportBackup()).profile));
  assert.ok(checkBackup(await w.exportBackup(), { targets: { "798": 3632, "410": 6_446_600 } }).ok,
    "backups account for gifts that arrived straight from a song");
});

test("a destination run to a finished area keeps every gift as ready gifts", async () => {
  const w = wallet();
  const first = await w.startRun({ kind: "delivery", songId: "carol", areaId: "798", target: 3632 });
  await w.finishRun(first.receipt.runId, 1, "798");
  const second = await w.startRun({ kind: "delivery", songId: "carol", areaId: "798", target: 3632 });
  const result = await w.finishRun(second.receipt.runId, 2, "798");
  assert.equal(result.receipt.arrival.amount, 0);
  assert.deepEqual(triple(await w.summary()), [START_GIFTS - 30_000, 30_000 - 3632, 3632]);
  assert.equal((await w.startRun({ kind: "punch", areaId: "798", target: 1 })).code, "INVALID_AMOUNT");
});

test("the song grade adds magic gifts or drops some off the sleigh, and every gift stays accounted for", async () => {
  assert.deepEqual(["perfect", "great", "good", "okay", "bad"].map(grade => gradeBonus(60, grade)), [18, 12, 6, 0, -6]);
  assert.equal(gradeBonus(7, "bad"), 0, "small losses round toward zero");
  const w = wallet();
  const great = await w.startRun({ kind: "delivery", songId: "carol" });
  const up = await w.finishRun(great.receipt.runId, 50, undefined, "perfect");
  assert.equal(up.receipt.bonusBundles, 28, "carol is level 2: 50 × 1.2 × 1.3 = 78");
  assert.deepEqual(triple(await w.summary()), [START_GIFTS - 500_000, 780_000, 0]);
  const poor = await w.startRun({ kind: "delivery", songId: "silent", areaId: "410", target: 6_446_600 });
  const down = await w.finishRun(poor.receipt.runId, 30, "410", "bad");
  assert.equal(down.receipt.bonusBundles, -3);
  assert.equal(down.receipt.arrival.amount, 270_000, "only what stayed on the sleigh arrives");
  assert.equal((await w.finishRun(poor.receipt.runId, 30, "410", "perfect")).code, "RUN_CONFLICT");
  const summary = await w.summary();
  assert.equal(summary.bonusBundles, 25);
  const backup = await w.exportBackup();
  assert.ok(conserved(backup.profile));
  assert.ok(checkBackup(backup).ok);
  const forged = structuredClone(backup);
  forged.operations.find(op => op.receipt.bonusBundles === 28).receipt.bonusBundles = 40;
  assert.equal(checkBackup(forged).reason, "history");
  assert.equal((await w.startRun({ kind: "delivery", songId: "carol" })).ok, true);
});

test("harder songs multiply what they deliver, enough that a shaky hard run beats a clean easy one", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(level => Object.keys(SONG_LEVELS).find(song => SONG_LEVELS[song] === level)).map(song => levelPercent(song)),
    [100, 120, 150, 180, 220]);
  assert.equal(songBonus(100, "okay", 220), 120);
  assert.equal(songBonus(100, "bad", 220), 98, "even a poor run on the hardest song keeps a bonus");
  assert.equal(songBonus(7, "bad", 100), 0);
  const delivered = (song, notes, grade) => notes + songBonus(notes, grade, levelPercent(song));
  assert.ok(delivered("rush", Math.round(SONG_LIMITS.rush * 0.7), "okay") > delivered("silent", SONG_LIMITS.silent, "perfect") * 2);
  assert.ok(delivered("angels", 100, "good") > delivered("carol", 100, "perfect"));
});

test("song limits match the charts and the Godot wallet table", () => {
  const godot = readFileSync(new URL("../modes/shared/gift_wallet.gd", import.meta.url), "utf8");
  for (const [song, limit] of Object.entries(SONG_LIMITS)) {
    const chart = JSON.parse(readFileSync(new URL(`../assets/audio/${song}.json`, import.meta.url), "utf8"));
    const notes = chart.spans.filter(span => span[1] >= 0).length + (chart.extra?.length ?? 0);
    assert.equal(limit, notes, song);
    assert.match(godot, new RegExp(`"${song}": ${limit}\\b`), `Godot SONG_LIMITS ${song}`);
    assert.match(godot, new RegExp(`"${song}": \\[${SONG_LEVELS[song]}, ${levelPercent(song)}\\]`), `Godot SONG_LEVELS ${song}`);
  }
  assert.ok(godot.includes(`SPEED_BONUS := {${Object.entries(SPEED_BONUS).map(([speed, bonus]) => `${speed}: ${bonus}`).join(", ")}}`), "Godot SPEED_BONUS");
});

test("historical multipliers remain readable and new accelerated deliveries use proportional stock", async () => {
  assert.deepEqual(["silent", "carol", "wish", "angels", "rush"].map(song => [100, 125, 150, 175, 200, 250, 300].map(speed => levelPercent(song, speed))),
    [[100, 120, 150, 180, 220, 280, 350], [120, 140, 180, 220, 260, 340, 420], [150, 180, 230, 270, 330, 420, 530],
      [180, 220, 270, 320, 400, 500, 630], [220, 260, 330, 400, 480, 620, 770]]);
  const w = wallet();
  const run = await w.startRun({ kind: "delivery", songId: "carol", speed: 150 });
  assert.equal((await w.startRun({ runId: run.receipt.runId, kind: "delivery", songId: "carol" })).code, "RUN_CONFLICT");
  const { receipt } = await w.finishRun(run.receipt.runId, 50, "", "okay");
  assert.deepEqual([receipt.speed, receipt.levelPct, receipt.gifts], [150, 120, 39 * BUNDLE]);
  assert.equal(receipt.loadedBundles, 33);
  assert.equal(receipt.timeScaled, true);
  const plain = await w.startRun({ kind: "delivery", songId: "carol" });
  assert.equal("speed" in (await w.finishRun(plain.receipt.runId, 10, "", "okay")).receipt, false);
  const backup = await w.exportBackup();
  assert.equal(checkBackup(backup).ok, true);
  const forged = structuredClone(backup);
  delete forged.operations.find(op => op.receipt.speed).receipt.speed;
  assert.equal(checkBackup(forged).reason, "history");
  for (const speed of [0, 110, "150", 225, null]) assert.equal((await w.startRun({ kind: "delivery", songId: "carol", speed })).code, "INVALID_AMOUNT");
  assert.equal((await w.startRun({ kind: "punch", speed: 150 })).code, "INVALID_AMOUNT");
});

test("map replay reads the settled song without changing the wallet, including zero arrivals", async () => {
  const w = wallet();
  const finish = async () => {
    const { receipt: { runId } } = await w.startRun({ kind: "delivery", songId: "carol", areaId: "798", target: 3632 });
    return (await w.finishRun(runId, 40, "798")).receipt;
  };
  const first = await finish();
  const second = await finish();
  assert.equal(first.arrival.amount, 3632);
  assert.equal(second.arrival.amount, 0);
  const before = await w.summary();
  for (const row of [first, second, first]) assert.deepEqual(await w.songReceipt(row.runId), row);
  assert.equal(await w.songReceipt("missing"), null);
  assert.deepEqual(await w.summary(), before);
  assert.deepEqual(await w.deliveries(), { "798": 3632 });
});

// 산타 체육관: growth exp and multipliers settle inside the wallet (planning/santa-gym.md 2·10절).
test("growth: santa exp counts every collected gift and its multiplier collects more from the same boxes", async () => {
  const w = wallet();
  const first = await w.startRun({ kind: "punch" });
  const a = await w.finishRun(first.receipt.runId, 300);
  assert.equal(a.receipt.gifts, 300 * BUNDLE);
  assert.equal(a.receipt.strengthPct, 100);
  assert.deepEqual(a.receipt.exp, { kind: "santa", before: 0, after: 600 });
  assert.ok(a.receipt.level.leveledUp && a.receipt.level.tierChanged, "the first 300 exp of the day count twice (오늘의 기운)");
  const second = await w.startRun({ kind: "punch" });
  const b = await w.finishRun(second.receipt.runId, 100);
  assert.equal(b.receipt.strengthPct, 110);
  assert.equal(b.receipt.strengthBundles, 10);
  assert.equal(b.receipt.gifts, 110 * BUNDLE);
  const summary = await w.summary();
  assert.equal(summary.earnedBundles, 400, "boxes opened");
  assert.equal(summary.bonusBundles, 10, "the multiplier share is a bonus, so the totals still balance");
  assert.equal(summary.santaExp, 300 * 2 + 110);
  assert.deepEqual(summary.vigorLeft, { santa: 0, reindeer: 700 });
  assert.equal(summary.reindeerExp, 0);
  assert.equal(summary.owned, START_GIFTS + 410 * BUNDLE);
});

test("growth: a song loads 1, 1.5 or 2 bundles a note, only the hit share leaves the stock, reindeer exp counts what was delivered", async () => {
  const w = wallet();
  assert.equal((await w.startRun({ kind: "delivery", songId: "carol", loadBundles: 100 })).code, "INVALID_AMOUNT");
  assert.equal((await w.startRun({ kind: "punch", loadBundles: 69 })).code, "INVALID_AMOUNT");
  const run = await w.startRun({ kind: "delivery", songId: "carol", loadBundles: 138 });
  assert.ok(run.ok);
  assert.equal((await w.startRun({ kind: "delivery", songId: "carol", runId: run.receipt.runId, loadBundles: 69 })).code, "RUN_CONFLICT");
  const settled = await w.finishRun(run.receipt.runId, 40, "", "great");
  const loaded = Math.floor(138 * 40 / 69);
  assert.equal(settled.receipt.loadBundles, 138);
  assert.equal(settled.receipt.loadedBundles, loaded);
  assert.equal(settled.receipt.bonusBundles, songBonus(loaded, "great", levelPercent("carol")));
  const delivered = loaded + settled.receipt.bonusBundles;
  assert.equal(settled.receipt.gifts, delivered * BUNDLE);
  assert.deepEqual(settled.receipt.exp, { kind: "reindeer", before: 0, after: delivered * 2 });
  assert.deepEqual(triple(settled.receipt.balances), [START_GIFTS - loaded * BUNDLE, delivered * BUNDLE, 0]);

  // Not enough stock for the chosen load: the song cannot start.
  const poor = { ...newProfile("p"), owned: 100 * BUNDLE, dispatched: START_GIFTS - 100 * BUNDLE };
  assert.equal(plan({ type: "startRun", runId: "r", kind: "delivery", songId: "carol", loadBundles: 138 }, { profile: poor }).code, "INSUFFICIENT_STOCK");
  assert.ok(plan({ type: "startRun", runId: "r", kind: "delivery", songId: "carol", loadBundles: 69 }, { profile: poor }).ok);
});

test("growth: the reindeer multiplier rides on top of difficulty and grade once exp is high enough", () => {
  // 580 delivered bundles is 순록 힘 Lv 4, 체형 2: ×1.1.
  const profile = { ...newProfile("p"), owned: START_GIFTS + 120 * BUNDLE, ready: 580 * BUNDLE, earnedBundles: 700,
    santaExp: 700, reindeerExp: 580 };
  assert.ok(conserved(profile));
  const run = { runId: "r", kind: "delivery", songId: "silent", maxBundles: 47, loadBundles: 47, status: "active", epoch: profile.epoch };
  const result = plan({ type: "finishRun", runId: "r", bundles: 47, grade: "okay" }, { profile, run });
  assert.ok(result.ok);
  assert.equal(result.receipt.strengthPct, 110);
  assert.equal(result.receipt.strengthBundles, 4);
  assert.equal(result.receipt.gifts, 51 * BUNDLE);
  assert.equal(result.writes.profile.reindeerExp, 580 + 51 * 2);
  assert.ok(conserved(result.writes.profile));
});

test("growth: a profile from before growth reads its exp from history and keeps it from the next run on", () => {
  // 300 boxes punched, 100 bundles delivered by a song: no exp fields were stored yet.
  const profile = { ...newProfile("p"), owned: START_GIFTS + 200 * BUNDLE, ready: 100 * BUNDLE, earnedBundles: 300 };
  delete profile.santaExp;
  delete profile.reindeerExp;
  assert.ok(conserved(profile));
  const run = { runId: "r", kind: "punch", songId: "", maxBundles: 0, status: "active", epoch: profile.epoch };
  const result = plan({ type: "finishRun", runId: "r", bundles: 10 }, { profile, run });
  assert.equal(result.receipt.strengthPct, 110, "300 punch bundles already count as santa exp");
  assert.equal(result.writes.profile.santaExp, 300 + 11 * 2);
  assert.equal(result.writes.profile.reindeerExp, 100, "everything that reached ready came from songs");
});

test("growth: a backup replays every multiplier from the exp of its moment and refuses tampered growth", async () => {
  const w = wallet();
  for (const boxes of [300, 100, 50]) {
    const punch = await w.startRun({ kind: "punch" });
    await w.finishRun(punch.receipt.runId, boxes);
  }
  for (const [load, hits] of [[138, 69], [103, 50], [69, 10]]) {
    const song = await w.startRun({ kind: "delivery", songId: "carol", loadBundles: load });
    await w.finishRun(song.receipt.runId, hits, "", "perfect");
  }
  const good = await w.exportBackup();
  const checked = checkBackup(good);
  assert.ok(checked.ok, checked.reason);
  assert.equal(checked.summary.santaExp, (await w.summary()).santaExp);
  const tamper = edit => { const b = structuredClone(good); edit(b); return checkBackup(b); };
  assert.equal(tamper(b => { b.profile.santaExp += 1; }).reason, "growth");
  assert.equal(tamper(b => { b.profile.reindeerExp = -1; }).reason, "growth");
  const punchOp = b => b.operations.find(op => op.receipt.kind === "punch" && op.receipt.strengthPct > 100);
  assert.equal(tamper(b => { punchOp(b).receipt.strengthPct = 125; }).reason, "history");
  const songOp = b => b.operations.find(op => op.receipt.kind === "delivery");
  assert.equal(tamper(b => { songOp(b).receipt.loadBundles = 70; }).reason, "history");
});

test("오늘의 기운: the first exp of each local day counts twice up to a cap, exp only, and a backup re-checks every day", async () => {
  let clock = new Date(2026, 11, 22, 23, 50).getTime();
  const store = createMemoryStore();
  const w = createWallet(store, { now: () => clock, channel: null });
  const punch = async boxes => {
    const run = await w.startRun({ kind: "punch" });
    return (await w.finishRun(run.receipt.runId, boxes)).receipt;
  };
  const a = await punch(200);
  assert.deepEqual([a.day, a.vigorExp, a.gifts, a.exp.after], ["2026-12-22", 200, 200 * BUNDLE, 400]);
  const b = await punch(200);
  assert.equal(b.vigorExp, 100, "only what is left of the day's 300");
  assert.equal((await punch(50)).vigorExp, 0);
  assert.equal((await w.summary()).vigorLeft.santa, 0);
  clock += 20 * 60_000; // past midnight
  assert.equal((await w.summary()).vigorLeft.santa, 300);
  const next = await punch(100);
  assert.equal(next.day, "2026-12-23");
  assert.equal(next.vigorExp, Math.min(300, next.gifts / BUNDLE));
  const song = await w.startRun({ kind: "delivery", songId: "carol" });
  assert.equal((await w.finishRun(song.receipt.runId, 69, "", "okay")).receipt.vigorExp, 82, "the reindeer has its own share");

  const good = await w.exportBackup();
  assert.ok(checkBackup(good).ok, checkBackup(good).reason);
  const tamper = edit => { const copy = structuredClone(good); edit(copy); return checkBackup(copy); };
  const third = copy => copy.operations.find(op => op.receipt.kind === "punch" && op.receipt.vigorExp === 0);
  assert.equal(tamper(copy => { third(copy).receipt.vigorExp = 50; copy.profile.santaExp += 50; }).reason, "history");
  assert.equal(tamper(copy => { third(copy).receipt.day = "soon"; }).reason, "history");
  assert.equal(tamper(copy => { copy.profile.vigor.santa = 0; }).reason, "growth");
  // Restoring on another device the same day keeps what was already used.
  const other = createWallet(createMemoryStore(), { now: () => clock, channel: null });
  assert.ok((await other.restore(good)).ok);
  assert.deepEqual((await other.summary()).vigorLeft, (await w.summary()).vigorLeft);
});

test("a server reduction survives restore and later play without granting extra strength", async () => {
  const w = wallet();
  const round = await w.startRun({ kind: "punch", classRound: "11111111-1111-4111-8111-111111111111" });
  await w.finishRun(round.receipt.runId, 100);
  const data = await w.exportBackup();
  const operationId = "adjust/delivery-fair-v1";
  const before = { santaExp: data.profile.santaExp, reindeerExp: 0, sent: 0 };
  const after = { santaExp: 0, reindeerExp: 0, sent: 0 };
  data.profile.santaExp = 0;
  data.operations.push({ operationId, kind: "adjustment", args: { divisor: 3 },
    receipt: { operationId, kind: "adjustment", before, after, revision: ++data.profile.revision } });
  assert.ok((await w.restore(data)).ok);
  const next = await w.startRun({ kind: "punch" });
  assert.ok((await w.finishRun(next.receipt.runId, 5)).ok);
  assert.ok(checkBackup(await w.exportBackup()).ok);
  after.santaExp = data.profile.santaExp = 5000;
  assert.equal(checkBackup(data).ok, false);
});
