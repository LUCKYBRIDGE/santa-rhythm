// 체육관에서 만졌을 때의 규칙 (planning/santa-gym.md 4절). 순수 함수만: 화면, 저장 없음. 시계와 난수는 인자로 받는다.
// touch()는 "무엇을 할지"만 돌려준다: 동작(moves), 말(says), 효과(fx), 진동(buzz), 숨은 장난(secret).

/** 체형마다 "이게 나"인 동작 */
export function signature(kind, tier) {
  return kind === "santa" ? [["strain", 2.1], ["curl", 3.4], ["box", 2.6], ["flex", 2.0, { side: 1 }], ["flex", 2.2], ["press", 2.9], ["stomp", 2.5], ["onehand", 3.2]][tier - 1]
    : [["hop", 1.7], ["hop", 1.7], ["stomp", 1.2, { n: 2 }], ["shake", 1.3], ["rear", 1.8], ["gallop", 2.4], ["fly", 3.0], ["fly", 3.8]][tier - 1];
}
const group = tier => tier <= 2 ? 0 : tier <= 4 ? 1 : tier <= 6 ? 2 : 3;

// 부위마다 하는 동작. 체형 묶음(1~2, 3~4, 5~6, 7~8)마다 다르다.
const MOVES = {
  santa: {
    hat: () => ["hat", 1.5],
    nose: t => t >= 7 ? ["laugh", 1.5] : ["sneeze", 1.6],
    beard: () => ["stroke", 1.9],
    belly: t => t <= 4 ? ["laugh", 1.7] : ["flex", 1.7, { side: 0 }],
    chest: t => signature("santa", t),
    armL: t => [["strain", 2.1], ["curl", 2.8], ["flex", 1.8, { side: -1 }], ["flex", 2.0, { side: -1 }]][group(t)],
    armR: t => [["strain", 2.1], ["curl", 2.8], ["flex", 1.8, { side: 1 }], ["flex", 2.0, { side: 1 }]][group(t)],
    boots: t => [["tap", 1.7], ["jog", 1.9], ["jog", 2.3], ["stomp", 2.5]][group(t)],
  },
  reindeer: {
    antler: () => ["shake", 1.3],
    ear: () => ["ear", 1.0],
    nose: () => ["snort", 1.3],
    head: () => ["nuzzle", 2.0],
    mane: t => [["ear", 1.0], ["shake", 1.3], ["rear", 1.7], ["rear", 1.9]][group(t)],
    back: t => signature("reindeer", t),
    rump: () => ["wag", 1.5],
    hooves: t => ["stomp", [.75, .75, 1.25, 1.75][group(t)], { n: [1, 1, 2, 3][group(t)] }],
  },
};
// 처음 누르면 나는 소리: 힘쓰는 동작은 체형 묶음마다, 나머지는 동작마다.
const POWER = { santa: ["으쌰…", "불끈!", "불끈!!", "불끈!!!"], reindeer: ["히잉…", "쿵!", "쿵쿵!!", "쿵쿵쿵!!!"] };
const SOUND = {
  santa: { hat: "어이쿠!", sneeze: "에… 에취!", stroke: "음~", laugh: "허허허!", tap: "톡톡톡", jog: "하나, 둘!" },
  reindeer: { shake: "딸랑딸랑!", ear: "쫑긋!", snort: "킁킁… 푸흥!", nuzzle: "부비부비", wag: "살랑살랑" },
};
// 같은 곳을 이어서 만지면(3·5·8번째) 하는 말. 숫자가 커질수록 더 친해진 말.
export const ZONE_LINES = Object.freeze({
  santa: {
    hat: ["모자는 제 자존심이에요!", "벗겨지면 머리가 시려요", "자꾸 당기면 모자가 길어져요!"],
    nose: ["코가 간질간질해요", "또 재채기 나올 것 같아요!", "이러다 순록까지 날아가겠어요"],
    beard: ["수염이 복슬복슬하죠?", "아침마다 백 번씩 빗어요", "수염 속에 눈송이가 살아요"],
    belly: ["간지러워요!", "쿠키가 들어 있는 곳이에요", "배에도 힘을 주고 있어요!"],
    chest: ["심장이 쿵쿵 뛰어요!", "숨을 크게 쉬어 볼게요", "여기에 마음이 들어 있어요"],
    armL: ["선물 자루를 드는 팔이에요", "왼팔도 쉬지 않아요", "만질수록 힘이 나요!"],
    armR: ["펀치는 이 팔로 해요!", "오늘도 상자를 톡톡 쳤어요", "팔씨름 한 판 할까요?"],
    boots: ["굴뚝 타기 좋은 신발이에요", "발끝까지 준비 운동!", "발자국이 크면 선물도 많대요"],
  },
  reindeer: {
    antler: ["뿔은 살살 만져 주세요", "뿔에 별을 걸어도 돼요?", "해마다 조금씩 자라요"],
    ear: ["귀가 간질간질!", "멀리서 노래가 들려요", "비밀 이야기 해 줄래요?"],
    nose: ["코가 촉촉하죠?", "당근 냄새가 나요!", "제 코는 갈색이라 더 멋있어요"],
    head: ["쓰담쓰담 좋아요!", "조금만 더요…", "이제 우리 친구예요!"],
    mane: ["목도리처럼 따뜻해요", "바람에 날리면 멋있어요", "빗질해 주는 거예요?"],
    back: ["타고 싶어요? 꽉 잡아요!", "등이 튼튼해졌죠?", "썰매 끌 준비 됐어요!"],
    rump: ["꼬리가 저절로 흔들려요", "부끄러워요!", "꼬리 춤 봤어요?"],
    hooves: ["발굽 소리 들려요?", "박자에 맞춰 쿵쿵!", "이 발로 하늘도 달려요"],
  },
});
// 한 캐릭터를 모두 합쳐 여러 번 만졌을 때.
export const COUNT_LINES = Object.freeze({
  santa: { 12: "저랑 노는 게 재미있어요?", 20: "스무 번이나! 저도 신나요!", 35: "이제 손가락 운동도 되겠어요", 50: "쉰 번! 손가락에도 근육이 생기겠어요!", 100: "백 번! 우리는 최고의 운동 친구예요!" },
  reindeer: { 12: "저 많이 좋아하는구나!", 20: "스무 번! 방울이 쉬지 않아요", 35: "꼬리가 멈추질 않아요!", 50: "쉰 번! 같이 하늘까지 가요!", 100: "백 번! 평생 친구 약속!" },
});
const ITEM_LINES = {
  santa: { 2: "저 아령으로 시작했어요", 5: "쿠키는 운동 끝나고요!", 7: "줄넘기 백 번 했어요!", 12: "눈사람은 맞아도 웃어요", 17: "굴뚝 철봉, 매달려 볼래요?", 24: "저건 두 손으로 들어야 해요", 27: "썰매에 누워서 쉬어요", 34: "빙산이 녹기 전에 들어요!", 44: "달을 조금 빌려 왔어요", 47: "코치님이 보고 있어요!", 50: "우리가 함께 받은 트로피예요" },
  reindeer: { 2: "당근! 하나 먹어도 돼요?", 5: "반짝반짝 닦아 뒀어요", 7: "저 타이어 정말 무거워요", 12: "눈밭 트랙은 푹신해요", 17: "구름 허들은 폴짝 넘어요", 24: "별 모양 건초가 제일 맛있어요", 34: "혜성이랑 달리기했어요", 44: "별자리를 따라 달려요", 47: "밤하늘을 그대로 옮겼어요", 50: "발굽 트로피, 멋있죠?" },
};
const MEDAL_LINE = { santa: "저 메달 딸 때 땀 많이 났어요", reindeer: "메달이 달그락 노래해요" };

/** 숨은 장난 목록. 문서와 검사가 함께 쓴다. */
export const SECRETS = Object.freeze(["wish", "dance", "cookie", "brown-nose", "lights-out", "coach", "snack", "snowman", "best-friend", "nobody"]);
const other = who => who === "santa" ? "reindeer" : "santa";
const LATE = 6000; // 이만큼 쉬면 "이어서"가 아니다

export function createTouch({ tiers, random = Math.random } = {}) {
  const heroes = Object.fromEntries(["santa", "reindeer"].map(who => [who, { taps: [], rest: 0, total: 0, zone: "", streak: 0, at: -Infinity }]));
  let turns = [], side = { key: "", n: 0, at: -Infinity }, dark = false;
  const again = (key, now) => { side = side.key === key && now - side.at < LATE ? { key, n: side.n + 1, at: now } : { key, n: 1, at: now }; return side.n; };
  const answer = extra => ({ moves: [], says: [], fx: [], buzz: 0, shake: 0, jolt: false, secret: null, dark, ...extra });

  function wake() {
    dark = false;
    return answer({ moves: ["santa", "reindeer"].map(who => ({ who, act: "look", seconds: 1.8 })), says: [{ who: "santa", text: "앗, 벌써 아침이에요?", ms: 1900 }], fx: [{ name: "stars", who: "lamp" }], buzz: 1 });
  }

  function hero(who, zone, now, hold) {
    const state = heroes[who], tier = tiers[who], level = group(tier);
    if (now < state.rest) return null;
    state.taps = state.taps.filter(at => now - at < 1000); state.taps.push(now);
    // 연타 놀이가 되지 않게: 1초에 3번 넘게 누르면 헉헉 하며 잠깐 쉰다.
    if (state.taps.length > 3) { state.rest = now + 1500; state.taps = []; turns = []; return answer({ moves: [{ who, act: "tired", seconds: 1.6 }], says: [{ who, text: "헉헉…", ms: 1400 }], fx: [{ name: "sweat", who }], tired: true }); }
    state.total++;
    state.streak = state.zone === zone && now - state.at < LATE ? state.streak + 1 : 1; state.zone = zone; state.at = now;
    turns = [...turns.filter(turn => now - turn.at < 5000), { who, at: now }].slice(-6);

    // 산타와 순록을 번갈아 여섯 번: 춤 시간
    if (turns.length === 6 && turns.every((turn, i) => !i || turn.who !== turns[i - 1].who)) {
      turns = [];
      return answer({ secret: "dance", moves: ["santa", "reindeer"].map(name => ({ who: name, act: "dance", seconds: 4.4 })), says: [{ who: "santa", text: "신난다! 춤 시간이에요!", ms: 2400 }, { who: "reindeer", text: "빙글빙글~!", ms: 2000, delay: 1900 }], fx: [{ name: "confetti", who: "both" }, { name: "confetti", who: "both", delay: 2200 }], buzz: 3 });
    }
    if (who === "santa" && zone === "hat" && state.streak === 7) return answer({ secret: "cookie", moves: [{ who, act: "shy", seconds: 2.6 }], says: [{ who, text: "앗! 모자 속 비밀 쿠키를 들켰어요!", ms: 3000 }, { who: "reindeer", text: "어쩐지 단 냄새가…", ms: 2000, delay: 1500 }], fx: [{ name: "cookie", who, zone: "hat" }, { name: "stars", who, zone: "hat" }], buzz: 2 });
    if (who === "reindeer" && zone === "nose" && state.streak === 7) return answer({ secret: "brown-nose", moves: [{ who, act: "snort", seconds: 1.3 }, { who, act: "cheer", seconds: 2.0, delay: 1300 }], says: [{ who, text: "빨간 코는 삼촌이에요! 저는 갈색 코!", ms: 3200 }], fx: [{ name: "puff", who, zone: "nose", delay: 620 }, { name: "hearts", who, zone: "nose", delay: 1300 }], buzz: 2 });
    if (state.total === 100) return answer({ secret: "best-friend", moves: ["santa", "reindeer"].map(name => ({ who: name, act: "cheer", seconds: 3 })), says: [{ who, text: COUNT_LINES[who][100], ms: 3600 }], fx: [{ name: "confetti", who: "both" }, { name: "hearts", who }, { name: "snow", seconds: 8 }], buzz: 3 });

    // 꾹 누르면 쓰다듬기
    if (hold) return answer({ moves: [{ who, act: who === "santa" ? "shy" : "nuzzle", seconds: 2.4 }], says: [{ who, text: who === "santa" ? "토닥토닥, 고마워요" : "쓰담쓰담, 기분 좋아요", ms: 2200 }], fx: [{ name: "hearts", who, zone: who === "santa" ? "chest" : "head" }], buzz: 1 });

    const [act, seconds, options] = MOVES[who][zone]?.(tier) ?? signature(who, tier), out = answer({ moves: [{ who, act, seconds, options }] });
    const strong = !SOUND[who][act], lines = ZONE_LINES[who][zone] ?? [], line = lines[{ 3: 0, 5: 1, 8: 2 }[state.streak]] ?? (state.streak > 8 && state.streak % 3 === 2 ? lines[(state.streak / 3 | 0) % lines.length] : null);
    const text = COUNT_LINES[who][state.total] ?? line;
    // 세 번에 한 번은 체형마다 다른 평소 말을 건다: 화면이 채운다
    if (text) out.says.push({ who, text, ms: 2700 }); else if (state.total % 4 === 0) out.says.push({ who, idle: true, ms: 2600 }); else out.says.push({ who, text: SOUND[who][act] ?? POWER[who][level], ms: 1000 });
    if (strong) {
      out.buzz = level; out.shake = [0, 0, .45, 1][level]; out.jolt = level === 3;
      if (level === 0) out.fx.push({ name: "sweat", who, delay: 500 });
      if (["stomp"].includes(act)) for (let i = 0; i < (options?.n ?? 3); i++) out.fx.push({ name: "dust", who, delay: 380 + i * (who === "santa" ? 620 : 520), k: .5 + level * .25, thud: level });
      else if (act === "hop") out.fx.push({ name: "dust", who, delay: 620, k: .5 });
      else if (act === "press" || act === "onehand" || act === "fly") out.fx.push({ name: "ring", who, delay: 900, k: 1.2 }, { name: "stars", who, delay: 900 });
      else if (level >= 2) out.fx.push({ name: "stars", who, delay: 260 });
    } else {
      if (act === "sneeze") out.fx.push({ name: "puff", who, zone: "beard", delay: 860 });
      if (act === "snort") out.fx.push({ name: "puff", who, zone: "nose", delay: 620 });
      if (act === "nuzzle") out.fx.push({ name: "hearts", who, zone: "head" });
      if (act === "jog") out.fx.push({ name: "dust", who, delay: 300, k: .4 });
      out.buzz = act === "sneeze" || act === "snort" ? 1 : 0;
    }
    // 재채기는 옆 친구를 놀라게 하고, 둘 다 체형 5 이상이면 가끔 함께 힘을 준다.
    const friend = other(who);
    if (act === "sneeze") out.moves.push({ who: friend, act: friend === "santa" ? "look" : "ear", seconds: 1.1, delay: 850 });
    else if (strong && tiers.santa >= 5 && tiers.reindeer >= 5 && random() < .3) { const [a, b, c] = signature(friend, tiers[friend]); out.moves.push({ who: friend, act: a, seconds: b, options: c, delay: 260 }); out.says.push({ who: friend, text: POWER[friend][group(tiers[friend])], ms: 900, delay: 260 }); }
    return out;
  }

  function touch({ who, zone, owner, hold = false }, now) {
    if (dark && who !== "room") return wake();
    if (who === "santa" || who === "reindeer") return hero(who, zone, now, hold);
    if (hold) return null;
    if (who === "moon") {
      if (again("moon", now) < 3) return answer({ moves: [{ who: "reindeer", act: "look", seconds: 1.5 }], says: side.n === 1 ? [{ who: "reindeer", text: "달이 우리를 봐요", ms: 1700 }] : [{ who: "santa", text: "어? 달이 반짝했어요", ms: 1700 }], fx: [{ name: "stars", who: "moon" }] });
      side.n = 0;
      return answer({ secret: "wish", moves: ["santa", "reindeer"].map(name => ({ who: name, act: "look", seconds: 2.6 })), says: [{ who: "santa", text: "별똥별이다! 소원 빌어요!", ms: 2600 }, { who: "reindeer", text: "비밀이지만 저도 빌었어요", ms: 2200, delay: 2400 }], fx: [{ name: "comet" }], buzz: 2 });
    }
    if (who === "lamp") {
      if (again("lamp", now) < 2) return answer({ says: [{ who: "santa", text: "불을 끌까요?", ms: 1500 }], fx: [{ name: "stars", who: "lamp" }] });
      side.n = 0; dark = true;
      return answer({ secret: "lights-out", dark: true, moves: ["santa", "reindeer"].map(name => ({ who: name, act: "sleep", seconds: 90 })), says: [{ who: "santa", text: "쿨… 쿨…", ms: 3200, delay: 700 }, { who: "reindeer", text: "새근새근…", ms: 3200, delay: 1500 }] });
    }
    if (who === "item") {
      const n = again(`${owner}-${zone}`, now), base = { poke: true, buzz: 1 };
      if (owner === "santa" && zone === 47 && n === 3) return answer({ ...base, secret: "coach", moves: ["santa", "reindeer"].map(name => ({ who: name, act: name === "santa" ? "jog" : "gallop", seconds: 3.2 })), says: [{ who: "santa", text: "네, 코치님! 하나, 둘!", ms: 2200 }, { who: "reindeer", text: "저도요! 셋, 넷!", ms: 2000, delay: 1300 }], fx: [{ name: "dust", who: "both", delay: 300, k: .7 }], buzz: 2 });
      if (owner === "reindeer" && zone === 2 && n === 5) return answer({ ...base, secret: "snack", moves: [{ who: "reindeer", act: "cheer", seconds: 2.2 }], says: [{ who: "reindeer", text: "아삭아삭! 당근 최고!", ms: 2400 }, { who: "santa", text: "저는 쿠키가 더 좋은데…", ms: 2000, delay: 1700 }], fx: [{ name: "hearts", who: "reindeer", zone: "head" }, { name: "carrot", who: "reindeer", zone: "nose" }] });
      if (owner === "santa" && zone === 12 && n === 7) return answer({ ...base, secret: "snowman", moves: [{ who: "santa", act: "box", seconds: 2.6 }], says: [{ who: "santa", text: "눈사람이 간지럽대요!", ms: 2300 }], fx: [{ name: "snow", seconds: 7 }], buzz: 2 });
      const text = ITEM_LINES[owner]?.[zone] ?? MEDAL_LINE[owner];
      return answer({ ...base, says: n % 3 === 1 ? [{ who: owner, text, ms: 2200 }] : [], fx: [{ name: "stars", who: "item" }] });
    }
    const n = again("room", now);
    if (dark) return null;
    if (n === 5) { side.n = 0; return answer({ secret: "nobody", moves: ["santa", "reindeer"].map(name => ({ who: name, act: "look", seconds: 2.2 })), says: [{ who: "reindeer", text: "거기 누구 있어요?", ms: 1800 }, { who: "santa", text: "엘프가 숨어 있나 봐요!", ms: 2000, delay: 1500 }] }); }
    return answer({ fx: [{ name: "stars", who: "point" }] });
  }
  return { touch, get dark() { return dark; }, count: who => heroes[who].total };
}
