// 산타 체육관 성장 밸런스 측정 (planning/santa-gym.md 9절).
// 가상 플레이어가 "재고가 곡 상한 이상이면 연주, 아니면 펀치"로 놀 때
// 산타·순록 체형이 언제 바뀌고 세계(어린이 24억 명 = 240,316묶음)를 언제 채우는지 잰다.
// 실행: node tools/gym_balance.mjs [--no-growth] [--santa=box|collected] [--reindeer=loaded|level] [--load=1|2|3|all] [--summary]
// --daily=분 --vigor=산타,순록: 하루에 그만큼만 놀 때 날마다의 체형(오늘의 기운 = 하루 처음 쌓는 경험치를 그만큼까지 두 배).
// --load: 곡에 실을 수 있는 최대량 = 음표 수 × N묶음(기본 2, 최소는 음표 수). 플레이어는 재고 안에서 최대로 싣는다.
import { SONG_LIMITS, SONG_LEVELS, LEVEL_PERCENT, GRADE_BONUS, START_GIFTS, BUNDLE } from "../web/gift-wallet-core.mjs";
import { regions } from "../planning/world/data/regions.mjs";
import { CURVE as GYM_CURVE, CURVE_EXPONENT, LEVEL_MAX, TIER_PERCENT, TIER_START, VIGOR_CAP } from "../web/santa-gym-core.mjs";

const args = new Set(process.argv.slice(2));
const GROWTH = !args.has("--no-growth");
// reindeer=loaded: 썰매에 실은 묶음(비교용). level: 실은 묶음 × 난이도%. delivered: 곡으로 배달한 묶음 전부(난이도·판정·순록 배수 포함, 2026-12-11 결정).
const REINDEER_RULE = [...args].find(a => a.startsWith("--reindeer="))?.split("=")[1] ?? "delivered";
// santa=box: 산타 경험치에 상자 묶음만(첫 초안, 비교용). santa=collected: 그동안 모은 선물 전부(배수 몫 포함, 2026-12-11 결정).
const SANTA_RULE = [...args].find(a => a.startsWith("--santa="))?.split("=")[1] ?? "collected";
const LOAD_ARG = [...args].find(a => a.startsWith("--load="))?.split("=")[1] ?? "2";
const LOAD_MAX = LOAD_ARG === "all" ? Infinity : Number(LOAD_ARG);
const SUMMARY = args.has("--summary");
// policy=greedy: 재고가 최소량만 되면 연주. policy=hoard: 최대량을 채울 때까지(최대가 없으면 펀치 10판) 모았다가 한 번에 싣는다.
const POLICY = [...args].find(a => a.startsWith("--policy="))?.split("=")[1] ?? "greedy";

// 레벨 곡선과 배수 표는 성장 규칙(web/santa-gym-core.mjs)에서 가져온다. --curve·--deer-curve로 계수만 바꿔 비교할 수 있다.
const table = coefficient => Array.from({ length: LEVEL_MAX }, (_, i) => Math.round(coefficient * i ** CURVE_EXPONENT / 10) * 10);
const TIER_PCT = TIER_PERCENT;
// --curve=K: 산타 곡선 계수(기본은 성장 규칙의 값).
const CURVE = Number([...args].find(a => a.startsWith("--curve="))?.split("=")[1] ?? GYM_CURVE.santa);
const LEVELS = table(CURVE);
const level = power => LEVELS.filter(need => power >= need).length;
const tier = power => TIER_START.filter(start => level(power) >= start).length; // 1..8
// --deer-curve=K: 순록 곡선 계수(기본은 성장 규칙의 값). 순록 경험치는 배달한 양이라 산타보다 몇 배 커서 곡선을 따로 둔다.
const DEER_CURVE = Number([...args].find(a => a.startsWith("--deer-curve="))?.split("=")[1] ?? GYM_CURVE.reindeer);
const DEER_LEVELS = table(DEER_CURVE);
const deerTier = power => TIER_START.filter(start => DEER_LEVELS.filter(need => power >= need).length >= start).length;
const pct = power => (GROWTH ? TIER_PCT[tier(power) - 1] : 100);
const deerPct = power => (GROWTH ? TIER_PCT[deerTier(power) - 1] : 100);

// 곡 길이(초, assets/audio/*.ogg). rush는 jingle 음원을 쓴다.
const SONG_SECONDS = { silent: 59, carol: 41, wish: 37, jingle: 89, angels: 66, rush: 89 };
const OVERHEAD = 15; // 시작·결과 화면 등 한 판마다 더 드는 초

// 가상 플레이어. 펀치 값은 modes/gift_punch/IMPLEMENTATION.md#밸런스-측정, 연주는 추정치.
const DAILY = Number([...args].find(a => a.startsWith("--daily="))?.split("=")[1] ?? 0);
const VIGOR = ([...args].find(a => a.startsWith("--vigor="))?.split("=")[1] ?? `${VIGOR_CAP.santa},${VIGOR_CAP.reindeer}`).split(",").map(Number);
const PLAYERS = [
  { name: "처음", punch: 55, punchSec: 36.7, songs: ["carol", "silent", "wish"], hit: 0.7, grade: "good" },
  { name: "보통", punch: 115, punchSec: 40.7, songs: ["jingle", "wish", "angels"], hit: 0.85, grade: "great" },
  { name: "익숙", punch: 194, punchSec: 46.5, songs: ["rush", "angels"], hit: 0.92, grade: "perfect" },
];
const WORLD = regions.reduce((sum, r) => sum + r[9], 0) / BUNDLE;
const KOREA = regions.find(r => r[1] === "KOR")[9] / BUNDLE;

function run(p, hoursLimit = 400) {
  let owned = START_GIFTS / BUNDLE, delivered = 0, santa = 0, deer = 0, sec = 0, punches = 0, songs = 0, turn = 0, songSec = 0;
  const santaTier = {}, deerTiers = {}, marks = {};
  let streak = 0;
  const days = [];
  let left = [...VIGOR];
  const vigor = (side, gain) => { const extra = DAILY ? Math.min(gain, left[side]) : 0; left[side] -= extra; return gain + extra; };
  while (sec < hoursLimit * 3600 && delivered < WORLD) {
    const song = p.songs[turn % p.songs.length];
    const want = POLICY === "hoard"
      ? (Number.isFinite(LOAD_MAX) ? owned >= SONG_LIMITS[song] * LOAD_MAX : owned >= SONG_LIMITS[song] && streak >= 10)
      : owned >= SONG_LIMITS[song];
    if (want) {
      streak = 0;
      turn++;
      // 실을 양: 음표 수(최소) ~ 음표 수 × LOAD_MAX(최대), 재고 안에서 최대. 놓친 음표 몫은 재고에 남는다.
      const load = Math.min(owned, SONG_LIMITS[song] * LOAD_MAX);
      const loaded = Math.round(load * p.hit);
      const out = loaded * LEVEL_PERCENT[SONG_LEVELS[song]] / 100 * (100 + GRADE_BONUS[p.grade]) / 100 * deerPct(deer) / 100;
      owned -= loaded; delivered += Math.floor(out);
      deer += REINDEER_RULE === "level" ? Math.round(loaded * LEVEL_PERCENT[SONG_LEVELS[song]] / 100)
        : REINDEER_RULE === "delivered" ? vigor(1, Math.floor(out)) : loaded;
      sec += SONG_SECONDS[song] + OVERHEAD; songSec += SONG_SECONDS[song] + OVERHEAD; songs++;
    } else {
      const got = Math.floor(p.punch * pct(santa) / 100);
      owned += got; santa += SANTA_RULE === "collected" ? vigor(0, got) : p.punch;
      sec += p.punchSec + OVERHEAD; punches++; streak++;
    }
    const min = Math.round(sec / 60);
    if (DAILY && sec >= (days.length + 1) * DAILY * 60) {
      days.push([level(santa), DEER_LEVELS.filter(need => deer >= need).length]);
      left = [...VIGOR];
    }
    santaTier[tier(santa)] ??= min; deerTiers[deerTier(deer)] ??= min;
    if (delivered >= KOREA) marks.korea ??= min;
    if (delivered >= WORLD * 0.1) marks.world10 ??= min;
  }
  return { p, days, santaTier, deerTier: deerTiers, marks, worldMin: delivered >= WORLD ? Math.round(sec / 60) : null,
    punches, songs, songShare: songSec / sec, santaPerMin: santa / (sec / 60), deerPerMin: deer / (sec / 60) };
}

const fmt = m => (m == null ? "—" : m < 60 ? `${m}분` : `${(m / 60).toFixed(1)}시간`);
console.log(`곡선 ${CURVE} · ${POLICY} · 싣기 최대 ×${LOAD_ARG} · 성장 ${GROWTH ? "켬" : "끔"} · 산타 힘 규칙 ${SANTA_RULE} · 순록 힘 규칙 ${REINDEER_RULE} · 순록 곡선 ${DEER_CURVE} · 세계 ${Math.round(WORLD).toLocaleString()}묶음 · 대한민국 ${Math.round(KOREA)}묶음`);
for (const r of PLAYERS.map(p => run(p))) {
  if (DAILY) {
    const at = n => r.days[n - 1] ? `${n}일 Lv ${r.days[n - 1].join("/")}` : `${n}일 세계 완료`;
    const full = side => { const n = r.days.findIndex(d => d[side] >= LEVEL_MAX); return n < 0 ? "—" : `${n + 1}일`; };
    console.log(`${r.p.name}\t${[1, 2, 3, 4, 7, 14].map(at).join("  ")}\t체형8 산타 ${full(0)} 순록 ${full(1)}`);
    continue;
  }
  if (SUMMARY) {
    console.log(`${r.p.name}\t세계100% ${fmt(r.worldMin)}\t곡 ${r.songs}판 펀치 ${r.punches}판\t연주 시간 ${(r.songShare * 100).toFixed(0)}%\t체형8 산타 ${fmt(r.santaTier[8])} 순록 ${fmt(r.deerTier[8])}`);
    continue;
  }
  console.log(`\n[${r.p.name}] 펀치 ${r.punches}판 · 곡 ${r.songs}판 · 분당 힘 산타 ${r.santaPerMin.toFixed(0)} / 순록 ${r.deerPerMin.toFixed(0)}`);
  console.log("  체형   " + [2, 3, 4, 5, 6, 7, 8].map(t => `${t}`.padStart(9)).join(""));
  console.log("  산타   " + [2, 3, 4, 5, 6, 7, 8].map(t => fmt(r.santaTier[t]).padStart(9)).join(""));
  console.log("  순록   " + [2, 3, 4, 5, 6, 7, 8].map(t => fmt(r.deerTier[t]).padStart(9)).join(""));
  console.log(`  대한민국 다 채움 ${fmt(r.marks.korea)} · 세계 10% ${fmt(r.marks.world10)} · 세계 100% ${fmt(r.worldMin)}`);
}
