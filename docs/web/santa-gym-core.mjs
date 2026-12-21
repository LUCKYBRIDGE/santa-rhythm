// 산타 체육관 성장 규칙 (planning/santa-gym.md 0·2·3·10절). 순수 함수만: 저장, DOM, 시계 없음.
// 경험치(쌓이기만 하는 값) → 힘 Lv 1~50 → 체형 1~8 → 배수. 지갑 정산과 체육관 화면이 같은 함수를 쓴다.
// 모든 양은 묶음(1묶음 = 선물 1만 개) 단위의 정수다.
import { GRADE_BONUS } from "./gift-wallet-core.mjs";

export const KINDS = Object.freeze(["santa", "reindeer"]);
export const LEVEL_MAX = 50;
export const CURVE_EXPONENT = 1.65;
// 힘 Lv L에 필요한 경험치 = 계수 × (L − 1)^1.65, 10 단위 반올림. 순록 경험치는 배달한 양이라 계수가 크다.
export const CURVE = Object.freeze({ santa: 40, reindeer: 95 });
// 체형이 바뀌는 힘 Lv과 그 체형의 배수(%). 산타는 모으기, 순록은 배달하기에 붙는다.
export const TIER_START = Object.freeze([1, 4, 9, 15, 22, 30, 40, 50]);
export const TIER_PERCENT = Object.freeze([100, 110, 125, 140, 160, 180, 200, 250]);
export const MEDAL_LEVELS = Object.freeze([10, 20, 30, 40, 50]);
// 곡에 싣는 양: 음표 수 × 100% / 150% / 200%. 최소는 곡 입장 조건(SONG_LIMITS)과 같다.
export const LOAD_PERCENT = Object.freeze([100, 150, 200]);

// 오늘의 기운(santa-gym-fun 8절): 날마다 처음 쌓는 경험치를 이만큼까지 두 배로 쌓는다. 경험치에만 붙고 선물에는 붙지 않는다.
// 순록 곡선이 산타의 약 2.4배라 상한도 그 비율로 둔다.
export const VIGOR_CAP = Object.freeze({ santa: 300, reindeer: 700 });

const isCount = value => Number.isSafeInteger(value) && value >= 0;
const checkKind = kind => {
  if (!KINDS.includes(kind)) throw new TypeError(`unknown kind: ${kind}`);
};
const checkCount = (value, name) => {
  if (!isCount(value)) throw new TypeError(`${name} must be a non-negative integer`);
};
const checkPercent = percent => {
  if (!TIER_PERCENT.includes(percent)) throw new TypeError(`unknown strength percent: ${percent}`);
};

const buildTable = coefficient => Object.freeze(Array.from({ length: LEVEL_MAX },
  (_, i) => Math.round(coefficient * i ** CURVE_EXPONENT / 10) * 10));
// LEVELS.santa[L − 1] = 힘 Lv L에 필요한 경험치. [0]은 0이다.
export const LEVELS = Object.freeze({ santa: buildTable(CURVE.santa), reindeer: buildTable(CURVE.reindeer) });

export function levelOf(kind, exp) {
  checkKind(kind);
  checkCount(exp, "exp");
  const table = LEVELS[kind];
  let level = 1;
  while (level < LEVEL_MAX && exp >= table[level]) level++;
  return level;
}

export function tierOf(level) {
  if (!Number.isSafeInteger(level) || level < 1 || level > LEVEL_MAX) throw new TypeError(`level out of range: ${level}`);
  let tier = 1;
  while (tier < TIER_START.length && level >= TIER_START[tier]) tier++;
  return tier;
}

export const tierPercent = tier => TIER_PERCENT[tier - 1];
export const strengthPercent = (kind, exp) => tierPercent(tierOf(levelOf(kind, exp)));

// 체육관 카드와 결과 화면이 읽는 한 캐릭터의 상태.
export function growth(kind, exp) {
  const level = levelOf(kind, exp);
  const tier = tierOf(level);
  const table = LEVELS[kind];
  const levelExp = table[level - 1];
  const nextLevelExp = level < LEVEL_MAX ? table[level] : null;
  const nextTierLevel = tier < TIER_START.length ? TIER_START[tier] : null;
  return {
    kind, exp, level, tier, percent: tierPercent(tier),
    levelExp, nextLevelExp,
    toNextLevel: nextLevelExp === null ? 0 : nextLevelExp - exp,
    // 막대 채움 0~1. 마지막 Lv은 가득 찬 막대.
    progress: nextLevelExp === null ? 1 : (exp - levelExp) / (nextLevelExp - levelExp),
    nextTierLevel,
    nextTierPercent: nextTierLevel === null ? null : TIER_PERCENT[tier],
    toNextTier: nextTierLevel === null ? 0 : table[nextTierLevel - 1] - exp,
    medals: MEDAL_LEVELS.filter(medal => level >= medal).length,
  };
}

// 이번 판으로 경험치가 before → after가 됐을 때의 변화. 결과 화면의 `힘 Lv 12 → 13`과 레벨업 연출에 쓴다.
export function levelChange(kind, before, after) {
  checkCount(before, "before");
  if (!isCount(after) || after < before) throw new TypeError("exp never decreases");
  const from = growth(kind, before);
  const to = growth(kind, after);
  return {
    from: from.level, to: to.level, gained: after - before,
    leveledUp: to.level > from.level,
    tierChanged: to.tier > from.tier,
    medal: MEDAL_LEVELS.filter(medal => from.level < medal && to.level >= medal).at(-1) ?? null,
    nextPercent: to.percent,
  };
}

// 펀치: 상자 묶음에 산타 배수를 곱해 모은다(늘어난 몫은 내림). 산타 경험치에는 모은 묶음 전부가 들어간다.
export function punchSettle(boxBundles, santaExp) {
  checkCount(boxBundles, "boxBundles");
  const strengthPct = strengthPercent("santa", santaExp);
  const collected = Math.floor(boxBundles * strengthPct / 100);
  return { collected, strengthPct, strengthBundles: collected - boxBundles, santaExpGain: collected };
}

// 기기 시계의 날짜 "2026-12-24". 오늘의 기운, 기록판, 출동식이 같은 날짜를 쓴다.
export function dayKey(at) {
  const date = new Date(at);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// 오늘 남은 기운. `vigor`는 지갑 프로필의 { day, santa, reindeer }(그날 이미 쓴 몫). 날짜가 다르면 새로 찬다.
export function vigorLeft(kind, vigor, day) {
  checkKind(kind);
  return VIGOR_CAP[kind] - (vigor?.day === day ? vigor[kind] ?? 0 : 0);
}

// 한 판에서 얻은 경험치 `gain`에 붙는 기운 몫과, 그만큼 쓴 다음 상태.
export function useVigor(kind, gain, vigor, day) {
  checkCount(gain, "gain");
  const vigorExp = Math.min(gain, vigorLeft(kind, vigor, day));
  const today = vigor?.day === day ? vigor : { day, santa: 0, reindeer: 0 };
  return { vigorExp, vigor: { ...today, [kind]: (today[kind] ?? 0) + vigorExp } };
}

// 곡에 실을 수 있는 양. 곡 입장에는 최소량만큼의 모은 선물이 필요하다.
export function loadOptions(notes, owned = Infinity) {
  if (!Number.isSafeInteger(notes) || notes < 1) throw new TypeError("notes must be a positive integer");
  return LOAD_PERCENT.map(percent => {
    const bundles = Math.floor(notes * percent / 100);
    return { percent, bundles, available: owned >= bundles };
  });
}

export const isValidLoad = (notes, load) => loadOptions(notes).some(option => option.bundles === load);

// 성공한 음표 몫만 썰매에 실린다(내림). 놓친 음표 몫은 모은 선물에 남는다.
export function loadedBundles(load, notes, hitNotes) {
  if (!isValidLoad(notes, load)) throw new TypeError(`load ${load} is not an option for ${notes} notes`);
  if (!Number.isSafeInteger(hitNotes) || hitNotes < 0 || hitNotes > notes) throw new TypeError("hitNotes out of range");
  return Math.floor(load * hitNotes / notes);
}

// 실은 묶음 × 난이도% × (100 + 판정%) × 순록 배수%. 늘어난 쪽은 내림, 줄어드는 쪽은 0 쪽으로 올림(지갑 songBonus와 같은 규칙).
function scaleDelivery(bundles, grade, levelPct, strengthPct) {
  const scaled = bundles * levelPct * (100 + GRADE_BONUS[grade]) * strengthPct;
  const whole = bundles * 1_000_000;
  return scaled >= whole ? Math.floor(scaled / 1_000_000) : Math.ceil(scaled / 1_000_000);
}

// 연주 정산. 순록 경험치에는 배달한 묶음 전부(배수 몫 포함)가 들어간다.
export function deliverySettle(loaded, grade, levelPct, reindeerExp) {
  checkCount(loaded, "loaded");
  if (!Object.hasOwn(GRADE_BONUS, grade)) throw new TypeError(`unknown grade: ${grade}`);
  if (!Number.isSafeInteger(levelPct) || levelPct < 100) throw new TypeError("levelPct must be at least 100");
  const strengthPct = strengthPercent("reindeer", reindeerExp);
  const delivered = scaleDelivery(loaded, grade, levelPct, strengthPct);
  const withoutStrength = scaleDelivery(loaded, grade, levelPct, 100);
  return {
    delivered, strengthPct,
    bonusBundles: delivered - loaded,
    strengthBundles: delivered - withoutStrength,
    reindeerExpGain: delivered,
  };
}

// 저장된 strengthPct가 그 시점 경험치의 배수와 같은지(백업 검사).
// strengthPct가 없는 예전 영수증은 배수가 생기기 전 판이라 늘 맞는 것으로 본다(배수 100).
export function strengthMatches(kind, expBefore, strengthPct) {
  checkKind(kind);
  if (strengthPct === undefined) return true;
  checkPercent(strengthPct);
  return strengthPercent(kind, expBefore) === strengthPct;
}

// 이름(설계 3절 "레벨 이름"과 체형 표). 체육관 카드, 레벨업 도장, 결과 화면이 같은 이름을 쓴다.
// 테스트가 planning/santa-gym.md의 표와 맞춰 본다.
export const TIER_NAMES = Object.freeze({
  santa: Object.freeze(["헐렁 산타", "포근 산타", "탄탄 산타", "힘센 산타", "근육 산타", "장사 산타", "거인 산타", "전설의 근육산타"]),
  reindeer: Object.freeze(["아기 순록", "꼬마 순록", "씩씩 순록", "튼튼 순록", "힘센 순록", "질주 순록", "하늘 순록", "전설의 별빛 순록"]),
});
export const LEVEL_NAMES = Object.freeze({
  santa: Object.freeze([
    "말랑 산타", "아령 구경꾼", "팔굽혀펴기 한 개", "우유 한 잔 산타", "숨찬 산타", "굴뚝 스쿼트", "순록이 놀람", "썰매 들기 연습", "소매가 조금 끼네", "동메달 근육",
    "선물 자루 한 손 번쩍", "눈사람 벤치프레스", "굴뚝 턱걸이", "순록 업고 달리기", "쿠키는 단백질", "어깨 넓은 산타", "모자가 작아 보임", "썰매가 끙", "엘프 코치 합류", "은메달 근육",
    "단추가 긴장함", "트리 통째로 배달", "눈보라 펀치", "북극곰과 팔씨름", "산타 체육관 개장", "썰매 한 손 운전", "순록이 쉬는 날", "굴뚝이 좁아짐", "오로라 스트레칭", "금메달 근육",
    "선물 백 개 저글링", "빙산 들어 올리기", "순록이 응원함", "문이 작아 보임", "북극 장사", "썰매보다 빨리 뛰기", "한 번에 지구 반 바퀴", "썰매가 비명", "엘프들이 박수", "무지개 근육",
    "달까지 선물 던지기", "오로라 줄넘기", "산을 옮기는 산타", "혜성 받아치기", "은하수 턱걸이", "별을 닦는 어깨", "북극이 들썩", "전설 직전", "굴뚝이 무서워함", "전설의 근육산타",
  ]),
  reindeer: Object.freeze([
    "아기 순록", "첫 발걸음", "깡충 연습", "꼬마 순록", "방울 소리 딸랑", "눈밭 달리기", "썰매 끈 매기", "한 바퀴 비행", "뿔이 세 갈래", "동메달 발굽",
    "바람 가르기", "굴뚝 넘기", "구름 위 산책", "당근은 힘이야", "튼튼 순록", "썰매가 가벼워", "눈보라 돌파", "별똥별 따라잡기", "밤하늘 단거리", "은메달 발굽",
    "산 넘고 바다 건너", "힘센 순록", "뿔에 고드름", "오로라 질주", "북극 한 바퀴", "썰매 두 대 끌기", "썰매가 붕 뜸", "지구 반 바퀴", "달빛 비행", "금메달 발굽",
    "혜성 꼬리 잡기", "구름 뚫기", "은하수 건너기", "산타가 꽉 잡음", "썰매에서 불꽃", "번개 발굽", "하룻밤 세계 일주 연습", "뿔이 나무만 해", "별들이 길 비켜 줌", "무지개 발굽",
    "달 한 바퀴", "오로라 다리", "별자리 뛰어넘기", "유성우 질주", "은하 썰매길", "빛보다 빠른 방울", "뿔 끝에 별빛", "전설 직전", "하늘이 길을 엶", "전설의 별빛 순록",
  ]),
});
export const MEDAL_NAMES = Object.freeze(["동메달", "은메달", "금메달", "무지개 메달", "전설 트로피"]);
// 방 기구가 생기는 힘 Lv(5절). 메달 레벨은 메달 카드가 걸린다. 47은 44의 순록 천장 장식을 대신한다.
export const ROOM_LEVELS = Object.freeze([2, 5, 7, 10, 12, 17, 20, 24, 27, 30, 34, 40, 44, 47, 50]);
export const ROOM_ITEMS = Object.freeze({
  santa: Object.freeze({ 2: "작은 아령 한 쌍", 5: "우유와 쿠키 접시", 7: "줄넘기", 10: "동메달 카드", 12: "눈사람 샌드백", 17: "굴뚝 철봉",
    20: "은메달 카드", 24: "큰 아령", 27: "썰매 모양 벤치", 30: "금메달 카드", 34: "빙산 역기", 40: "무지개 메달 카드", 44: "달 모양 원판", 47: "엘프 코치 인형", 50: "전설 트로피" }),
  reindeer: Object.freeze({ 2: "당근 바구니", 5: "방울 목걸이 걸이", 7: "썰매 끌기 타이어", 10: "동메달 카드", 12: "눈밭 러닝 트랙", 17: "구름 허들",
    20: "은메달 카드", 24: "별 모양 건초 더미", 27: "오로라 창문", 30: "금메달 카드", 34: "혜성 깃발", 40: "무지개 메달 카드", 44: "별자리 천장 장식(작은 것)", 47: "별자리 천장 장식(큰 것)", 50: "전설 발굽 트로피" }),
});

export const levelName = (kind, level) => { checkKind(kind); tierOf(level); return LEVEL_NAMES[kind][level - 1]; };
export const tierName = (kind, tier) => { checkKind(kind); return TIER_NAMES[kind][tier - 1]; };

// 그 힘 Lv까지 방에 놓인 기구 레벨. 순록의 47 천장 장식은 44를 대신한다.
export function roomItems(kind, level) {
  checkKind(kind);
  tierOf(level);
  const items = ROOM_LEVELS.filter(at => level >= at);
  return kind === "reindeer" && level >= 47 ? items.filter(at => at !== 44) : items;
}

// 궁금증 카드(4절): 다음 체형까지 남은 비율이 작은 쪽 하나. 둘 다 체형 8이면 null.
export function closerTier(santaExp, reindeerExp) {
  const left = kind => {
    const g = growth(kind, kind === "santa" ? santaExp : reindeerExp);
    if (g.nextTierLevel === null) return null;
    const from = LEVELS[kind][TIER_START[g.tier - 1] - 1];
    const to = LEVELS[kind][g.nextTierLevel - 1];
    // 체형 8은 Lv 45부터 실루엣 대신 `?`만 보인다.
    return { ...g, share: g.toNextTier / (to - from),
      hidden: g.nextTierLevel === LEVEL_MAX && g.level >= 45 };
  };
  const santa = left("santa");
  const reindeer = left("reindeer");
  if (!santa) return reindeer;
  if (!reindeer) return santa;
  return reindeer.share < santa.share ? reindeer : santa;
}
