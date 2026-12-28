// Gift ledger: replays wallet operations one at a time (planning/world/account.md).
// The game and the account server run this same file: tools/export_server_rules.mjs copies it. Pure: no storage, DOM or clock.
import { arrive, BUNDLE, classPurse, COHORTS, conserved, deliveryKey, GRADE_BONUS, growthExp, isRoundId, creditedLoad, reviewTerms, reviewedAmount, validDifficulty, verifiedDelivery, newProfile, plan, SONG_LIMITS } from "./gift-wallet-core.mjs";
import { isValidLoad, punchSettle, useVigor } from "./santa-gym-core.mjs";

const DAY_MS = 86_400_000;
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isId = value => typeof value === "string" && value.length > 0 && value.length <= 100;
const refuse = reason => ({ ok: false, reason });
const revisionOf = op => op.receipt.revision;
export const byRevision = (a, b) => revisionOf(a) - revisionOf(b);

// { profile, deliveries: { "410/child": sent } }
export const emptyLedger = (profileId, now = 0) => ({ profile: newProfile(profileId, now), deliveries: {} });

// Apply one stored operation. Its receipt must be exactly what the rules give at this point of the ledger.
// options.targets: child targets per area. options.now: refuse receipts from the future. options.maxPunch: most bundles a round can open.
export function replay(ledger, op, { targets, now, maxPunch } = {}) {
  if (!isObject(op) || !isId(op.operationId) || !isObject(op.args) || !isObject(op.receipt)) return refuse("format");
  const { receipt } = op;
  if (receipt.operationId !== op.operationId) return refuse("format");
  if (!isCount(receipt.revision) || receipt.revision <= ledger.profile.revision) return refuse("revision");
  if (!isCount(receipt.at) || (now !== undefined && receipt.at > now + DAY_MS)) return refuse("time");
  const next = op.kind === "finish" ? replayFinish(ledger, op, { targets, maxPunch })
    : op.kind === "dispatch" ? replayDispatch(ledger, op, targets) : refuse("kind");
  if (!next.ok) return next;
  next.ledger.profile.revision = receipt.revision;
  const { profile } = next.ledger;
  if (!conserved(profile)) return refuse("balance");
  const told = receipt.balances;
  if (told && ["owned", "ready", "dispatched"].some(name => told[name] !== profile[name])) return refuse("balance");
  return next;
}

// The day a receipt used for 오늘의 기운 is the player's local date, so it may differ from UTC by one day.
function vigorGain(kind, gain, receipt, profile) {
  if (receipt.day === undefined) return receipt.vigorExp === undefined ? { extra: 0, vigor: profile.vigor } : null;
  if (typeof receipt.day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(receipt.day)) return null;
  const noon = Date.parse(receipt.day + "T12:00:00Z");
  if (!Number.isFinite(noon) || Math.abs(noon - receipt.at) > 1.5 * DAY_MS) return null;
  const used = useVigor(kind, gain, profile.vigor, receipt.day);
  return used.vigorExp === receipt.vigorExp ? { extra: used.vigorExp, vigor: used.vigor } : null;
}

function replayFinish({ profile, deliveries }, op, { targets, maxPunch }) {
  const { args, receipt } = op;
  const { bundles } = args;
  if (!isCount(bundles) || !isId(args.runId) || op.operationId !== "finish/" + args.runId) return refuse("format");
  // Receipts from before growth carry no strengthPct: they were worth 100% and loaded one bundle a note.
  const legacy = receipt.strengthPct === undefined;
  // 학급 모드: the class purse moves instead of the player's own gifts. Growth is the same either way.
  const inClass = args.classRound !== undefined;
  if (inClass && (!isRoundId(args.classRound) || args.areaId || receipt.arrival)) return refuse("class");
  const purse = classPurse(profile);
  const exp = growthExp(profile);
  if (receipt.kind === "punch") {
    if (maxPunch !== undefined && bundles > maxPunch) return refuse("amount");
    const terms = reviewTerms(args,"punch",receipt);
    if (!terms) return refuse("review");
    const earned = reviewedAmount(bundles, terms);
    const settled = punchSettle(earned, legacy ? 0 : exp.santaExp);
    if (!legacy && (receipt.strengthPct !== settled.strengthPct || receipt.strengthBundles !== settled.strengthBundles)) return refuse("amount");
    if (receipt.gifts !== settled.collected * BUNDLE) return refuse("amount");
    const gain = vigorGain("santa", settled.santaExpGain, receipt, profile);
    if (!gain) return refuse("vigor");
    return { ok: true, ledger: { deliveries, profile: withVigor({ ...profile, ...exp,
      ...(inClass ? { class: { owned: purse.owned + receipt.gifts, sent: purse.sent } }
        : { owned: profile.owned + receipt.gifts, earnedBundles: profile.earnedBundles + earned,
          bonusBundles: (profile.bonusBundles ?? 0) + settled.strengthBundles }),
      santaExp: exp.santaExp + settled.santaExpGain + gain.extra }, gain.vigor) } };
  }
  if (receipt.kind !== "delivery") return refuse("kind");
  const notes = Object.hasOwn(SONG_LIMITS, receipt.songId) ? SONG_LIMITS[receipt.songId] : 0;
  const load = receipt.loadBundles ?? notes;
  // Receipts without a speed were played at the song's own tempo.
  const speed = receipt.speed ?? 100;
  const grade = args.grade ?? "okay";
  if (!notes || bundles > notes || !isValidLoad(notes, load) || !Object.hasOwn(GRADE_BONUS, grade)
    || !validDifficulty(receipt)) return refuse("amount");
  const loaded = creditedLoad(load, notes, bundles, receipt.timeScaled ? speed : 100);
  if ((receipt.loadedBundles ?? bundles) !== loaded || (inClass ? purse : profile).owned < loaded * BUNDLE) return refuse("amount");
  const settled = verifiedDelivery(args, receipt, notes, loaded, legacy ? 0 : exp.reindeerExp);
  if (!settled) return refuse("amount");
  if (!legacy && (receipt.strengthPct !== settled.strengthPct || receipt.strengthBundles !== settled.strengthBundles)) return refuse("amount");
  const gifts = settled.delivered * BUNDLE;
  if ((receipt.bonusBundles ?? 0) !== settled.bonusBundles || receipt.gifts !== gifts) return refuse("amount");
  const gain = vigorGain("reindeer", settled.reindeerExpGain, receipt, profile);
  if (!gain) return refuse("vigor");
  const next = withVigor({ ...profile, ...exp,
    ...(inClass ? { class: { owned: purse.owned - loaded * BUNDLE, sent: purse.sent + gifts } }
      : { owned: profile.owned - loaded * BUNDLE, ready: profile.ready + gifts,
        bonusBundles: (profile.bonusBundles ?? 0) + settled.bonusBundles }),
    reindeerExp: exp.reindeerExp + settled.reindeerExpGain + gain.extra }, gain.vigor);
  const { arrival } = receipt;
  if (!arrival) return args.areaId ? refuse("delivery") : { ok: true, ledger: { profile: next, deliveries } };
  if (!isObject(arrival) || arrival.areaId !== args.areaId || !isCount(arrival.amount) || arrival.amount > gifts) return refuse("delivery");
  if (arrival.amount === 0) return { ok: true, ledger: { profile: next, deliveries } };
  return land(next, deliveries, arrival.areaId, "child", arrival.amount, arrival.target, targets);
}

function replayDispatch({ profile, deliveries }, { args }, targets) {
  if (!COHORTS.includes(args.cohortId) || !profile.unlocked.includes(args.cohortId)) return refuse("locked");
  if (!isCount(args.amount) || args.amount < 1) return refuse("amount");
  return land(profile, deliveries, args.areaId, args.cohortId, args.amount, args.target, targets);
}

function land(profile, deliveries, areaId, cohortId, amount, target, targets) {
  if (typeof areaId !== "string" || !/^[0-9A-Za-z_-]{1,20}$/.test(areaId) || !isCount(target) || target < 1) return refuse("delivery");
  if (targets && cohortId === "child" && (!Object.hasOwn(targets, areaId) || targets[areaId] !== target)) return refuse("delivery");
  const key = deliveryKey(areaId, cohortId);
  const sent = deliveries[key] ?? 0;
  if (sent + amount > target || amount > profile.ready) return refuse("amount");
  return { ok: true, ledger: { profile: arrive(profile, areaId, cohortId, sent, amount, target).profile,
    deliveries: { ...deliveries, [key]: sent + amount } } };
}

const withVigor = (profile, vigor) => (vigor === undefined ? profile : { ...profile, vigor });

// Replay a list. Stops at the first operation the rules refuse.
export function replayAll(ledger, operations, options) {
  let current = ledger;
  for (const [index, op] of operations.entries()) {
    const result = replay(current, op, options);
    if (!result.ok) return { ...result, index };
    current = result.ledger;
  }
  return { ok: true, ledger: current };
}

// Two ledgers hold the same wallet. Revision, epoch and creation time are bookkeeping of one browser.
export function sameWallet(a, b) {
  const face = ({ profile, deliveries }) => JSON.stringify([profile.owned, profile.ready, profile.dispatched, profile.earnedBundles,
    profile.bonusBundles ?? 0, growthExp(profile), classPurse(profile), profile.completed.child ?? 0, [...profile.unlocked].sort(),
    Object.entries(deliveries).sort(([x], [y]) => (x < y ? -1 : 1))]);
  return face(a) === face(b);
}

// Settle operations again on top of a ledger that moved on without them (the same account played on two devices).
// Nothing is merged by hand: each one runs through the ordinary wallet rules. What no longer fits is dropped and counted.
export function rebase(ledger, operations) {
  let current = ledger;
  const settled = [];
  let dropped = 0;
  for (const op of operations) {
    const result = op.kind === "finish" ? again(current, op) : sendAgain(current, op);
    if (!result) { dropped += 1; continue; }
    current = { profile: result.writes.profile, deliveries: result.writes.delivery
      ? { ...current.deliveries, [result.writes.delivery.key]: result.writes.delivery.sent } : current.deliveries };
    settled.push(result.writes.operation);
  }
  return { ledger: current, operations: settled, dropped };
}

const viewRow = (deliveries, key) => (deliveries[key] ? { key, sent: deliveries[key] } : undefined);

function again({ profile, deliveries }, { args, receipt }) {
  const { runId, bundles, areaId = "", classRound } = args;
  const run = { type: "startRun", runId, kind: receipt.kind, songId: receipt.kind === "delivery" ? receipt.songId : "",
    ...(receipt.kind === "delivery" ? { loadBundles: receipt.loadBundles } : {}),
    ...(receipt.speed !== undefined ? { speed: receipt.speed } : {}),
    ...(areaId ? { areaId, target: receipt.arrival?.target } : {}), ...(classRound ? { classRound } : {}) };
  const started = plan(run, { profile }, receipt.at);
  if (!started.ok) return null;
  const finished = plan({ type: "finishRun", runId, bundles, areaId, noteAccuracy: args.noteAccuracy, review: args.review, ...(args.grade ? { grade: args.grade } : {}) },
    { profile, run: started.writes.run, delivery: areaId ? viewRow(deliveries, deliveryKey(areaId, "child")) : undefined }, receipt.at);
  return finished.ok ? finished : null;
}

function sendAgain({ profile, deliveries }, { operationId, args, receipt }) {
  const { areaId, cohortId, target } = args;
  const view = { profile, delivery: viewRow(deliveries, deliveryKey(areaId, cohortId)) };
  const send = amount => plan({ type: "dispatch", operationId, areaId, cohortId, amount, target }, view, receipt.at);
  let result = send(args.amount);
  // The other device may have sent part of it already: send what still fits, the rest stays 보낼 선물.
  for (let tries = 0; !result.ok && result.limit > 0 && tries < 2; tries += 1) result = send(result.limit);
  return result.ok ? result : null;
}
