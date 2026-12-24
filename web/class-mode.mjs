// 학급 모드 while a game runs (planning/world/account.md). The Godot games stay as they are: this file stands between
// them and the wallet, marks every run with the class round and shows the class gifts where they expect their own.
import { classView, usingAccount } from "./santa-account.mjs";
import { classPurse } from "./gift-wallet-core.mjs";

const purse = ({ owned, sent }) => ({ owned, ready: 0, dispatched: sent });
export const classSummary = summary => ({ ...summary, ...purse(summary.class ?? classPurse({})) });

// view: what the server said about the class. look(): asks again, because the teacher may close early or add time while a
// player is in a game. closed(): the class ended, so no new round may start.
export function createClassGame(wallet, view, { closed, look = async () => null, clock = () => Date.now(), patience = 2_500 }) {
  let skew = view.now - clock();
  let total = view.total.sent;
  async function openRound() {
    // A slow or lost connection must not stop a round: the last answer decides then, and the save is counted by the server.
    const wait = new Promise(resolve => setTimeout(resolve, patience, null));
    const next = await Promise.race([look().catch(() => null), wait]);
    if (next) {
      view = next;
      skew = next.now - clock();
      total = Math.max(total, next.total.sent);
    }
    return view.round && clock() + skew < view.round.closesAt ? view.round.id : null;
  }
  return {
    get total() { return total; },
    async command(command) {
      const { areaId, target, ...rest } = command; // the class map is the destination, not a country
      if (rest.type === "startRun") {
        const round = await openRound();
        if (!round) {
          closed();
          return { ok: false, code: "CLASS_CLOSED" };
        }
        rest.classRound = round;
      }
      const result = await wallet.command(rest);
      if (result.summary) result.summary = classSummary(result.summary);
      const { receipt } = result;
      if (!receipt?.balances) return result;
      if (rest.type === "summary") return { ...result, receipt: { ...receipt, balances: classSummary(receipt.balances) } };
      const own = receipt.class ? purse(receipt.class.after) : purse(classPurse({ class: result.summary?.class }));
      const shown = { ...receipt, balances: own, ...(receipt.class ? { before: purse(receipt.class.before) } : {}) };
      if (receipt.kind === "delivery") {
        if (!receipt.replayed) total += receipt.gifts;
        shown.arrival = { areaId: "class", amount: receipt.gifts, sent: total, target: view.targets.world, firstArrival: false, completed: false, unlocked: false };
      }
      return { ...result, receipt: shown };
    },
  };
}

// Before the engine starts. null: class mode is not open for this player now.
export async function prepareClassGame(wallet, options) {
  if (!usingAccount()) return null;
  const view = await classView();
  if (!view.joined || view.teaches || !view.round) return null;
  return { view, game: createClassGame(wallet, view, { look: classView, ...options }),
    destination: { areaId: "class", name: "우리 반 지도", target: view.targets.world, sent: view.total.sent } };
}

export function leftText(ms) {
  if (ms <= 0) return "끝났어요";
  return ms < 60_000 ? Math.ceil(ms / 1000) + "초 남았어요" : Math.ceil(ms / 60_000) + "분 남았어요";
}

// Who sent something since the last look: their sleighs fly over the map, anyone's turn when many did.
export function newFlights(before, players, random = Math.random) {
  const last = new Map(before.map(player => [player.number, player.at]));
  return players.filter(player => !player.mine && player.at > (last.get(player.number) ?? 0))
    .map(player => [random(), { tier: player.reindeer, label: player.number + "번" }])
    .sort((a, b) => a[0] - b[0]).map(([, flight]) => flight);
}

// 학급 관리: every student once, by how far they have come. `here` finished a round in the time that is open now.
export function studentGroups({ students = [], players }) {
  const here = new Set(players.filter(player => player.here).map(player => player.number));
  const pick = test => students.filter(test).map(({ number }) => number);
  return { all: students.length, here: pick(({ number }) => here.has(number)), ready: pick(({ number, ready }) => ready && !here.has(number)),
    missing: pick(({ number, ready }) => !ready && !here.has(number)) };
}

// 선물 보낸 순위: everyone, most first. The same amount is the same rank; who sent nothing yet follows by number, with rank 0.
export function sentRanking(players) {
  const sorted = players.map(player => ({ ...player, sent: player.sent ?? 0 })).sort((a, b) => b.sent - a.sent || a.number - b.number);
  return sorted.map(player => ({ ...player, rank: player.sent > 0 ? 1 + sorted.filter(other => other.sent > player.sent).length : 0 }));
}
