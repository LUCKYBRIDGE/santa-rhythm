// 키우는 재미 규칙 (planning/santa-gym-fun.md): 기록판, 도장, 훈련 수첩, 합동 포즈, 출동식, 대사, 새 소식.
import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, createWallet } from "../web/gift-wallet.mjs";
import { SONG_LIMITS } from "../web/gift-wallet-core.mjs";
import { growth, LEVELS } from "../web/santa-gym-core.mjs";
import {
  daysToChristmas, duoPoses, greeting, LINES, news, nextTraining, records, sendoffDue, SONG_NAMES, stamps, teaser, training, TRAINING,
} from "../web/santa-gym-fun.mjs";

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 20, 10, 0).getTime();
const punch = (at, gifts, before, after, revision) => ({ kind: "punch", gifts, bundles: gifts / 10_000, at, revision,
  exp: { kind: "santa", before, after } });
const song = (at, songId, grade, gifts, loadBundles, before, after, revision) => ({ kind: "delivery", songId, grade, gifts, loadBundles, at, revision,
  exp: { kind: "reindeer", before, after } });
const states = (santaExp, reindeerExp) => ({ santa: growth("santa", santaExp), reindeer: growth("reindeer", reindeerExp) });
const fixed = value => () => value;

test("the record board keeps the best runs, perfect songs and play days", () => {
  const history = [
    punch(T0, 1_200_000, 0, 120, 2),
    punch(T0 + DAY, 900_000, 120, 210, 3),
    song(T0 + DAY + 60_000, "silent", "perfect", 1_100_000, 94, 0, 110, 4),
    song(T0 + 2 * DAY, "silent", "great", 700_000, 47, 110, 180, 5),
    { kind: "dispatch", at: T0, revision: 6 },
    { ...punch(T0 + 3 * DAY, 5_000_000, 210, 710, 7), replayed: true },
  ];
  const board = records(history, { since: T0 + 12 * 3_600_000 });
  assert.equal(board.bestPunch.gifts, 1_200_000);
  assert.equal(board.bestPunch.fresh, false);
  assert.equal(board.bestSong.songId, "silent");
  assert.equal(board.bestSong.fresh, true);
  assert.equal(board.perfectSongs, 1);
  assert.equal(board.songTotal, 12);
  assert.deepEqual(Object.keys(SONG_NAMES), Object.keys(SONG_LIMITS), "every song has a name in the gym");
  assert.equal(board.days, 3);
  assert.deepEqual([board.punches, board.songs], [2, 2]);
});

test("stamps date each level by the run that reached it", () => {
  const history = [punch(T0, 400_000, 0, LEVELS.santa[2], 1), punch(T0 + DAY, 100_000, LEVELS.santa[2], LEVELS.santa[3], 2)];
  const book = stamps("santa", history, LEVELS.santa[3]);
  assert.equal(book.length, 50);
  assert.deepEqual(book.slice(0, 5).map(s => [s.level, s.got, s.at, s.next]), [
    [1, true, null, false], [2, true, T0, false], [3, true, T0, false], [4, true, T0 + DAY, false], [5, false, null, true],
  ]);
  assert.equal(teaser("바람 가르기"), "ㅂ???");
  assert.equal(teaser("깡충 연습"), "ㄲ???");
});

test("training cards fill from ordinary runs and keep the first date", () => {
  const history = [
    punch(T0, 600_000, 0, 60, 1),
    punch(T0 + 1000, 1_100_000, 60, 170, 2),
    song(T0 + 2000, "rush", "perfect", 3_400_000, 372, 0, 340, 3),
  ];
  const cards = training(history, { santaExp: 170, reindeerExp: 340 });
  const done = Object.fromEntries(cards.map(card => [card.id, card.at]));
  assert.equal(cards.length, 24);
  assert.equal(cards.filter(card => card.done).length, 11);
  assert.equal(done["punch-first"], T0);
  assert.equal(done["punch-50"], T0);
  assert.equal(done["punch-100"], T0 + 1000);
  for (const id of ["song-first", "song-good", "song-perfect", "song-load-2", "song-level-4", "song-rush", "song-300", "both-day"]) {
    assert.equal(done[id], T0 + 2000, id);
  }
  assert.equal(cards.find(card => card.id === "punch-150").done, false);
  // Exp from before receipts carried growth still counts: a big wallet fills the tier cards.
  const legacy = training([], { santaExp: LEVELS.santa[49], reindeerExp: LEVELS.reindeer[49] });
  assert.ok(["santa-tier-8", "reindeer-tier-8", "both-tier-8", "both-20", "both-tier-3"]
    .every(id => legacy.find(card => card.id === id).done));
  assert.equal(legacy.find(card => card.id === "santa-tier-8").at, null);
  // 모은 선물은 기운 몫이 섞인 경험치가 아니라 실제로 모은 선물로 센다.
  const hundred = gifts => training([punch(T0, gifts, 0, 9_999, 1)]).find(card => card.id === "santa-1eok").done;
  assert.deepEqual([hundred(99_990_000), hundred(100_000_000)], [false, true]);
  assert.equal(new Set(TRAINING.map(card => card.id)).size, 24);
  assert.deepEqual(["santa", "reindeer", "both"].map(who => TRAINING.filter(card => card.who === who).length), [10, 10, 4]);
});

test("the next training card points at the character that is behind", () => {
  const cards = training([], { santaExp: 0, reindeerExp: 0 });
  assert.equal(nextTraining(cards, states(0, 0)).who, "santa");
  assert.equal(nextTraining(cards, states(5_000, 0)).id, "song-first");
});

test("duo poses open when both reach a body tier", () => {
  assert.deepEqual(duoPoses(1, 8).map(p => p.open), [false, false, false, false]);
  assert.deepEqual(duoPoses(4, 5).map(p => p.open), [true, true, false, false]);
  assert.deepEqual(duoPoses(8, 8).map(p => p.open), [true, true, true, true]);
});

test("the send-off shows on December 24 and 25 once a year", () => {
  assert.equal(sendoffDue(new Date(2026, 11, 23, 23).getTime()), false);
  assert.equal(sendoffDue(new Date(2026, 11, 24, 0, 5).getTime()), true);
  assert.equal(sendoffDue(new Date(2026, 11, 25, 20).getTime(), 2026), false);
  assert.equal(sendoffDue(new Date(2027, 11, 25, 20).getTime(), 2026), true);
  assert.equal(daysToChristmas(new Date(2026, 11, 22, 23).getTime()), 3);
});

test("greetings follow the situation order", () => {
  const now = new Date(2026, 11, 22, 12).getTime();
  const base = { states: states(0, 0), now, random: fixed(0) };
  assert.equal(greeting({ ...base, shows: [{ kind: "reindeer" }] }).mood, "levelup");
  assert.equal(greeting({ ...base, states: states(LEVELS.santa[1] - 2, 0) }).mood, "near");
  const recent = { kind: "delivery", grade: "perfect", at: now - 60_000 };
  assert.deepEqual([greeting({ ...base, last: recent, lastVisit: now - DAY }).mood, greeting({ ...base, last: recent }).kind], ["perfect", "reindeer"]);
  assert.equal(greeting({ ...base, last: { kind: "punch", at: now - 60_000 } }).kind, "santa");
  assert.deepEqual(Object.values(greeting({ ...base, states: states(LEVELS.santa[9], 0) })).slice(0, 2), ["reindeer", "lag"]);
  assert.equal(greeting({ ...base, lastVisit: now - 3 * DAY }).mood, "welcome");
  const countdown = greeting(base);
  assert.equal(countdown.mood, "countdown");
  assert.match(countdown.text, /3일/);
  assert.equal(greeting({ ...base, now: new Date(2026, 11, 10).getTime() }).mood, "idle");
  assert.equal(greeting({ ...base, now: new Date(2026, 11, 25, 9).getTime() }).mood, "christmas");
  for (const kind of ["santa", "reindeer"]) assert.equal(LINES.idle[kind].length, 8);
});

test("news counts what changed since the last visit", () => {
  const cards = training([punch(T0, 600_000, 0, 60, 1)], { santaExp: 60, reindeerExp: 0 });
  const view = { states: states(60, 0), cards, poses: duoPoses(1, 1), board: records([], {}) };
  assert.equal(news(null, view), 0);
  assert.equal(news({ santa: 1, reindeer: 1, training: [] }, view), 3);
  assert.equal(news({ santa: 2, reindeer: 1, training: ["punch-first", "punch-50"] }, view), 0);
});

test("the wallet hands the gym its settled runs, oldest first", async () => {
  let clock = T0;
  const wallet = createWallet(createMemoryStore(), { channel: null, now: () => (clock += 1000) });
  const first = await wallet.startRun({ kind: "punch" });
  await wallet.finishRun(first.receipt.runId, 40);
  const second = await wallet.startRun({ kind: "punch" });
  await wallet.cancelRun(second.receipt.runId);
  const third = await wallet.startRun({ kind: "delivery", songId: "silent", loadBundles: 94 });
  await wallet.finishRun(third.receipt.runId, 47, "", "great");
  const history = await wallet.history();
  assert.deepEqual(history.map(r => r.kind), ["punch", "delivery"]);
  assert.equal(history[0].exp.kind, "santa");
  assert.equal(history[1].loadBundles, 94);
  assert.ok(history.every(r => Number.isFinite(r.at)));
});
