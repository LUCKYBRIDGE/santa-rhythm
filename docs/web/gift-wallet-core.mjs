// Shared gift wallet rules (contract v1). Pure functions: no storage, no DOM.
// Every amount is a count of single gifts. Play results arrive as bundles (1 bundle = 10,000 gifts).
// Growth (산타 체육관): web/santa-gym-core.mjs decides levels and multipliers; this file applies them when a run settles.
import { LEVELS, levelOf, dayKey, deliverySettle, isValidLoad, levelChange, loadedBundles as loadedFromHits, punchSettle, useVigor, vigorLeft } from "./santa-gym-core.mjs";

export const BUNDLE = 10_000;
export const START_GIFTS = 5_000_000;
export const SCHEMA_VERSION = 1;
export const DATASET_ID = "wpp2024-2026-tgo202601-v1";
export const AREA_COUNT = 237;
export const COHORTS = ["child", "youth", "mature", "middle", "senior"];
// Formal songs: entry needs the chart's maximum bundles in stock. Practice and sections are free.
// The limit is the chart's note count (two-hand charts count every chord tone and hold).
export const SONG_LIMITS = Object.freeze({ silent: 47, saint: 48, carol: 69, noel: 72, joy: 100, wish: 82,
  jingle: 125, godrest: 92, angels: 158, ode: 142, rush: 186, bells: 201 });
// Difficulty 1–5 per song. Harder songs multiply what their successful notes deliver.
export const SONG_LEVELS = Object.freeze({ silent: 1, saint: 1, carol: 2, noel: 2, joy: 2, wish: 3,
  jingle: 3, godrest: 3, angels: 4, ode: 4, rush: 5, bells: 5 });
export const LEVEL_PERCENT = Object.freeze([0, 100, 120, 150, 180, 220]);
// 빠르기: how fast a song is played (percent of its own tempo) → percent on top of the song's difficulty.
export const SPEED_BONUS = Object.freeze({ 100: 100, 125: 120, 150: 150, 175: 180, 200: 220, 250: 280, 300: 350 });
export const PROFILE_KEY = "main";
// Song grade → percent of the delivered bundles added as magic bonus (or lost off the sleigh when negative).
export const GRADE_BONUS = Object.freeze({ perfect: 30, great: 20, good: 10, okay: 0, bad: -10 });

export const isSpeed = value => Number.isSafeInteger(value) && Object.hasOwn(SPEED_BONUS, value);
// Legacy difficulty × speed for replaying already settled receipts only.
export const levelPercent = (songId, speed = 100) => Math.floor(((LEVEL_PERCENT[SONG_LEVELS[songId]] ?? 100) * SPEED_BONUS[speed] + 500) / 1000) * 10;

// Scale the stock once, before bonuses. Never charge full stock for a shorter round.
export function creditedLoad(load, notes, hits, speed = 100) {
  return Math.floor(loadedFromHits(load, notes, hits) * 100 / speed);
}

// Missing timeScaled identifies historical receipts. New accelerated receipts must use base difficulty.
export function validDifficulty(receipt) {
  const speed = receipt.speed ?? 100;
  const percent = receipt.levelPct ?? 100;
  if (!isSpeed(speed)) return false;
  if (receipt.timeScaled !== undefined)
    return receipt.timeScaled === true && speed > 100 && percent === levelPercent(receipt.songId);
  return percent === 100 || percent === levelPercent(receipt.songId, speed);
}

// Tenths of a percent, in chart order. Match SongProgress: only great/perfect hits
// earn up to +200%, using the running accuracy including every miss. No combo or fever.
export function precisionPercent(values, notes, hits, grade) {
  if (values === undefined) return 0; // already saved songs
  if (!Array.isArray(values) || values.length !== notes) return null;
  let sum = 0, delivered = 0, bonus = 0;
  for (let i = 0; i < notes; i++) {
    const value = values[i];
    if (!isCount(value) || value > 1000) return null;
    sum += value;
    if (value >= 600) delivered++;
    if (value >= 900) bonus += Math.max(0, Math.min(200, sum / (i + 1) - 700));
  }
  const average = Math.floor(sum / notes);
  const expected = average >= 950 ? "perfect" : average >= 900 ? "great" : average >= 800 ? "good" : average >= 600 ? "okay" : "bad";
  if (delivered !== hits || grade !== expected) return null;
  return hits ? Math.floor(bonus / hits + 1e-9) : 0;
}

// Final answers must be correct. Initial name and duration choices determine the bonus.
// Signed half beats distinguish notes (+) from rests (-), including dotted symbols.
const lengths = [1, 2, 3, 4, 6, 8];
// Compact results only. Never transmit freehand coordinates, typing or the player's name.
function performanceAward(row) {
  if (!Array.isArray(row) || !row.every(Number.isSafeInteger)) return null;
  const [code, kind, fails, value, ...more] = row;
  const ticks = Math.abs(code);
  if (!lengths.includes(ticks) || fails < 0 || fails > 3 || row.length < 4) return null;
  const beat = [750,900,1000,1000][fails], limit = [190,235,295,355][fails];
  let error = 0;
  if (kind === 0) {
    if (row.length !== 7) return null;
    const held = ticks * beat / 2;
    const times = [0, code > 0 ? held : beat, beat + held, 2 * beat + held];
    for (let i = 0; i < 4; i++) {
      const left = i ? times[i] - times[i-1] : beat;
      const right = i < 3 ? times[i+1] - times[i] : beat;
      const delta = Math.abs(row[i+3] - times[i]);
      if (delta > Math.min(limit, left * 0.4, right * 0.4)) return null;
      if (i && Math.abs(row[i+3] - row[i+2] - left) > Math.min(limit, left * 0.4)) return null;
      error = Math.max(error,delta);
    }
  } else if (kind === 1) {
    if (code < 1 || row.length !== 5 || more[0] !== ticks || value < 0 || value > limit) return null;
    error = value;
  } else if (kind === 2) {
    const strokes = code < 0 ? (ticks === 3 || ticks === 6 ? 2 : 1) : (ticks === 8 ? 1 : ticks === 2 || ticks === 4 ? 2 : 3);
    if (row.length !== 4 || value !== strokes) return null;
  } else if (kind === 3 || kind === 4) {
    const letters = ticks === 8 ? 3 : ticks === 3 || ticks === 6 ? 5 : 4;
    if (row.length !== 4 || value !== letters) return null;
  } else return null;
  return fails ? Math.max(5, 20 - 5 * fails) : error > 115 ? 20 : 25;
}

export function reviewTerms({runId, review, noteAccuracy}, kind, receipt) {
  if (review === undefined) {
    if (typeof runId !== "string" || /^review[12]-/.test(runId) || receipt?.playPct !== undefined || receipt?.reviewPct !== undefined) return null;
    return {playPct:100, reviewPct:0}; // prior receipts
  }
  if (typeof runId !== "string" || !isObject(review) || !Array.isArray(review.answers)) return null;
  let quality;
  if (kind === "delivery") {
    if (!Array.isArray(noteAccuracy) || !noteAccuracy.length || noteAccuracy.length > 201
      || !noteAccuracy.every(x => isCount(x) && x <= 1000)) return null;
    quality = Math.floor(noteAccuracy.reduce((a,b) => a+b,0) / (10*noteAccuracy.length));
  } else {
    const {opened, missed, empty} = review;
    if (![opened,missed,empty].every(n => isCount(n) && n <= 3000)) return null;
    quality = Math.floor(100*opened / Math.max(1,opened+missed+empty));
  }
  const playPct = quality < 40 ? 20 : quality < 60 ? 40 : quality < 70 ? 65 : quality < 80 ? 85 : 100;
  const count = quality >= 85 ? 1 : quality >= 60 ? 2 : 3;
  if (review.answers.length !== count) return null;
  if (review.version === 2 || runId.startsWith("review2-")) {
    if (review.version !== 2 || review.answers[0]?.[1] !== 0) return null;
    let total = 0;
    const symbols = new Set();
    for (const row of review.answers) {
      const award = performanceAward(row);
      if (award === null || symbols.has(row[0])) return null;
      symbols.add(row[0]);
      total += award;
    }
    const reviewPct = Math.floor(total / count);
    if (receipt && (receipt.playPct !== playPct || receipt.reviewPct !== reviewPct)) return null;
    return {playPct,reviewPct};
  }
  if (review.version !== undefined) return null;
  let right = 0;
  const seen = new Set();
  for (const row of review.answers) {
    if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isInteger)) return null;
    const [symbol, name, length, finalName, finalLength] = row;
    if (seen.has(symbol) || !lengths.includes(Math.abs(symbol)) || !lengths.includes(Math.abs(name))
      || !lengths.includes(length) || finalName !== symbol || finalLength !== Math.abs(symbol)) return null;
    seen.add(symbol);
    right += Number(name === symbol) + Number(length === finalLength);
  }
  const reviewPct = 5 + Math.floor(10 * right / count);
  if (receipt && (receipt.playPct !== playPct || receipt.reviewPct !== reviewPct)) return null;
  return {playPct, reviewPct};
}

export function reviewedAmount(base, terms) {
  if (!base) return 0;
  const kept = Math.max(1, Math.floor(base * terms.playPct / 100));
  return kept + Math.floor(kept * terms.reviewPct / 100);
}

// Additional gifts never draw stock. Growth is based on the final delivery exactly once.
export function precisionSettlement(loaded, grade, percent, exp, precisionPct, terms) {
  const base = deliverySettle(loaded, grade, percent, exp);
  const precisionBundles = Math.floor(base.delivered * precisionPct / 100);
  const delivered = reviewedAmount(base.delivered + precisionBundles, terms);
  return { ...base, precisionBundles, delivered, bonusBundles: delivered - loaded, reindeerExpGain: delivered };
}

export function verifiedDelivery(args, receipt, notes, loaded, exp) {
  const grade = args.grade ?? "okay";
  const pct = precisionPercent(args.noteAccuracy, notes, args.bundles, grade);
  if (pct === null || !Object.hasOwn(GRADE_BONUS, grade)) return null;
  const terms = reviewTerms(args,"delivery",receipt);
  if (!terms) return null;
  const settled = precisionSettlement(loaded, grade, receipt.levelPct ?? 100, exp, pct, terms);
  if (args.noteAccuracy !== undefined) {
    if (receipt.strengthPct === undefined || receipt.grade !== grade || receipt.precisionPct !== pct
      || receipt.precisionBundles !== settled.precisionBundles || receipt.gifts !== settled.delivered * BUNDLE) return null;
  } else if (receipt.precisionPct !== undefined || receipt.precisionBundles !== undefined) return null;
  return settled;
}

// Signed bundles a song adds to n delivered bundles: n × level% × (100 + grade%) − n.
// Gains round down and losses round toward zero, so a small run never loses a whole bundle by rounding.
export function songBonus(bundles, grade, percent = 100) {
  const scaled = bundles * percent * (100 + (GRADE_BONUS[grade] ?? 0));
  const whole = bundles * 10_000;
  const delivered = scaled >= whole ? Math.floor(scaled / 10_000) : Math.ceil(scaled / 10_000);
  return delivered - bundles + 0;
}

// The grade alone (songs delivered before difficulty levels existed).
export const gradeBonus = (bundles, grade) => songBonus(bundles, grade, 100);

export const CODES = Object.freeze({
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  OVER_TARGET: "OVER_TARGET",
  LOCKED_COHORT: "LOCKED_COHORT",
  INVALID_AMOUNT: "INVALID_AMOUNT",
  UNKNOWN_RUN: "UNKNOWN_RUN",
  RUN_CANCELED: "RUN_CANCELED",
  RUN_CONFLICT: "RUN_CONFLICT",
  OPERATION_CONFLICT: "OPERATION_CONFLICT",
  UNKNOWN_COMMAND: "UNKNOWN_COMMAND",
  SAVE_UNAVAILABLE: "SAVE_UNAVAILABLE",
});

const isCount = value => Number.isSafeInteger(value) && value >= 0;
const balances = profile => ({ owned: profile.owned, ready: profile.ready, dispatched: profile.dispatched });
const fail = code => ({ ok: false, code });

export function newProfile(profileId, now = Date.now()) {
  return {
    key: PROFILE_KEY, profileId, epoch: 1, schemaVersion: SCHEMA_VERSION, datasetId: DATASET_ID,
    revision: 1, owned: START_GIFTS, ready: 0, dispatched: 0, earnedBundles: 0, santaExp: 0, reindeerExp: 0,
    completed: { child: 0 }, unlocked: ["child"], createdAt: now,
  };
}

// Gifts exist from the start grant, punch rounds (earnedBundles) and song grades (bonusBundles, may be negative).
export function conserved(profile) {
  const bonus = profile.bonusBundles ?? 0;
  return [profile.owned, profile.ready, profile.dispatched, profile.earnedBundles].every(isCount) && Number.isSafeInteger(bonus)
    && profile.owned + profile.ready + profile.dispatched === START_GIFTS + (profile.earnedBundles + bonus) * BUNDLE;
}

// Growth exp (planning/santa-gym.md 2절). Santa: every bundle a punch collected, multiplier share included.
// Reindeer: every bundle a song delivered. Profiles from before growth have no fields: santa exp is then the
// punch bundles (no multiplier existed) and reindeer exp is everything that ever reached ready, since only songs fill it.
export function growthExp(profile) {
  return {
    santaExp: profile.santaExp ?? profile.earnedBundles,
    reindeerExp: profile.reindeerExp ?? (profile.ready + profile.dispatched) / BUNDLE,
  };
}

export function deliveryKey(areaId, cohortId) {
  return areaId + "/" + cohortId;
}

// 학급 모드 (planning/world/account.md): gifts collected and sent with the class never mix with the player's own.
// `sent` is only this player's share. The class total is added up by the server.
export const classPurse = profile => ({ owned: profile.class?.owned ?? 0, sent: profile.class?.sent ?? 0 });
export const isRoundId = value => typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

// Which records a command needs. The storage adapter reads them inside one transaction.
export function readsFor(command) {
  switch (command?.type) {
    case "finishRun":
      // A delivery run with a destination also reads that area's child row.
      return { run: command.runId, operation: "finish/" + command.runId,
        delivery: command.areaId ? deliveryKey(command.areaId, "child") : undefined };
    case "startRun": case "cancelRun":
      return { run: command.runId, operation: "finish/" + command.runId };
    case "dispatch":
      return { operation: command.operationId, delivery: deliveryKey(command.areaId, command.cohortId ?? "child") };
    default:
      return {};
  }
}

// Decide a command against the records read in the same transaction.
// Returns { ok, writes: { profile?, run?, operation?, delivery? }, receipt } or { ok: false, code }.
export function plan(command, view, now = Date.now()) {
  const profile = view.profile;
  if (!profile || !conserved(profile)) return fail(CODES.SAVE_UNAVAILABLE);
  switch (command?.type) {
    case "startRun": return planStart(command, view, now);
    case "finishRun": return planFinish(command, view, now);
    case "cancelRun": return planCancel(command, view, now);
    case "dispatch": return planDispatch(command, view, now);
    default: return fail(CODES.UNKNOWN_COMMAND);
  }
}

function bump(profile, change) {
  return { ...profile, ...change, revision: profile.revision + 1 };
}

function planStart({ runId, kind, songId = "", areaId = "", target = 0, loadBundles, classRound = "", speed = 100 }, { profile, run }, now) {
  if (typeof runId !== "string" || !runId || !["punch", "delivery"].includes(kind)) return fail(CODES.INVALID_AMOUNT);
  if (classRound && (!isRoundId(classRound) || areaId)) return fail(CODES.INVALID_AMOUNT);
  const maxBundles = kind === "delivery" ? SONG_LIMITS[songId] : 0;
  if (kind === "delivery" && !maxBundles) return fail(CODES.INVALID_AMOUNT);
  // How much the song carries: notes × 1, 1.5 or 2 (santa-gym 10절). A client that sends none loads one bundle a note.
  if (kind === "punch" && loadBundles !== undefined) return fail(CODES.INVALID_AMOUNT);
  const load = kind === "delivery" ? loadBundles ?? maxBundles : 0;
  if (kind === "delivery" && !isValidLoad(maxBundles, load)) return fail(CODES.INVALID_AMOUNT);
  if (!isSpeed(speed) || (kind === "punch" && speed !== 100)) return fail(CODES.INVALID_AMOUNT);
  // A destination (child cohort) makes the run deliver straight to that area when it settles.
  if (areaId && (kind !== "delivery" || typeof areaId !== "string" || !Number.isSafeInteger(target) || target < 1)) {
    return fail(CODES.INVALID_AMOUNT);
  }
  if (run) {
    if (run.kind !== kind || run.songId !== songId || (run.areaId ?? "") !== areaId || (run.classRound ?? "") !== classRound
      || (run.speed ?? 100) !== speed
      || (kind === "delivery" && (run.loadBundles ?? run.maxBundles) !== load)) return fail(CODES.RUN_CONFLICT);
    return { ok: true, writes: {}, receipt: { runId, status: run.status, balances: balances(profile), replayed: true } };
  }
  if ((classRound ? classPurse(profile).owned : profile.owned) < load * BUNDLE) {
    return { ...fail(CODES.INSUFFICIENT_STOCK), need: load * BUNDLE, balances: balances(profile) };
  }
  const record = { runId, kind, songId, maxBundles, status: "active", epoch: profile.epoch, startedAt: now,
    ...(kind === "delivery" ? { loadBundles: load } : {}), ...(speed !== 100 ? { speed } : {}), ...(areaId ? { areaId, target } : {}), ...(classRound ? { classRound } : {}) };
  return { ok: true, writes: { run: record }, receipt: { runId, status: "active", balances: balances(profile) } };
}

function planFinish({ runId, bundles, areaId = "", grade: sentGrade = "", noteAccuracy, review }, { profile, run, operation, delivery }, now) {
  // A client that sends no grade (a game page from before grades) settles at plain value.
  const grade = sentGrade || "okay";
  if (!run) return fail(CODES.UNKNOWN_RUN);
  if (noteAccuracy !== undefined && (run.kind !== "delivery" || !sentGrade)) return fail(CODES.INVALID_AMOUNT);
  if (!isCount(bundles)) return fail(CODES.INVALID_AMOUNT);
  if ((run.areaId ?? "") !== areaId) return fail(CODES.RUN_CONFLICT);
  if (run.status === "canceled" || run.epoch !== profile.epoch) return fail(CODES.RUN_CANCELED);
  const terms = reviewTerms({runId, review, noteAccuracy},run.kind);
  if (!terms) return fail("REVIEW_REQUIRED");
  if (run.status === "settled") {
    if (run.bundles !== bundles || !operation || JSON.stringify(operation.args.review) !== JSON.stringify(review) || JSON.stringify(operation.args.noteAccuracy) !== JSON.stringify(noteAccuracy) || (run.kind === "delivery" && (operation.args.grade ?? "okay") !== grade)) {
      return fail(CODES.RUN_CONFLICT);
    }
    return { ok: true, writes: {}, receipt: { ...operation.receipt, replayed: true } };
  }
  let gifts;
  let next;
  let arrival = null;
  let deliveryRow;
  let bonusBundles = 0;
  let levelPct = 100;
  let growth;
  const exp = growthExp(profile);
  const purse = run.classRound ? classPurse(profile) : null;
  // 오늘의 기운: the first exp of each local day counts twice, up to a cap. Exp only, never gifts.
  const day = dayKey(now);
  if (run.kind === "punch") {
    // `bundles` are the boxes opened; the santa multiplier collects more (the extra counts as bonus gifts).
    const earned = reviewedAmount(bundles, terms);
    const settled = punchSettle(earned, exp.santaExp);
    gifts = settled.collected * BUNDLE;
    const { vigorExp, vigor } = useVigor("santa", settled.santaExpGain, profile.vigor, day);
    const santaExp = exp.santaExp + settled.santaExpGain + vigorExp;
    next = bump(profile, { ...(purse ? { class: { owned: purse.owned + gifts, sent: purse.sent } }
      : { owned: profile.owned + gifts, earnedBundles: profile.earnedBundles + earned,
        bonusBundles: (profile.bonusBundles ?? 0) + settled.strengthBundles }), santaExp, reindeerExp: exp.reindeerExp, vigor });
    growth = { day, vigorExp, strengthPct: settled.strengthPct, strengthBundles: settled.strengthBundles,
      exp: { kind: "santa", before: exp.santaExp, after: santaExp }, level: levelChange("santa", exp.santaExp, santaExp) };
  } else {
    // `bundles` are the notes hit; each note carries load ÷ notes of the stock, rounded down, and the rest stays.
    if (bundles > run.maxBundles) return fail(CODES.INVALID_AMOUNT);
    if (!Object.hasOwn(GRADE_BONUS, grade)) return fail(CODES.INVALID_AMOUNT);
    const load = run.loadBundles ?? run.maxBundles;
    const loadedBundles = creditedLoad(load, run.maxBundles, bundles, run.speed);
    const loaded = loadedBundles * BUNDLE;
    if ((purse ?? profile).owned < loaded) return { ...fail(CODES.INSUFFICIENT_STOCK), balances: balances(profile) };
    // Difficulty and grade, then the reindeer multiplier: magic gifts added, or a few dropped off the sleigh.
    levelPct = sentGrade || run.speed ? levelPercent(run.songId) : 100;
    const precisionPct = precisionPercent(noteAccuracy, run.maxBundles, bundles, grade);
    if (precisionPct === null) return fail(CODES.INVALID_AMOUNT);
    const settled = precisionSettlement(loadedBundles, grade, levelPct, exp.reindeerExp, precisionPct, terms);
    bonusBundles = settled.bonusBundles;
    gifts = settled.delivered * BUNDLE;
    const { vigorExp, vigor } = useVigor("reindeer", settled.reindeerExpGain, profile.vigor, day);
    const reindeerExp = exp.reindeerExp + settled.reindeerExpGain + vigorExp;
    // A class song sends straight to the class map.
    next = bump(profile, { ...(purse ? { class: { owned: purse.owned - loaded, sent: purse.sent + gifts } }
      : { owned: profile.owned - loaded, ready: profile.ready + gifts,
        bonusBundles: (profile.bonusBundles ?? 0) + bonusBundles }), santaExp: exp.santaExp, reindeerExp, vigor });
    growth = { day, vigorExp, loadBundles: load, loadedBundles,
      ...(noteAccuracy !== undefined ? { precisionPct, precisionBundles: settled.precisionBundles } : {}), strengthPct: settled.strengthPct, strengthBundles: settled.strengthBundles,
      exp: { kind: "reindeer", before: exp.reindeerExp, after: reindeerExp }, level: levelChange("reindeer", exp.reindeerExp, reindeerExp) };
    if (run.areaId) {
      // Straight to the destination: as many as its children still wait for; the rest stays ready to send.
      const sent = delivery?.sent ?? 0;
      const amount = Math.min(gifts, Math.max(0, run.target - sent));
      if (amount > 0) {
        const landed = arrive(next, run.areaId, "child", sent, amount, run.target);
        next = landed.profile;
        deliveryRow = { key: deliveryKey(run.areaId, "child"), areaId: run.areaId, cohortId: "child", sent: sent + amount, updatedAt: now };
        arrival = { areaId: run.areaId, amount, sent: sent + amount, target: run.target, firstArrival: sent === 0,
          completed: landed.completedNow, unlocked: landed.unlocking };
      } else {
        arrival = { areaId: run.areaId, amount: 0, sent, target: run.target, firstArrival: false, completed: false, unlocked: false };
      }
    }
  }
  const receipt = { operationId: "finish/" + runId, kind: run.kind, runId, songId: run.songId, bundles, gifts,
    ...(run.kind === "delivery" ? { grade, levelPct, bonusBundles } : {}),
    ...(run.speed ? { speed: run.speed, timeScaled: true } : {}),
    ...(review ? terms : {}), ...growth,
    ...(arrival ? { arrival } : {}),
    ...(purse ? { class: { before: purse, after: classPurse(next) } } : {}),
    before: balances(profile), balances: balances(next), revision: next.revision, at: now };
  const args = { runId, bundles, ...(review ? {review} : {}), ...(noteAccuracy !== undefined ? { noteAccuracy } : {}), ...(run.areaId ? { areaId: run.areaId } : {}), ...(run.kind === "delivery" ? { grade } : {}),
    ...(run.classRound ? { classRound: run.classRound } : {}) };
  return {
    ok: true,
    writes: {
      profile: next,
      run: { ...run, status: "settled", bundles, settledAt: now },
      operation: { operationId: receipt.operationId, kind: "finish", args, receipt },
      ...(deliveryRow ? { delivery: deliveryRow } : {}),
    },
    receipt,
  };
}

// Move `amount` from ready to an area and update completion and unlocking. The caller checked the limits.
export function arrive(profile, areaId, cohortId, sent, amount, target) {
  const completedNow = sent + amount === target;
  const completed = { ...profile.completed, [cohortId]: (profile.completed[cohortId] ?? 0) + (completedNow ? 1 : 0) };
  const unlocking = cohortId === "child" && completedNow && completed.child === AREA_COUNT;
  const unlocked = unlocking ? [...COHORTS] : profile.unlocked;
  return {
    profile: { ...profile, ready: profile.ready - amount, dispatched: profile.dispatched + amount, completed, unlocked },
    completedNow, unlocking,
  };
}

function planCancel({ runId }, { profile, run }, now) {
  if (!run) return fail(CODES.UNKNOWN_RUN);
  if (run.status === "settled") return fail(CODES.RUN_CONFLICT);
  if (run.status === "canceled") return { ok: true, writes: {}, receipt: { runId, status: "canceled", replayed: true } };
  return { ok: true, writes: { run: { ...run, status: "canceled", canceledAt: now } },
    receipt: { runId, status: "canceled", balances: balances(profile) } };
}

function planDispatch(command, { profile, operation, delivery }, now) {
  const { operationId, areaId, amount, target } = command;
  const cohortId = command.cohortId ?? "child";
  if (typeof operationId !== "string" || !operationId || typeof areaId !== "string" || !areaId) return fail(CODES.INVALID_AMOUNT);
  const args = { areaId, cohortId, amount, target };
  if (operation) {
    const same = Object.entries(args).every(([key, value]) => operation.args[key] === value);
    return same ? { ok: true, writes: {}, receipt: { ...operation.receipt, replayed: true } } : fail(CODES.OPERATION_CONFLICT);
  }
  if (!COHORTS.includes(cohortId) || !profile.unlocked.includes(cohortId)) return fail(CODES.LOCKED_COHORT);
  if (!Number.isSafeInteger(amount) || amount < 1 || !Number.isSafeInteger(target) || target < 1) return fail(CODES.INVALID_AMOUNT);
  const sent = delivery?.sent ?? 0;
  if (sent + amount > target) return { ...fail(CODES.OVER_TARGET), limit: Math.max(0, target - sent) };
  if (amount > profile.ready) return { ...fail(CODES.INSUFFICIENT_STOCK), limit: profile.ready };
  const nextSent = sent + amount;
  const landed = arrive(profile, areaId, cohortId, sent, amount, target);
  const { completedNow, unlocking } = landed;
  const next = bump(profile, {});
  Object.assign(next, landed.profile, { revision: next.revision });
  const receipt = { operationId, kind: "dispatch", areaId, cohortId, amount, sent: nextSent, target,
    firstArrival: sent === 0, completed: completedNow, unlocked: unlocking,
    before: balances(profile), balances: balances(next), revision: next.revision, at: now };
  return {
    ok: true,
    writes: {
      profile: next,
      delivery: { key: deliveryKey(areaId, cohortId), areaId, cohortId, sent: nextSent, updatedAt: now },
      operation: { operationId, kind: "dispatch", args, receipt },
    },
    receipt,
  };
}

// vigorLeft: how much exp can still count twice today (오늘의 기운), per character.
export function summarize(profile, now = Date.now()) {
  if (!profile) return null;
  const day = dayKey(now);
  return { ...balances(profile), earnedBundles: profile.earnedBundles, bonusBundles: profile.bonusBundles ?? 0, ...growthExp(profile),
    vigorLeft: { santa: vigorLeft("santa", profile.vigor, day), reindeer: vigorLeft("reindeer", profile.vigor, day) }, revision: profile.revision,
    class: classPurse(profile), completedChild: profile.completed.child ?? 0, unlocked: [...profile.unlocked], epoch: profile.epoch };
}

export function newId(prefix = "op") {
  const random = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix + "-" + random;
}

// Backup (contract v1 §오류, 백업): one JSON file holds the wallet and the map. Restoring replaces, never merges.
export const BACKUP_FORMAT = "santa-gift-wallet-backup";
export const BACKUP_MAX_BYTES = 20 * 1024 * 1024;

const byKey = key => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);

export function buildBackup({ profile, deliveries = [], operations = [], runs = [] }, now = Date.now()) {
  return {
    format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, datasetId: DATASET_ID, exportedAt: now,
    profile,
    deliveries: [...deliveries].sort(byKey("key")),
    operations: [...operations].sort(byKey("operationId")),
    // Only settled runs matter: they keep retried results from paying twice. Unfinished runs are dropped.
    runs: runs.filter(run => run.status === "settled").sort(byKey("runId")),
  };
}

const bad = reason => ({ ok: false, code: "BAD_BACKUP", reason });
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

// Validate a parsed backup before anything is written. `targets` maps child areaId → target when the map data is known.
export function checkBackup(data, { targets } = {}) {
  if (!isObject(data) || data.format !== BACKUP_FORMAT) return bad("format");
  if (data.schemaVersion !== SCHEMA_VERSION) return bad("version");
  if (data.datasetId !== DATASET_ID) return bad("dataset");
  if (!Number.isSafeInteger(data.exportedAt) || data.exportedAt < 0) return bad("format");
  const { profile, deliveries, operations, runs } = data;
  if (!isObject(profile) || ![deliveries, operations, runs].every(Array.isArray)) return bad("format");
  if (profile.key !== PROFILE_KEY || typeof profile.profileId !== "string" || !profile.profileId) return bad("profile");
  if (!Number.isSafeInteger(profile.epoch) || profile.epoch < 1 || !Number.isSafeInteger(profile.revision) || profile.revision < 1) return bad("profile");
  if (!conserved(profile)) return bad("balance");
  if ([profile.santaExp, profile.reindeerExp].some(value => value !== undefined && !isCount(value))) return bad("growth");
  if (!Object.values(classPurse(profile)).every(isCount)) return bad("class");
  if (!Array.isArray(profile.unlocked) || !profile.unlocked.includes("child")
    || !profile.unlocked.every(id => COHORTS.includes(id)) || new Set(profile.unlocked).size !== profile.unlocked.length) return bad("profile");
  if (!isObject(profile.completed) || !Object.entries(profile.completed).every(([id, n]) => COHORTS.includes(id) && isCount(n))) return bad("profile");
  const adultsOpen = profile.unlocked.length > 1;
  if (adultsOpen !== ((profile.completed.child ?? 0) === AREA_COUNT)) return bad("locked");

  const sentByKey = new Map();
  let sentTotal = 0;
  let childDone = 0;
  for (const row of deliveries) {
    if (!isObject(row) || typeof row.areaId !== "string" || !row.areaId || !COHORTS.includes(row.cohortId)) return bad("delivery");
    if (row.key !== deliveryKey(row.areaId, row.cohortId) || sentByKey.has(row.key)) return bad("delivery");
    if (!isCount(row.sent) || row.sent < 1) return bad("delivery");
    if (!profile.unlocked.includes(row.cohortId)) return bad("locked");
    if (targets && row.cohortId === "child") {
      const target = targets[row.areaId];
      if (!target || row.sent > target) return bad("delivery");
      if (row.sent === target) childDone += 1;
    }
    sentByKey.set(row.key, row.sent);
    sentTotal += row.sent;
  }
  if (!Number.isSafeInteger(sentTotal) || sentTotal !== profile.dispatched) return bad("balance");
  if (targets && childDone !== (profile.completed.child ?? 0)) return bad("delivery");

  // The history must add up to the final balances: every gift is accounted for by a receipt.
  const seen = new Set();
  const opSent = new Map();
  const finishes = [];
  for (const op of operations) {
    if (!isObject(op) || typeof op.operationId !== "string" || !op.operationId || seen.has(op.operationId) || !isObject(op.args)) return bad("history");
    seen.add(op.operationId);
    if (op.kind === "dispatch") {
      const { areaId, cohortId, amount } = op.args;
      if (!isCount(amount) || amount < 1) return bad("history");
      const key = deliveryKey(areaId, cohortId);
      opSent.set(key, (opSent.get(key) ?? 0) + amount);
    } else if (op.kind === "adjustment") {
      // Server-issued reductions are read-only history, never a playable command.
      if (op.operationId !== "adjust/delivery-fair-v1" || op.args.divisor !== 3
        || op.receipt?.operationId !== op.operationId || op.receipt.kind !== op.kind
        || !isCount(op.receipt.revision)) return bad("history");
      finishes.push(op);
    } else if (op.kind === "finish") {
      const bundles = op.args.bundles;
      if (op.args.classRound !== undefined && (!isRoundId(op.args.classRound) || op.receipt?.arrival)) return bad("history");
      if (!isCount(bundles) || op.operationId !== "finish/" + op.args.runId) return bad("history");
      if (!["punch", "delivery"].includes(op.receipt?.kind) || !Number.isSafeInteger(op.receipt.revision)) return bad("history");
      finishes.push(op);
      const arrival = op.receipt.arrival;
      if (arrival) {
        if (!isCount(arrival.amount) || arrival.areaId !== op.args.areaId) return bad("history");
        if (arrival.amount > 0) {
          const key = deliveryKey(arrival.areaId, "child");
          opSent.set(key, (opSent.get(key) ?? 0) + arrival.amount);
        }
      }
    } else return bad("history");
  }
  if (opSent.size !== sentByKey.size || [...opSent].some(([key, sent]) => sentByKey.get(key) !== sent)) return bad("history");

  // Replay the runs in the order they settled: each multiplier must be the one the exp at that moment gave.
  // Receipts from before growth carry no strengthPct: they were worth 100% and loaded one bundle a note.
  let punchBundles = 0;
  let deliveredBundles = 0;
  let bonusTotal = 0;
  let santaExp = 0;
  let reindeerExp = 0;
  let vigor;
  const purse = { owned: 0, sent: 0 };
  // Receipts from before 오늘의 기운 carry no day and got nothing extra.
  const vigorGain = (kind, gain, receipt) => {
    if (receipt.day === undefined) return receipt.vigorExp === undefined ? 0 : null;
    if (typeof receipt.day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(receipt.day)) return null;
    const used = useVigor(kind, gain, vigor, receipt.day);
    vigor = used.vigor;
    return used.vigorExp === receipt.vigorExp ? used.vigorExp : null;
  };
  for (const op of finishes.sort((a, b) => a.receipt.revision - b.receipt.revision)) {
    const { receipt } = op;
    if (op.kind === "adjustment") {
      const { before, after } = receipt;
      const reduced = (kind, exp) => LEVELS[kind][Math.max(1, Math.floor(levelOf(kind, exp) / 3)) - 1];
      if (!isObject(before) || !isObject(after) || before.sent !== purse.sent
        || before.santaExp !== santaExp || before.reindeerExp !== reindeerExp
        || !isCount(after.sent) || after.sent < Math.floor(purse.sent / 3) || after.sent > purse.sent
        || after.santaExp !== reduced("santa", santaExp) || after.reindeerExp !== reduced("reindeer", reindeerExp))
        return bad("history");
      // A round completed between the ranking correction and sync stays credited.
      purse.sent = after.sent;
      santaExp = after.santaExp;
      reindeerExp = after.reindeerExp;
      continue;
    }
    const bundles = op.args.bundles;
    const legacy = receipt.strengthPct === undefined;
    if (receipt.kind === "punch") {
      const terms = reviewTerms(op.args,"punch",receipt);
      if (!terms) return bad("history");
      const earned = reviewedAmount(bundles, terms);
      const settled = punchSettle(earned, legacy ? 0 : santaExp);
      if (!legacy && (receipt.strengthPct !== settled.strengthPct || receipt.strengthBundles !== settled.strengthBundles)) return bad("history");
      if (receipt.gifts !== settled.collected * BUNDLE) return bad("history");
      if (op.args.classRound) purse.owned += receipt.gifts;
      else {
        punchBundles += earned;
        bonusTotal += settled.strengthBundles;
      }
      const extra = vigorGain("santa", settled.santaExpGain, receipt);
      if (extra === null) return bad("history");
      santaExp += settled.santaExpGain + extra;
    } else {
      const notes = SONG_LIMITS[receipt.songId];
      // Receipts before difficulty levels carry no levelPct and were worth 100%.
      const speed = receipt.speed ?? 100;
      if (!notes || bundles > notes || !validDifficulty(receipt)) return bad("history");
      const load = receipt.loadBundles ?? notes;
      if (!isValidLoad(notes, load)) return bad("history");
      const loaded = creditedLoad(load, notes, bundles, receipt.timeScaled ? speed : 100);
      if ((receipt.loadedBundles ?? bundles) !== loaded) return bad("history");
      const settled = verifiedDelivery(op.args, receipt, notes, loaded, legacy ? 0 : reindeerExp);
      if (!settled) return bad("history");
      if (!legacy && (receipt.strengthPct !== settled.strengthPct || receipt.strengthBundles !== settled.strengthBundles)) return bad("history");
      if ((receipt.bonusBundles ?? 0) !== settled.bonusBundles) return bad("history");
      if (op.args.classRound) {
        purse.owned -= loaded * BUNDLE;
        purse.sent += settled.delivered * BUNDLE;
        if (purse.owned < 0) return bad("class");
      } else {
        deliveredBundles += settled.delivered;
        bonusTotal += settled.bonusBundles;
      }
      const extra = vigorGain("reindeer", settled.reindeerExpGain, receipt);
      if (extra === null) return bad("history");
      reindeerExp += settled.reindeerExpGain + extra;
    }
  }
  const exp = growthExp(profile);
  if (classPurse(profile).owned !== purse.owned || classPurse(profile).sent !== purse.sent) return bad("class");
  if (punchBundles !== profile.earnedBundles || bonusTotal !== (profile.bonusBundles ?? 0)
    || deliveredBundles * BUNDLE !== profile.ready + profile.dispatched) return bad("history");
  if (exp.santaExp !== santaExp || exp.reindeerExp !== reindeerExp) return bad("growth");
  const usedToday = value => JSON.stringify([value?.day ?? "", value?.santa ?? 0, value?.reindeer ?? 0]);
  if (usedToday(profile.vigor) !== usedToday(vigor)) return bad("growth");

  const runIds = new Set();
  for (const run of runs) {
    if (!isObject(run) || typeof run.runId !== "string" || run.status !== "settled" || runIds.has(run.runId)) return bad("history");
    if (!seen.has("finish/" + run.runId)) return bad("history");
    runIds.add(run.runId);
  }
  return {
    ok: true,
    backup: data,
    summary: { ...summarize(profile), exportedAt: data.exportedAt, areas: deliveries.filter(row => row.cohortId === "child").length },
  };
}

// The profile written by a restore: a new epoch so runs and sends from before the restore are refused.
export function restoredProfile(backupProfile, currentProfile, now = Date.now()) {
  const epoch = Math.max(backupProfile.epoch, currentProfile?.epoch ?? 0) + 1;
  const revision = Math.max(backupProfile.revision, currentProfile?.revision ?? 0) + 1;
  return { ...backupProfile, epoch, revision, restoredAt: now };
}
