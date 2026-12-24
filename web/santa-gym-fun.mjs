// 산타 체육관 · 키우는 재미 (planning/santa-gym-fun.md 5·6절). 순수 함수만: 저장, DOM 없음. 시계와 난수는 인자로 받는다.
// 모두 지갑 영수증(finish 판 기록)과 두 경험치에서 계산한다. 경험치·배수·선물 수는 바꾸지 않는다.
import { dayKey, growth, LEVEL_MAX, levelOf, tierOf } from "./santa-gym-core.mjs";
import { BUNDLE, SONG_LEVELS, SONG_LIMITS } from "./gift-wallet-core.mjs";

export const SONG_NAMES = Object.freeze({
  silent: "고요한 밤", saint: "산타 할아버지", carol: "아름답게 장식하세", noel: "저 들 밖에 한밤중에", joy: "기쁘다 구주 오셨네", wish: "즐거운 크리스마스",
  jingle: "징글벨", godrest: "만백성 기뻐하여라", angels: "천사들의 노래", ode: "환희의 송가", rush: "징글벨 썰매 질주", bells: "종소리 캐럴",
});
const DAY = 86_400_000;
const WHO = { santa: "산타", reindeer: "순록" };

// 영수증에서 펀치·배달 판만, 오래된 것부터. 다시 보낸 답(replayed)과 시간 없는 기록은 뺀다.
export function runsOf(receipts = []) {
  return receipts
    .filter(r => r && (r.kind === "punch" || r.kind === "delivery") && !r.replayed && Number.isFinite(r.at))
    .sort((a, b) => (a.revision ?? 0) - (b.revision ?? 0) || a.at - b.at);
}

// ── 기록판(5-2절) ──────────────────────────────────────────────
export function records(receipts, { since = null } = {}) {
  const runs = runsOf(receipts);
  const best = { punch: null, song: null };
  const perfect = new Set();
  const days = new Set();
  let punches = 0;
  let songs = 0;
  for (const run of runs) {
    days.add(dayKey(run.at));
    if (run.kind === "punch") {
      punches++;
      if (!best.punch || run.gifts > best.punch.gifts) best.punch = run;
    } else {
      songs++;
      if (!best.song || run.gifts > best.song.gifts) best.song = run;
      if (run.grade === "perfect") perfect.add(run.songId);
    }
  }
  const fresh = run => Boolean(run && since !== null && run.at > since);
  return {
    bestPunch: best.punch ? { gifts: best.punch.gifts, at: best.punch.at, fresh: fresh(best.punch) } : null,
    bestSong: best.song ? { gifts: best.song.gifts, songId: best.song.songId, at: best.song.at, fresh: fresh(best.song) } : null,
    perfectSongs: perfect.size,
    songTotal: Object.keys(SONG_LIMITS).length,
    days: days.size,
    punches, songs,
  };
}

// ── 도장 수첩(5-3절) ───────────────────────────────────────────
// 레벨마다 받은 날짜. 경험치 기록이 없는 예전 판에서 오른 레벨은 날짜 없이 받은 것으로 둔다.
export function stamps(kind, receipts, exp) {
  const level = levelOf(kind, exp);
  const dates = new Map();
  for (const run of runsOf(receipts)) {
    if (run.exp?.kind !== kind) continue;
    const from = levelOf(kind, run.exp.before);
    const to = levelOf(kind, run.exp.after);
    for (let at = from + 1; at <= to; at++) if (!dates.has(at)) dates.set(at, run.at);
  }
  return Array.from({ length: LEVEL_MAX }, (_, i) => ({
    level: i + 1,
    got: i + 1 <= level,
    at: dates.get(i + 1) ?? null,
    next: i + 1 === level + 1,
  }));
}

// 다음 도장의 이름은 첫 글자의 초성만 보여 준다: "바람 가르기" → "ㅂ???".
const INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
export function teaser(name) {
  const code = name.charCodeAt(0) - 0xac00;
  const first = code >= 0 && code < 11172 ? INITIALS[Math.floor(code / 588)] : name[0];
  return first + "???";
}

// ── 훈련 수첩(5-4절) ───────────────────────────────────────────
// 판을 하나씩 더하며 쌓은 값(stats)으로 판단한다. 처음 채운 판의 시각이 스티커 날짜다.
const man = bundles => bundles * BUNDLE;
export const TRAINING = Object.freeze([
  { id: "punch-first", who: "santa", icon: "glove", title: "첫 펀치", hint: "선물펀치 한 판", test: s => s.punches >= 1 },
  { id: "punch-50", who: "santa", icon: "gift", title: "한 판 선물 50만", hint: "펀치 한 판에 선물 50만 개 모으기", test: s => s.bestPunchGifts >= man(50) },
  { id: "punch-100", who: "santa", icon: "gift", title: "한 판 선물 100만", hint: "펀치 한 판에 선물 100만 개 모으기", test: s => s.bestPunchGifts >= man(100) },
  { id: "punch-150", who: "santa", icon: "gift", title: "한 판 선물 150만", hint: "펀치 한 판에 선물 150만 개 모으기", test: s => s.bestPunchGifts >= man(150) },
  { id: "punch-250", who: "santa", icon: "crown", title: "한 판 선물 250만", hint: "펀치 한 판에 선물 250만 개 모으기 · 산타 힘이 크면 쉬워져요", test: s => s.bestPunchGifts >= man(250), frame: true },
  { id: "punch-10", who: "santa", icon: "glove", title: "펀치 10판", hint: "선물펀치 10판", test: s => s.punches >= 10 },
  { id: "punch-50-rounds", who: "santa", icon: "glove", title: "펀치 50판", hint: "선물펀치 50판", test: s => s.punches >= 50 },
  { id: "punch-100-rounds", who: "santa", icon: "crown", title: "펀치 100판", hint: "선물펀치 100판", test: s => s.punches >= 100 },
  { id: "santa-1eok", who: "santa", icon: "gift", title: "모은 선물 1억", hint: "그동안 모은 선물 1억 개", test: s => s.collected >= man(10_000) },
  { id: "santa-tier-8", who: "santa", icon: "star", title: "전설의 근육산타", hint: "산타 체형 8", test: s => tierOf(levelOf("santa", s.santaExp)) >= 8, frame: true },
  { id: "song-first", who: "reindeer", icon: "note", title: "첫 배달", hint: "정식 곡 한 곡 배달", test: s => s.songs >= 1 },
  { id: "song-good", who: "reindeer", icon: "note", title: "좋아요 배달", hint: "좋아요 이상으로 배달", test: s => s.goodOrBetter },
  { id: "song-perfect", who: "reindeer", icon: "star", title: "최고예요 배달", hint: "최고예요 판정으로 배달", test: s => s.perfect, frame: true },
  { id: "song-load-2", who: "reindeer", icon: "sleigh", title: "썰매 가득", hint: "×2로 싣고 배달", test: s => s.fullLoad },
  { id: "song-level-4", who: "reindeer", icon: "note", title: "어려운 곡 배달", hint: "난이도 ★4 이상 곡 배달", test: s => s.hardSong },
  { id: "song-all", who: "reindeer", icon: "crown", title: "여섯 곡 배달", hint: "서로 다른 정식 곡 여섯 곡 배달", test: s => s.songSet.size >= 6, frame: true },
  { id: "song-rush", who: "reindeer", icon: "sleigh", title: "썰매 질주", hint: "징글벨 썰매 질주 배달", test: s => s.songSet.has("rush") },
  { id: "song-300", who: "reindeer", icon: "gift", title: "한 곡 선물 300만", hint: "한 곡으로 선물 300만 개 배달", test: s => s.bestSongGifts >= man(300) },
  { id: "song-50", who: "reindeer", icon: "note", title: "배달 50곡", hint: "정식 곡 50곡 배달", test: s => s.songs >= 50 },
  { id: "reindeer-tier-8", who: "reindeer", icon: "star", title: "전설의 별빛 순록", hint: "순록 체형 8", test: s => tierOf(levelOf("reindeer", s.reindeerExp)) >= 8, frame: true },
  { id: "both-day", who: "both", icon: "heart", title: "오늘은 둘 다", hint: "같은 날 펀치와 배달 둘 다 하기", test: s => s.bothDay, frame: true },
  { id: "both-tier-3", who: "both", icon: "heart", title: "둘 다 탄탄", hint: "산타와 순록 둘 다 체형 3", test: s => Math.min(s.santaTier, s.reindeerTier) >= 3 },
  { id: "both-20", who: "both", icon: "heart", title: "발맞춰 Lv 20", hint: "레벨 차이 2 이하로 둘 다 Lv 20", test: s => Math.min(s.santaLevel, s.reindeerLevel) >= 20 && Math.abs(s.santaLevel - s.reindeerLevel) <= 2, frame: true },
  { id: "both-tier-8", who: "both", icon: "crown", title: "전설의 한 팀", hint: "산타와 순록 둘 다 체형 8", test: s => Math.min(s.santaTier, s.reindeerTier) >= 8, frame: true },
]);

function emptyStats() {
  return {
    punches: 0, songs: 0, collected: 0, bestPunchGifts: 0, bestSongGifts: 0, santaExp: 0, reindeerExp: 0,
    goodOrBetter: false, perfect: false, fullLoad: false, hardSong: false, songSet: new Set(),
    days: new Map(), bothDay: false, santaLevel: 1, reindeerLevel: 1, santaTier: 1, reindeerTier: 1,
  };
}
function settleLevels(s) {
  s.santaLevel = levelOf("santa", s.santaExp);
  s.reindeerLevel = levelOf("reindeer", s.reindeerExp);
  s.santaTier = tierOf(s.santaLevel);
  s.reindeerTier = tierOf(s.reindeerLevel);
}
function addRun(s, run) {
  const day = dayKey(run.at);
  const kinds = s.days.get(day) ?? new Set();
  kinds.add(run.kind);
  s.days.set(day, kinds);
  if (kinds.size === 2) s.bothDay = true;
  if (run.kind === "punch") {
    s.punches++;
    s.collected += run.gifts ?? 0;
    s.bestPunchGifts = Math.max(s.bestPunchGifts, run.gifts ?? 0);
  } else {
    s.songs++;
    s.bestSongGifts = Math.max(s.bestSongGifts, run.gifts ?? 0);
    s.songSet.add(run.songId);
    if (["perfect", "great", "good"].includes(run.grade)) s.goodOrBetter = true;
    if (run.grade === "perfect") s.perfect = true;
    const notes = SONG_LIMITS[run.songId];
    if (notes && run.loadBundles === notes * 2) s.fullLoad = true;
    if ((SONG_LEVELS[run.songId] ?? 0) >= 4) s.hardSong = true;
  }
  if (run.exp?.kind === "santa") s.santaExp = Math.max(s.santaExp, run.exp.after);
  if (run.exp?.kind === "reindeer") s.reindeerExp = Math.max(s.reindeerExp, run.exp.after);
  settleLevels(s);
}

// 24칸의 상태: done, at(처음 채운 판의 시각, 모르면 null). `exp`는 지금 지갑의 두 경험치다.
export function training(receipts, exp = { santaExp: 0, reindeerExp: 0 }) {
  const stats = emptyStats();
  const doneAt = new Map();
  const mark = at => {
    for (const card of TRAINING) if (!doneAt.has(card.id) && card.test(stats)) doneAt.set(card.id, at);
  };
  for (const run of runsOf(receipts)) {
    addRun(stats, run);
    mark(run.at);
  }
  // 예전 판은 경험치 기록이 없어 지금 지갑의 경험치로 한 번 더 본다.
  stats.santaExp = Math.max(stats.santaExp, exp.santaExp ?? 0);
  stats.reindeerExp = Math.max(stats.reindeerExp, exp.reindeerExp ?? 0);
  settleLevels(stats);
  mark(null);
  return TRAINING.map(card => ({
    id: card.id, who: card.who, icon: card.icon, title: card.title, hint: card.hint, frame: Boolean(card.frame),
    done: doneAt.has(card.id), at: doneAt.get(card.id) ?? null,
  }));
}

// 아직 못 채운 칸 중 하나: 산타·순록 중 뒤처진 쪽 먼저, 그다음 목록 순서.
export function nextTraining(cards, states) {
  const behind = states.santa.level <= states.reindeer.level ? "santa" : "reindeer";
  return cards.find(card => !card.done && card.who === behind) ?? cards.find(card => !card.done) ?? null;
}

// ── 합동 포즈(5-5절) ───────────────────────────────────────────
export const DUO_POSES = Object.freeze([
  { id: "high-five", tier: 2, name: "하이파이브", say: ["짝!", "짝!"] },
  { id: "sleigh", tier: 4, name: "썰매 끌기 흉내", say: ["이랴!", "출발!"] },
  { id: "flex", tier: 6, name: "나란히 힘자랑", say: ["불끈!!", "쿵쿵!!"] },
  { id: "launch", tier: 8, name: "출동 준비", say: ["가자!", "세계로!"] },
]);
export const duoPoses = (santaTier, reindeerTier) =>
  DUO_POSES.map(pose => ({ ...pose, open: Math.min(santaTier, reindeerTier) >= pose.tier }));

// ── 출동식(6절) ────────────────────────────────────────────────
// 12월 24일과 25일, 한 해에 한 번.
export function sendoffDue(now, seenYear = null) {
  const date = new Date(now);
  return date.getMonth() === 11 && (date.getDate() === 24 || date.getDate() === 25) && seenYear !== date.getFullYear();
}
export function daysToChristmas(now) {
  const date = new Date(now);
  const christmas = new Date(date.getFullYear(), 11, 25);
  return Math.round((christmas - new Date(date.getFullYear(), date.getMonth(), date.getDate())) / DAY);
}

// ── 대사(5-1절) ────────────────────────────────────────────────
// 체형마다 말투가 조금씩 자신감 있어진다(1~2는 말줄임, 7~8은 느낌표).
export const LINES = Object.freeze({
  levelup: {
    santa: ["방금 몸이 가벼워졌어요!", "더 들 수 있을 것 같아요!", "소매가 또 끼네요. 좋은 신호예요!"],
    reindeer: ["방금 발굽이 가벼워졌어요!", "뿔이 조금 자란 것 같아요!", "썰매가 가볍게 느껴져요!"],
  },
  near: {
    santa: ["조금만 더 하면 레벨업이에요!", "한 판만 더 하면 될 것 같아요"],
    reindeer: ["조금만 더 달리면 레벨업이에요!", "한 곡만 더 하면 될 것 같아요"],
  },
  punch: {
    santa: ["상자 터지는 소리, 아직도 들려요", "팔이 뻐근하네요. 좋은 뻐근함!", "선물을 이만큼이나 모았어요!"],
  },
  perfect: {
    reindeer: ["노래에 맞춰 달리니까 날아갈 것 같았어요!", "최고예요! 발이 저절로 움직였어요"],
  },
  song: {
    reindeer: ["썰매 끌고 왔어요. 다리가 후끈해요!", "선물이 잘 도착했을까요?", "다음엔 더 많이 실어 봐요!"],
  },
  lag: {
    santa: ["저도 펀치하고 싶어요…", "순록만 너무 커지는 것 같아요"],
    reindeer: ["썰매 끌고 싶어서 발이 근질근질해요", "산타만 너무 커지는 것 같아요"],
  },
  welcome: {
    santa: ["다시 왔네요! 몸 풀고 시작해요", "기다리면서 스트레칭했어요!"],
    reindeer: ["다시 왔네요! 같이 달려요", "방울 닦으면서 기다렸어요!"],
  },
  countdown: {
    santa: ["크리스마스까지 {d}일! 선물이 아직 많아요", "{d}일 남았어요. 힘내서 모아요!"],
    reindeer: ["크리스마스까지 {d}일! 썰매 준비 끝!", "{d}일 남았어요. 세계를 돌아요!"],
  },
  christmas: {
    santa: ["메리 크리스마스! 오늘이 바로 그날이에요!"],
    reindeer: ["메리 크리스마스! 하늘이 우리를 기다려요!"],
  },
  idle: {
    santa: [
      ["숨이 차요… 그래도 해 볼게요", "아령이… 무거워요…"],
      ["배가 조금 들어간 것 같아요…", "쿠키는 하나만 먹을게요"],
      ["몸이 가벼워졌어요", "굴뚝 스쿼트 한 번 더!"],
      ["어깨가 단단해졌어요", "선물 자루가 가벼워요"],
      ["힘이 넘쳐요!", "무엇이든 들 수 있어요!"],
      ["썰매도 한 손으로 들어요!", "굴뚝이 좁아 보여요!"],
      ["북극곰도 팔씨름에서 이겼어요!", "체육관이 작아 보여요!"],
      ["오늘도 세계 한 바퀴쯤이야!", "전설의 근육산타 출동!"],
    ],
    reindeer: [
      ["다리가 후들후들해요…", "아직 잘 못 뛰어요…"],
      ["깡충! 조금 높이 뛰었어요", "당근 하나 더 먹을래요"],
      ["방울 소리 들었어요?", "구름까지 뛸 수 있을 것 같아요"],
      ["썰매 끈이 딱 맞아요", "눈밭을 한 바퀴 달렸어요"],
      ["바람보다 빨라요!", "뿔이 점점 멋있어져요!"],
      ["썰매 두 대도 끌 수 있어요!", "하늘을 달리는 게 쉬워요!"],
      ["별똥별을 따라잡았어요!", "발굽에서 별빛이 나요!"],
      ["하룻밤에 세계 일주쯤이야!", "전설의 별빛 순록 출동!"],
    ],
  },
});

const pick = (list, random) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];

// 체육관에 들어올 때 먼저 하는 말: 위 상황부터 맞는 것 하나. { kind, mood, text }
// context: { states, shows, last(가장 최근 판), lastVisit, now, random }
export function greeting({ states, shows = [], last = null, lastVisit = null, now = Date.now(), random = Math.random }) {
  const line = (mood, kind, extra = {}) => {
    let text = pick(LINES[mood][kind], random);
    for (const [key, value] of Object.entries(extra)) text = text.replace(`{${key}}`, value);
    return { kind, mood, text };
  };
  if (shows.length) return line("levelup", shows.at(-1).kind);
  const date = new Date(now);
  if (date.getMonth() === 11 && date.getDate() === 25) return line("christmas", random() < 0.5 ? "santa" : "reindeer");
  for (const kind of ["santa", "reindeer"]) {
    const state = states[kind];
    if (state.nextLevelExp !== null && state.progress >= 0.9) return line("near", kind);
  }
  if (last && (lastVisit === null || last.at > lastVisit) && now - last.at < 30 * 60_000) {
    if (last.kind === "punch") return line("punch", "santa");
    return line(last.grade === "perfect" ? "perfect" : "song", "reindeer");
  }
  const gap = states.santa.level - states.reindeer.level;
  if (Math.abs(gap) > 5) return line("lag", gap > 0 ? "reindeer" : "santa");
  if (lastVisit !== null && now - lastVisit > 2 * DAY) return line("welcome", random() < 0.5 ? "santa" : "reindeer");
  const left = daysToChristmas(now);
  if (left >= 1 && left <= 7) return line("countdown", random() < 0.5 ? "santa" : "reindeer", { d: left });
  return idleLine(random() < 0.5 ? "santa" : "reindeer", states, random);
}

export function idleLine(kind, states, random = Math.random) {
  return { kind, mood: "idle", text: pick(LINES.idle[kind][states[kind].tier - 1], random) };
}

// ── 새 소식(5절) ───────────────────────────────────────────────
// 지난번에 본 것(seen)과 지금을 비교한 새 소식 수. 레벨업(캐릭터마다 1), 새 스티커, 새 합동 포즈, 새 기록.
export function news(seen, { states, cards, poses, board }) {
  if (!seen) return 0;
  let count = 0;
  for (const kind of ["santa", "reindeer"]) if (states[kind].level > (seen[kind] ?? 1)) count++;
  const stickers = new Set(seen.training ?? []);
  count += cards.filter(card => card.done && !stickers.has(card.id)).length;
  const opened = new Set(seen.duo ?? []);
  count += poses.filter(pose => pose.open && !opened.has(pose.id)).length;
  if (board.bestPunch?.fresh) count++;
  if (board.bestSong?.fresh) count++;
  return count;
}

export function whoName(kind) {
  return WHO[kind];
}

export { dayKey, growth };
