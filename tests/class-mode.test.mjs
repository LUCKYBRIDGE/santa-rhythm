import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, createWallet } from "../web/gift-wallet.mjs";
import { fillLevel, percentText } from "../planning/world/class-map.mjs";
import { createClassGame, leftText, newFlights, sentRanking, studentGroups } from "../web/class-mode.mjs";

const ROUND = "11111111-1111-4111-8111-111111111111";
const targets = { korea: 6_446_600, world: 2_403_157_988 };

async function open(options = {}) {
  let now = 1_000_000;
  let closed = 0;
  const wallet = createWallet(createMemoryStore(), { channel: null });
  // The device clock is ten minutes behind the server.
  const view = { now: now + 600_000, round: { id: ROUND, closesAt: now + 1_200_000 }, total: { collected: 0, sent: 5_000_000 }, targets };
  const game = createClassGame(wallet, view, { closed: () => { closed += 1; }, clock: () => now, ...options });
  return { wallet, game, wait: ms => { now += ms; }, get closed() { return closed; } };
}

test("the games see class gifts, and a song lands on the class map", async () => {
  const { wallet, game } = await open();
  assert.deepEqual((({ owned, ready, dispatched }) => [owned, ready, dispatched])((await game.command({ type: "summary" })).receipt.balances), [0, 0, 0]);
  await game.command({ type: "startRun", runId: "p", kind: "punch", songId: "" });
  const punch = await game.command({ type: "finishRun", runId: "p", bundles: 100 });
  assert.deepEqual([punch.receipt.balances.owned, punch.summary.owned], [1_000_000, 1_000_000]);
  // Godot names the class map as the destination in both commands.
  const started = await game.command({ type: "startRun", runId: "s", kind: "delivery", songId: "silent", areaId: "class", target: targets.world, loadBundles: 47 });
  assert.equal(started.ok, true);
  const song = await game.command({ type: "finishRun", runId: "s", bundles: 47, areaId: "class", grade: "perfect" });
  assert.equal(song.receipt.arrival.areaId, "class");
  assert.equal(song.receipt.arrival.sent, 5_000_000 + song.receipt.gifts);
  assert.equal(song.receipt.balances.owned, 530_000);
  const again = await game.command({ type: "finishRun", runId: "s", bundles: 47, areaId: "class", grade: "perfect" });
  assert.equal(again.receipt.arrival.sent, song.receipt.arrival.sent);
  assert.equal((await wallet.summary()).owned, 5_000_000);
});

test("no round starts after the server's closing time, but the one being played still settles", async () => {
  const state = await open();
  await state.game.command({ type: "startRun", runId: "a", kind: "punch" });
  state.wait(600_000);
  assert.deepEqual(await state.game.command({ type: "startRun", runId: "b", kind: "punch" }), { ok: false, code: "CLASS_CLOSED" });
  assert.equal(state.closed, 1);
  assert.equal((await state.game.command({ type: "finishRun", runId: "a", bundles: 5 })).ok, true);
});

test("the gold covers its share of the land and never looks finished too early", () => {
  const beaker = [1, 1, 1, 1];
  assert.equal(fillLevel(0, beaker), 0);
  assert.equal(fillLevel(1, beaker), 1);
  assert.equal(fillLevel(.5, beaker), .5);
  assert.equal(fillLevel(.1, [9, 1]), .5); // little land in the south: it fills quickly
  assert.equal(fillLevel(.000001, beaker), .02);
  assert.equal(fillLevel(.999999, beaker), .985);
  assert.deepEqual([percentText(0, 100), percentText(1, 1e6), percentText(9999, 10000), percentText(100, 100)], ["0%", "0.01%보다 적음", "99.99%", "100%"]);
});

test("only friends who sent something since the last look fly", () => {
  const player = (number, at, mine = false) => ({ number, at, mine, reindeer: 2 });
  assert.deepEqual(newFlights([player(1, 5), player(2, 5)], [player(1, 5), player(2, 9), player(3, 1), player(4, 9, true)], () => 0).map(f => f.label), ["2번", "3번"]);
  assert.deepEqual([leftText(-1), leftText(30_000), leftText(61_000)], ["끝났어요", "30초 남았어요", "2분 남았어요"]);
});

test("the teacher may close early or add time while a player is in the game", async () => {
  let answer = { now: 1_600_000, round: null, total: { collected: 0, sent: 5_000_000 }, targets };
  const state = await open({ look: async () => { if (!answer) throw new Error("offline"); return answer; } });
  assert.equal((await state.game.command({ type: "startRun", runId: "a", kind: "punch" })).code, "CLASS_CLOSED");
  answer = { ...answer, round: { id: ROUND, closesAt: 9_000_000 }, total: { collected: 0, sent: 6_000_000 } };
  state.wait(3_000_000);
  answer.now = 4_600_000;
  assert.equal((await state.game.command({ type: "startRun", runId: "b", kind: "punch" })).ok, true);
  assert.equal(state.game.total, 6_000_000);
  answer = null; // offline: the last answer still counts
  assert.equal((await state.game.command({ type: "startRun", runId: "c", kind: "punch" })).ok, true);
  const slow = await open({ look: () => new Promise(() => {}), patience: 10 });
  assert.equal((await slow.game.command({ type: "startRun", runId: "d", kind: "punch" })).ok, true);
});

test("the teacher sees every student once: playing now, ready, or not started", () => {
  const students = [1, 2, 3, 4].map(number => ({ number, ready: number < 4 }));
  const players = [{ number: 1, here: true }, { number: 2, here: false }];
  assert.deepEqual(studentGroups({ students, players }), { all: 4, here: [1], ready: [2, 3], missing: [4] });
  assert.deepEqual(studentGroups({ players: [] }), { all: 0, here: [], ready: [], missing: [] });
});

test("the ranking puts the most sent first, shares ties and lists who sent nothing at the end", () => {
  const players = [{ number: 1, sent: 5 }, { number: 2, sent: 9 }, { number: 3, sent: 0 }, { number: 4, sent: 5 }, { number: 5, sent: 1 }];
  assert.deepEqual(sentRanking(players).map(({ rank, number }) => [rank, number]), [[1, 2], [2, 1], [2, 4], [4, 5], [0, 3]]);
  assert.deepEqual(sentRanking([{ number: 1 }]), [{ number: 1, sent: 0, rank: 0 }]); // a server that does not send amounts yet
});

test("accelerated classroom play earns proportional gifts and growth at proportional cost", async () => {
  for (const speed of [100, 125, 150, 175, 200, 250, 300]) {
    const { game } = await open({ patience: 1 });
    await game.command({ type: "startRun", runId: "fund", kind: "punch" });
    await game.command({ type: "finishRun", runId: "fund", bundles: 100 });
    await game.command({ type: "startRun", runId: "song", kind: "delivery", songId: "joy", speed });
    const { receipt } = await game.command({ type: "finishRun", runId: "song", bundles: 90, grade: "okay" });
    const cost = Math.floor(9000 / speed);
    const delivered = Math.floor(cost * 1.2);
    assert.equal(receipt.balances.owned, (100 - cost) * 10000);
    assert.equal(receipt.arrival.amount, delivered * 10000);
    assert.equal(receipt.exp.after, delivered * 2);
    assert.ok(receipt.gifts > 0 && receipt.gifts * speed <= 1080000 * 100);
  }
});

test("sustained precision reaches the class ranking and growth once, at the same cost", async () => {
  const run = async (accuracy, grade, speed = 100) => {
    const { game, wallet } = await open({ patience: 1 });
    await game.command({ type: "startRun", runId: "fund", kind: "punch" });
    await game.command({ type: "finishRun", runId: "fund", bundles: 100 });
    await game.command({ type: "startRun", runId: "play", kind: "delivery", songId: "saint", speed });
    const cmd = { type: "finishRun", runId: "play", grade, bundles: 48, noteAccuracy: Array(48).fill(accuracy) };
    const { receipt } = await game.command(cmd);
    const again = await game.command(cmd);
    assert.equal(again.receipt.replayed, true);
    assert.equal(game.total, 5000000 + receipt.gifts);
    assert.equal((await wallet.summary()).class.sent, receipt.gifts);
    assert.equal(receipt.arrival.amount, receipt.gifts);
    assert.equal(receipt.exp.after, receipt.gifts / 10000 * 2);
    return receipt;
  };
  const fair = await run(800, "good"), excellent = await run(900, "great"), fast = await run(900, "great", 300);
  assert.equal(fair.gifts, 520000);
  assert.equal(excellent.gifts, 1710000);
  assert.equal(fast.gifts, 570000);
  assert.equal(excellent.class.after.owned, fair.class.after.owned);
  assert.equal(excellent.precisionBundles, 114);
  assert.equal(sentRanking([fair, excellent].map((r,i) => ({number:i+1,sent:r.gifts})))[0].number, 2);
});
