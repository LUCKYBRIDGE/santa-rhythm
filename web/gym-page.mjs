// 산타 체육관 화면 (planning/santa-gym.md 1·4·5절). 웹 셸의 `?gym`에서 엔진 없이 뜬다.
// 지갑은 읽기만 한다. 경험치 → 힘 Lv → 체형 → 배수는 전부 santa-gym-core.mjs가 계산한다.
import {
  closerTier, growth, levelName, LEVEL_MAX, MEDAL_LEVELS, MEDAL_NAMES, roomItems, TIER_START, tierName, tierOf, VIGOR_CAP,
} from "./santa-gym-core.mjs";
import {
  duoPoses, greeting, idleLine, news, nextTraining, records, runsOf, sendoffDue, SONG_NAMES, stamps, teaser, training,
} from "./santa-gym-fun.mjs";

const ART = "web/gym/";
const SEEN_KEY = "santa-gym-seen";
const WHO = { santa: "산타", reindeer: "순록" };
const GAIN = { santa: "모으기", reindeer: "배달" };
const WHY = {
  santa: "펀치로 모은 선물이 모두 경험치가 돼요. 날마다 처음 쌓는 경험치 300까지는 두 배! 배달해도 줄지 않아요. 체형이 바뀌면 펀치에서 선물을 더 많이 모아요.",
  reindeer: "곡으로 배달한 선물이 모두 경험치가 돼요. 날마다 처음 쌓는 경험치 700까지는 두 배! 어려운 곡을 잘 칠수록 빨리 자라요. 체형이 바뀌면 연주로 선물을 더 많이 배달해요.",
};
// 눌렀을 때(4절): 체형 묶음마다 말과 진동 횟수.
const PRESS = {
  santa: [["으쌰…", 0], ["불끈!", 1], ["불끈!!", 2], ["불끈!!!", 3]],
  reindeer: [["히잉…", 0], ["쿵!", 1], ["쿵쿵!!", 2], ["쿵쿵쿵!!!", 3]],
};
// 방 기구 자리: 무대 안의 % 위치(왼쪽 = 산타 자리, 오른쪽 = 순록 자리를 거울처럼). w는 무대 너비 %.
const SLOTS = {
  2: { x: 3, y: 2, w: 17, z: 3 },
  5: { x: 5, y: 37, w: 13 },
  7: { x: 19, y: 35, w: 12 },
  10: { x: 1, y: 63, w: 9, wall: true },
  12: { x: 1, y: 40, w: 17 },
  17: { x: 15, y: 41, w: 19 },
  20: { x: 9, y: 66, w: 9, wall: true },
  24: { x: 15, y: 0, w: 17, z: 3 },
  27: { x: 0, y: 17, w: 20, z: 2 },
  30: { x: 1, y: 74, w: 9, wall: true },
  34: { x: 27, y: 39, w: 15 },
  40: { x: 9, y: 77, w: 9, wall: true },
  44: { x: 4, y: 52, w: 11 },
  47: { x: 30, y: 1, w: 12, z: 3 },
  50: { x: 36, y: 44, w: 10 },
};
// 순록 천장 장식(44·47)은 거울 자리가 아니라 천장에 매단다.
const CEILING = { 44: { x: 58, y: 80, w: 14 }, 47: { x: 54, y: 76, w: 22 } };

// 그림 안에서 머리(뿔) 꼭대기의 높이 %: 말풍선이 바로 그 위에 뜬다.
const HEAD_TOP = { santa: [22, 20, 18, 16, 14.5, 12.5, 10.5, 9], reindeer: [50, 45, 40, 32, 26, 18, 12, 5] };

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const format = value => new Intl.NumberFormat("ko-KR").format(value);
// 받침이 있으면 첫 조사, 없으면 둘째 조사: 순록이/산타가, 메달을/트로피를.
const josa = (word, [withFinal, without]) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code % 28 ? withFinal : without);
};
const pose = (kind, tier, which = "a") => `${ART}${kind}-t${tier}-${which}.webp`;
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of children) if (child !== null && child !== undefined) node.append(child);
  return node;
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const vibrate = count => {
  // 화면을 한 번도 누르지 않았으면 브라우저가 진동을 막는다.
  if (!count || !navigator.vibrate || navigator.userActivation?.hasBeenActive === false) return;
  navigator.vibrate(Array.from({ length: count * 2 - 1 }, (_, i) => (i % 2 ? 46 : 34)));
};

export function readSeen(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage.getItem(SEEN_KEY));
    if (value && Number.isSafeInteger(value.santa) && Number.isSafeInteger(value.reindeer)) {
      return {
        santa: value.santa, reindeer: value.reindeer,
        visit: Number.isFinite(value.visit) ? value.visit : null,
        training: Array.isArray(value.training) ? value.training.filter(id => typeof id === "string") : null,
        duo: Array.isArray(value.duo) ? value.duo.filter(id => typeof id === "string") : [],
        sendoff: Number.isSafeInteger(value.sendoff) ? value.sendoff : null,
      };
    }
  } catch { /* a broken record only replays the reveal */ }
  return null;
}

// 마지막으로 본 Lv에서 지금 Lv까지의 연출 목록. 여러 Lv이 한꺼번에 오르면 마지막 하나만, 산타 → 순록 순서(4절).
export function levelUpShows(seen, states) {
  const shows = [];
  for (const kind of ["santa", "reindeer"]) {
    const from = Math.min(LEVEL_MAX, Math.max(1, seen?.[kind] ?? 1));
    const to = states[kind].level;
    if (to <= from) continue;
    shows.push({
      kind, from, to,
      tierFrom: tierOf(from), tierTo: tierOf(to),
      tierChanged: tierOf(to) > tierOf(from),
      medal: MEDAL_LEVELS.filter(medal => from < medal && to >= medal).at(-1) ?? null,
      percent: states[kind].percent,
    });
  }
  return shows;
}

export function multiplierText(percent) {
  return "×" + String(percent / 100).replace(/^(\d+)$/, "$1.0");
}

// 영수증과 두 경험치에서 체육관이 보여 줄 것을 모두 계산한다. 첫 화면 타일의 새 소식 수도 여기서 나온다.
export function gymView({ summary, history = [], seen = null }) {
  const states = { santa: growth("santa", summary.santaExp), reindeer: growth("reindeer", summary.reindeerExp) };
  const cards = training(history, summary);
  const poses = duoPoses(states.santa.tier, states.reindeer.tier);
  const board = records(history, { since: seen?.visit ?? null });
  return { states, cards, poses, board, fresh: news(seen, { states, cards, poses, board }) };
}

export function mountGym(root, { summary, history = [], now = Date.now(), preview = false, seen = undefined, storage = globalThis.localStorage } = {}) {
  const before = seen === undefined ? readSeen(storage) : seen;
  const { cards: trainingCards, poses, board } = gymView({ summary, history, seen: before });
  const runs = runsOf(history);
  const states = { santa: growth("santa", summary.santaExp), reindeer: growth("reindeer", summary.reindeerExp) };
  const bothLegend = states.santa.level === LEVEL_MAX && states.reindeer.level === LEVEL_MAX;
  root.replaceChildren();
  root.classList.add("gym");

  const head = el("header", { className: "gym-head" },
    el("a", { href: "./", className: "gym-back", ariaLabel: "첫 화면으로" }),
    el("h1", { textContent: "산타 체육관" }),
    preview ? el("span", { className: "gym-preview", textContent: "미리보기" }) : el("span"));

  const stage = el("div", { className: "gym-stage" + (bothLegend ? " gold" : "") });
  stage.append(el("img", { className: "gym-room", src: ART + (bothLegend ? "room-gold.webp" : "room.webp"), alt: "", decoding: "async" }));
  const items = el("div", { className: "gym-items", ariaHidden: "true" });
  for (const kind of ["santa", "reindeer"]) {
    for (const at of roomItems(kind, states[kind].level)) {
      const slot = kind === "reindeer" && CEILING[at] ? { ...CEILING[at], ceiling: true } : SLOTS[at];
      const x = kind === "santa" || slot.ceiling ? slot.x : 100 - slot.x - slot.w;
      const img = el("img", { src: `${ART}item-${at}-${kind}.webp`, alt: "", loading: "lazy", decoding: "async",
        className: "gym-item" + (slot.wall ? " wall" : "") + (slot.ceiling ? " ceiling" : "") });
      img.style.cssText = `left:${x}%;${slot.ceiling ? "top:0" : "bottom:" + slot.y + "%"};width:${slot.w}%;z-index:${slot.z ?? 1}`;
      items.append(img);
    }
  }
  stage.append(items);
  // 훈련 수첩의 큰 도전은 벽에 작은 액자로도 걸린다.
  const frames = trainingCards.filter(item => item.frame && item.done);
  if (frames.length) {
    stage.append(el("span", { className: "gym-frames", ariaHidden: "true" },
      ...frames.map(item => el("i", { className: "frame " + item.who }, icon(item.icon)))));
  }
  if (bothLegend) for (let i = 0; i < 12; i++) {
    stage.append(el("i", { className: "room-spark", ariaHidden: "true", style: `left:${6 + (i * 37) % 90}%;top:${6 + (i * 23) % 52}%;animation-delay:${(i * 0.37) % 2.2}s` }));
  }

  const heroes = {};
  for (const kind of ["santa", "reindeer"]) {
    const { tier } = states[kind];
    const hero = el("button", { type: "button", className: `gym-hero ${kind}`, ariaLabel: `${WHO[kind]} 누르기` });
    hero.dataset.tier = tier;
    hero.style.setProperty("--head", HEAD_TOP[kind][tier - 1] + "%");
    const body = el("span", { className: "body" },
      el("img", { className: "pose-a", src: pose(kind, tier, "a"), alt: `${tierName(kind, tier)} 그림`, decoding: "async" }),
      el("img", { className: "pose-b", src: pose(kind, tier, "b"), alt: "", decoding: "async" }));
    const bubble = el("span", { className: "bubble", ariaHidden: "true" });
    hero.append(body, bubble);
    if (tier === 8) for (let i = 0; i < 6; i++) {
      body.append(el("i", { className: "spark", style: `left:${18 + i * 12}%;top:${14 + (i % 3) * 18}%;animation-delay:${i * 0.3}s` }));
    }
    stage.append(hero);
    heroes[kind] = { hero, bubble, taps: [], restUntil: 0, presses: 0, lastLine: "" };
  }
  const openPoses = poses.filter(item => item.open);
  if (openPoses.length) {
    const together = el("button", { type: "button", className: "gym-together", ariaLabel: "함께 포즈 고르기" }, icon("heart"), el("span", { textContent: "함께" }));
    together.addEventListener("click", () => openPoses.length === 1 ? playDuo(openPoses[0]) : openSheet("함께 포즈", posePicker()));
    stage.append(together);
  }

  const cards = el("section", { className: "gym-cards", ariaLabel: "산타와 순록의 힘" });
  for (const kind of ["santa", "reindeer"]) cards.append(card(kind, states[kind], summary.vigorLeft?.[kind] ?? 0));

  const heart = el("p", { className: "gym-heart" },
    el("span", { className: "heart", ariaHidden: "true" }),
    el("span", { textContent: "마음 " }),
    el("b", { textContent: `${format(summary.completedChild ?? 0)} / ${format(summary.areaCount ?? 237)}` }),
    el("span", { textContent: " 나라에 선물을 다 채웠어요" }));

  const next = nextCard(summary);
  const goal = nextTraining(trainingCards, states);
  const doneCount = trainingCards.filter(item => item.done).length;
  const seenStickers = new Set(before?.training ?? []);
  const freshStickers = before ? trainingCards.filter(item => item.done && !seenStickers.has(item.id)).length : 0;
  const stampCount = states.santa.level + states.reindeer.level;
  const freshStamps = before ? Math.max(0, states.santa.level - before.santa) + Math.max(0, states.reindeer.level - before.reindeer) : 0;
  const freshRecord = Boolean(board.bestPunch?.fresh || board.bestSong?.fresh);
  const books = el("nav", { className: "gym-books", ariaLabel: "기록과 수첩" },
    bookButton("board", "기록판", board.punches + board.songs ? `${format(board.punches + board.songs)}판` : "아직 비었어요", freshRecord ? "새 기록" : "", () => openSheet("기록판", boardPage(board))),
    bookButton("star", "도장 수첩", `${stampCount} / 100`, freshStamps ? `+${freshStamps}` : "", () => openSheet("도장 수첩", stampPage(history, summary, states))),
    bookButton("note", "훈련 수첩", `${doneCount} / ${trainingCards.length}`, freshStickers ? `+${freshStickers}` : "", () => openSheet("훈련 수첩", trainingPage(trainingCards, seenStickers, Boolean(before)))));
  const goalCard = goal ? el("button", { type: "button", className: "gym-goal" }, el("i", { className: "sticker " + goal.who }, icon(goal.icon)),
    el("span", {}, el("small", { textContent: "다음 훈련" }), el("b", { textContent: goal.title }), el("small", { textContent: goal.hint }))) : null;
  goalCard?.addEventListener("click", () => books.lastElementChild.click());
  const go = el("nav", { className: "gym-go", ariaLabel: "키우러 가기" },
    el("a", { className: "punch", href: "?guide=punch", textContent: "펀치로 산타 키우기" }),
    el("a", { className: "delivery", href: "?go=delivery", textContent: "연주로 순록 키우기" }));
  const live = el("p", { className: "gym-live", role: "status", ariaLive: "polite" });

  root.append(head, stage, cards, go, next, ...(goalCard ? [goalCard] : []), books, heart, live);

  // Idle: 체형 5부터 6~9초마다 혼자 B 자세(4절). 효과 줄이기에서도 자세 바꾸기는 남긴다.
  const timers = [];
  for (const kind of ["santa", "reindeer"]) {
    if (states[kind].tier < 5) continue;
    const loop = () => timers.push(setTimeout(() => { flashPose(heroes[kind].hero, 800); loop(); }, 6000 + Math.random() * 3000));
    loop();
  }

  for (const kind of ["santa", "reindeer"]) heroes[kind].hero.addEventListener("click", () => press(kind));

  function press(kind) {
    const state = heroes[kind];
    const now = performance.now();
    if (now < state.restUntil) return;
    state.taps = state.taps.filter(at => now - at < 1000);
    state.taps.push(now);
    // 연타 놀이가 되지 않게: 1초에 3번 넘게 누르면 헉헉 하며 잠깐 쉰다.
    if (state.taps.length > 3) {
      state.restUntil = now + 1500;
      state.taps = [];
      say(kind, "헉헉…", 1400);
      state.hero.classList.add("tired");
      setTimeout(() => state.hero.classList.remove("tired"), 1400);
      return;
    }
    const { tier } = states[kind];
    const group = tier <= 2 ? 0 : tier <= 4 ? 1 : tier <= 6 ? 2 : 3;
    const [text, buzz] = PRESS[kind][group];
    // 세 번에 한 번은 힘 소리 대신 말을 건다. 바로 전에 한 말은 다시 고르지 않는다.
    state.presses++;
    if (state.presses % 3 === 0) talk(kind);
    else say(kind, text, 900);
    vibrate(buzz);
    if (group === 0) {
      state.hero.classList.remove("wobble");
      void state.hero.offsetWidth;
      state.hero.classList.add("wobble");
    } else {
      flashPose(state.hero, 800);
    }
    if (!reduced() && group >= 2) shake(stage, group === 3 ? "big" : "small");
    if (!reduced() && group === 3) {
      items.classList.remove("jolt");
      void items.offsetWidth;
      items.classList.add("jolt");
    }
    // 둘 다 체형 5 이상이면 가끔 함께 포즈를 잡는다.
    const other = kind === "santa" ? "reindeer" : "santa";
    if (states.santa.tier >= 5 && states.reindeer.tier >= 5 && Math.random() < 0.3) {
      setTimeout(() => { flashPose(heroes[other].hero, 800); say(other, PRESS[other][Math.min(3, group)][0], 900); }, 160);
    }
  }

  function talk(kind) {
    let { text } = idleLine(kind, states);
    for (let i = 0; i < 5 && text === heroes[kind].lastLine; i++) ({ text } = idleLine(kind, states));
    heroes[kind].lastLine = text;
    say(kind, text, 2600);
  }

  // 합동 포즈(5-5절): 두 그림을 각각 움직여 만든다. 효과 줄이기에서는 자세와 말만 바뀐다.
  function playDuo(item) {
    const index = item.tier / 2;
    stage.classList.remove("duo-1", "duo-2", "duo-3", "duo-4");
    void stage.offsetWidth;
    stage.classList.add("duo-" + index);
    clearTimeout(stage.duoTimer);
    stage.duoTimer = setTimeout(() => stage.classList.remove("duo-" + index), 1600);
    ["santa", "reindeer"].forEach((kind, i) => {
      flashPose(heroes[kind].hero, 1400);
      say(kind, item.say[i], 1400);
    });
    vibrate(index);
    if (!reduced() && index >= 3) shake(stage, index === 4 ? "big" : "small");
    live.textContent = `함께 포즈: ${item.name}`;
  }

  function posePicker() {
    return el("div", { className: "pose-list" }, ...poses.map(item => {
      const button = el("button", { type: "button", disabled: !item.open }, el("b", { textContent: item.open ? item.name : "???" }),
        el("small", { textContent: item.open ? "눌러서 보기" : `둘 다 체형 ${item.tier}이 되면 열려요` }));
      button.addEventListener("click", () => { root.querySelector(".gym-sheet .close").click(); playDuo(item); });
      return button;
    }));
  }

  function openSheet(title, content) {
    const opener = document.activeElement;
    const close = el("button", { type: "button", className: "close", ariaLabel: "닫기" });
    const sheet = el("div", { className: "gym-sheet", role: "dialog", ariaModal: "true", ariaLabel: title },
      el("div", { className: "page" }, el("header", {}, el("h2", { textContent: title }), close), content));
    const done = () => { sheet.remove(); opener?.focus?.({ preventScroll: true }); };
    close.addEventListener("click", done);
    sheet.addEventListener("click", event => { if (event.target === sheet) done(); });
    sheet.addEventListener("keydown", event => { if (event.key === "Escape") done(); });
    root.append(sheet);
    close.focus({ preventScroll: true });
  }

  function say(kind, text, ms) {
    const { bubble } = heroes[kind];
    bubble.textContent = text;
    bubble.classList.remove("show");
    void bubble.offsetWidth;
    bubble.classList.add("show");
    clearTimeout(bubble.timer);
    bubble.timer = setTimeout(() => bubble.classList.remove("show"), ms);
  }

  // 레벨업 연출: 본 적 있는 Lv보다 높으면 한 번 보여 주고 기록한다. 미리보기는 기록하지 않는다.
  const shows = levelUpShows(before, states);
  const remember = () => {
    if (preview) return;
    try { storage.setItem(SEEN_KEY, JSON.stringify({
      santa: states.santa.level, reindeer: states.reindeer.level, visit: now,
      training: trainingCards.filter(item => item.done).map(item => item.id),
      duo: openPoses.map(item => item.id),
      sendoff: due ? new Date(now).getFullYear() : before?.sendoff ?? null,
    })); } catch { /* private mode */ }
  };
  const due = sendoffDue(now, before?.sendoff ?? null);
  const newPose = openPoses.filter(item => !(before?.duo ?? []).includes(item.id)).at(-1);
  // 순서: 레벨업 연출 → 출동식 → 새로 열린 합동 포즈 → 먼저 건네는 말.
  const done = (async () => {
    if (shows.length) await playShows(root, shows, live);
    if (due) await playSendoff(root, { states, summary, trainingCards, now });
    remember();
    if (newPose && before) {
      playDuo(newPose);
      await wait(1700);
    }
    const hello = greeting({ states, shows, last: runs.at(-1) ?? null, lastVisit: before?.visit ?? null, now });
    heroes[hello.kind].lastLine = hello.text;
    say(hello.kind, hello.text, 4200);
    live.textContent = `${WHO[hello.kind]}: ${hello.text}`;
  })();

  return {
    states, shows, done,
    destroy() { timers.forEach(clearTimeout); },
  };
}

// 작은 그림 문자(외부 그림 없이): 수첩, 기록판, 액자가 함께 쓴다.
const ICONS = {
  glove: "M7 20v-4c-3-1-4-4-4-7 0-4 3-6 8-6 6 0 10 3 10 8 0 3-2 5-4 5v4z",
  gift: "M3 9h18v4H3zM4 14h7v7H4zM13 14h7v7h-7zM12 8C8 8 6 6 7 4s4-1 5 2c1-3 4-4 5-2s-1 4-5 4z",
  crown: "M3 7l5 4 4-7 4 7 5-4-2 12H5z",
  star: "M12 2l3 7 7 .6-5.4 4.7L18.3 22 12 18l-6.3 4 1.7-7.7L2 9.6 9 9z",
  note: "M9 3l11-2v14a3.5 3.5 0 1 1-2-3V6l-7 1.3V18a3.5 3.5 0 1 1-2-3z",
  sleigh: "M3 6h4l2 5h7l1-4h4l-2 9H7zM3 19h16c2 0 2-2 2-2l1 1c0 2-1 3-3 3H3z",
  heart: "M12 21 3.2 12A5.4 5.4 0 0 1 12 5.8 5.4 5.4 0 0 1 20.8 12z",
  board: "M3 3h18v14H3zM5 5v10h14V5zM7 7h7v2H7zM7 11h10v2H7zM6 18h2l-1 4H5zM16 18h2l1 4h-2z",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}
const shortDay = at => { const date = new Date(at); return `${date.getMonth() + 1}월 ${date.getDate()}일`; };

function bookButton(name, title, count, badge, open) {
  const button = el("button", { type: "button" }, icon(name), el("b", { textContent: title }), el("small", { textContent: count }));
  if (badge) button.append(el("em", { textContent: badge }));
  button.addEventListener("click", () => { button.querySelector("em")?.remove(); open(); });
  return button;
}

function boardPage(board) {
  const row = (label, value, note = "", fresh = false) => el("div", { className: fresh ? "fresh" : "" }, el("dt", { textContent: label }),
    el("dd", {}, el("b", { textContent: value }), ...(note ? [el("small", { textContent: note })] : []), ...(fresh ? [el("em", { textContent: "새 기록" })] : [])));
  return el("dl", { className: "chalk" },
    row("펀치 한 판 최고", board.bestPunch ? `선물 ${format(board.bestPunch.gifts)}개` : "아직 없어요", board.bestPunch ? shortDay(board.bestPunch.at) : "", board.bestPunch?.fresh),
    row("한 곡 최고 배달", board.bestSong ? `선물 ${format(board.bestSong.gifts)}개` : "아직 없어요",
      board.bestSong ? `${SONG_NAMES[board.bestSong.songId] ?? ""} · ${shortDay(board.bestSong.at)}` : "", board.bestSong?.fresh),
    row("최고예요 받은 곡", `${board.perfectSongs} / ${board.songTotal}곡`),
    row("함께 논 날", `${format(board.days)}일`),
    row("펀치", `${format(board.punches)}판`),
    row("배달", `${format(board.songs)}곡`));
}

function stampPage(history, summary, states) {
  const box = el("div", { className: "stamp-book" });
  const tabs = el("div", { className: "tabs" });
  const list = el("ol", {});
  const show = kind => {
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.dataset.kind === kind));
    list.className = kind;
    list.replaceChildren(...stamps(kind, history, summary[kind + "Exp"]).map(({ level, got, at, next }) => {
      const name = levelName(kind, level);
      return el("li", { className: [got ? "got" : "", next ? "next" : "", MEDAL_LEVELS.includes(level) ? "medal" : TIER_START.includes(level) ? "tier" : ""].join(" ").trim() },
        el("span", { textContent: level }), el("b", { textContent: got ? name : next ? teaser(name) : "???" }),
        el("small", { textContent: got ? (at ? shortDay(at) : "받았어요") : next ? "다음 도장" : "" }));
    }));
    list.scrollTop = 0;
    list.children[Math.max(0, states[kind].level - 4)]?.scrollIntoView({ block: "start" });
  };
  for (const kind of ["santa", "reindeer"]) {
    const tab = el("button", { type: "button", textContent: `${WHO[kind]} ${states[kind].level} / ${LEVEL_MAX}` });
    tab.dataset.kind = kind;
    tab.addEventListener("click", () => show(kind));
    tabs.append(tab);
  }
  box.append(tabs, list);
  queueMicrotask(() => show("santa"));
  return box;
}

function trainingPage(cards, seenStickers, visited) {
  const groups = { santa: "산타 · 펀치", reindeer: "순록 · 배달", both: "둘이 함께" };
  return el("div", { className: "training" }, ...Object.entries(groups).map(([who, title]) => {
    const mine = cards.filter(item => item.who === who);
    return el("section", {}, el("h3", { textContent: `${title} ${mine.filter(item => item.done).length} / ${mine.length}` }),
      el("ul", {}, ...mine.map(item => el("li", { className: item.done ? "done" + (visited && !seenStickers.has(item.id) ? " fresh" : "") : "" },
        el("i", { className: "sticker " + who }, icon(item.icon)),
        el("span", {}, el("b", { textContent: item.title }), el("small", { textContent: item.done && item.at ? `${shortDay(item.at)}에 붙였어요` : item.done ? "붙였어요" : item.hint }))))));
  }));
}

// 크리스마스 출동식(6절): 12월 24·25일, 한 해에 한 번. 화면을 캡처하기 좋은 세로 카드 한 장.
function playSendoff(root, { states, summary, trainingCards, now }) {
  return new Promise(resolve => {
    const legend = states.santa.tier === 8 && states.reindeer.tier === 8;
    const medals = kind => MEDAL_LEVELS.filter(at => states[kind].level >= at).length;
    const ok = el("button", { type: "button", className: "ok", textContent: "출동!" });
    const who = kind => el("p", {}, el("b", { textContent: `${WHO[kind]} Lv ${states[kind].level}` }), el("small", { textContent: tierName(kind, states[kind].tier) }));
    const dialog = el("div", { className: "gym-sendoff" + (legend ? " legend" : ""), role: "dialog", ariaModal: "true", ariaLabel: "크리스마스 출동식" },
      snowfall(),
      el("div", { className: "panel" },
        el("small", { textContent: `${new Date(now).getFullYear()} 크리스마스 출동식` }),
        el("h2", { textContent: "올해의 산타와 순록" }),
        el("div", { className: "pair" }, ...["santa", "reindeer"].map(kind => el("img", { src: pose(kind, states[kind].tier, "b"), alt: tierName(kind, states[kind].tier) }))),
        el("div", { className: "names" }, who("santa"), who("reindeer")),
        el("dl", {},
          ...[["메달", `${medals("santa") + medals("reindeer")} / 10`], ["훈련 수첩", `${trainingCards.filter(item => item.done).length} / 24`],
            ["마음", `${format(summary.completedChild ?? 0)} / ${format(summary.areaCount ?? 237)}`]]
            .map(([label, value]) => el("div", {}, el("dt", { textContent: label }), el("dd", { textContent: value })))),
        el("p", { className: "word", textContent: legend ? "전설의 한 팀, 세계로 출동해요!" : "메리 크리스마스! 내년엔 더 튼튼하게!" }),
        ok));
    const close = () => { dialog.remove(); resolve(); };
    ok.addEventListener("click", close);
    dialog.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
    root.append(dialog);
    vibrate(3);
    ok.focus({ preventScroll: true });
  });
}

function snowfall() {
  const box = el("span", { className: "snowfall", ariaHidden: "true" });
  for (let i = 0; i < 36; i++) box.append(el("i", { style: `left:${(i * 29) % 100}%;top:${(i * 17) % 100}%;--d:${-(i * 0.43).toFixed(2)}s;--s:${3 + (i % 4)}px` }));
  return box;
}

function card(kind, state, vigor) {
  const { level, tier, percent, exp, nextLevelExp, progress } = state;
  const node = el("button", { type: "button", className: `gym-card ${kind}`, ariaExpanded: "false" });
  node.dataset.tier = tier;
  const face = el("span", { className: "face", ariaHidden: "true" }, el("img", { src: `${ART}${kind}-t${tier}-face.webp`, alt: "", decoding: "async" }));
  const bar = el("span", { className: "bar", role: "progressbar", ariaLabel: `${WHO[kind]} 다음 Lv까지`,
    ariaValueMin: "0", ariaValueMax: "100", ariaValueNow: String(Math.round(progress * 100)) }, el("i"));
  bar.firstChild.style.width = Math.max(3, progress * 100) + "%";
  const expLine = nextLevelExp === null
    ? `경험치 ${format(exp)} · 최고 Lv`
    : `경험치 ${format(exp)} / ${format(nextLevelExp)}`;
  node.append(
    el("span", { className: "top" }, face,
      el("span", { className: "who" }, el("small", { textContent: tierName(kind, tier) }), el("b", { textContent: `${WHO[kind]} Lv ${level}` })),
      el("em", { className: "gain", textContent: `${GAIN[kind]} ${multiplierText(percent)}` })),
    el("span", { className: "name", textContent: levelName(kind, level) }),
    bar,
    el("small", { className: "exp", textContent: expLine }),
    ...(vigor > 0 && nextLevelExp !== null ? [el("small", { className: "vigor", textContent: `오늘의 기운 ×2 · ${format(vigor)} 남음`,
      title: `하루 ${VIGOR_CAP[kind]}까지` })] : []),
    el("small", { className: "why", textContent: WHY[kind], hidden: true }));
  node.addEventListener("click", () => {
    const why = node.querySelector(".why");
    why.hidden = !why.hidden;
    node.ariaExpanded = String(!why.hidden);
  });
  return node;
}

function nextCard(summary) {
  const near = closerTier(summary.santaExp, summary.reindeerExp);
  const box = el("section", { className: "gym-next", ariaLabel: "다음 체형" });
  if (!near) {
    box.classList.add("legend");
    box.append(el("p", { textContent: "산타도 순록도 전설이 됐어요! 방이 금빛으로 빛나요." }));
    return box;
  }
  const { kind, tier, toNextTier, nextTierPercent, share } = near;
  const shadow = el("span", { className: "shadow", ariaHidden: "true" });
  if (near.hidden) shadow.append(el("b", { textContent: "?" }));
  else shadow.append(el("img", { src: pose(kind, tier + 1), alt: "", loading: "lazy", decoding: "async" }));
  const bar = el("span", { className: "bar" }, el("i"));
  bar.firstChild.style.width = Math.max(3, (1 - share) * 100) + "%";
  box.append(shadow, el("span", { className: "text" },
    el("small", { textContent: near.hidden ? `${WHO[kind]}의 마지막 모습은 비밀이에요` : `다음 체형: ${WHO[kind]} 체형 ${tier + 1}` }),
    el("b", { textContent: `경험치 ${format(toNextTier)} 남음 · ${GAIN[kind]} ${multiplierText(nextTierPercent)}` }),
    bar));
  return box;
}

function flashPose(hero, ms) {
  hero.classList.add("flex");
  clearTimeout(hero.poseTimer);
  hero.poseTimer = setTimeout(() => hero.classList.remove("flex"), ms);
}

function shake(node, size) {
  node.classList.remove("shake-small", "shake-big");
  void node.offsetWidth;
  node.classList.add("shake-" + size);
}

// 연출 창: 보통 레벨(B 자세 + 이름 도장), 체형 공개(실루엣이 흔들리다 펑!), 메달 레벨(불꽃 + 메달 카드).
async function playShows(root, shows, live) {
  for (const show of shows) await playShow(root, show, live);
}

function playShow(root, show, live) {
  const { kind, from, to, tierFrom, tierTo, tierChanged, medal, percent } = show;
  return new Promise(resolve => {
    const dialog = el("div", { className: "gym-show" + (tierChanged ? " reveal" : "") + (medal ? " medal" : ""), role: "dialog", ariaModal: "true",
      ariaLabel: `${WHO[kind]} 힘 Lv ${to}` });
    const figure = el("div", { className: `figure ${kind}` });
    const oldImg = el("img", { className: "old", src: pose(kind, tierFrom, "a"), alt: "" });
    const newImg = el("img", { className: "new", src: pose(kind, tierTo, tierChanged ? "a" : "b"), alt: tierName(kind, tierTo) });
    figure.append(oldImg, newImg, el("span", { className: "pop", ariaHidden: "true", textContent: "펑!" }));
    const title = tierChanged ? `${josa(WHO[kind], ["이", "가"])} 자랐어요!` : `${WHO[kind]} 힘이 올랐어요!`;
    const stamp = el("p", { className: "stamp" }, el("small", { textContent: `Lv ${from} → ${to}` }), el("b", { textContent: levelName(kind, to) }));
    const lines = [el("h2", { textContent: title }), figure, stamp];
    if (tierChanged) {
      lines.push(el("p", { className: "tier" }, el("small", { textContent: `새 체형 · ${tierName(kind, tierTo)}` }),
        el("b", { textContent: `${GAIN[kind]} ${multiplierText(percent)}` })));
    }
    if (medal) {
      const index = MEDAL_LEVELS.indexOf(medal);
      lines.push(el("p", { className: "medal-card" }, el("img", { src: `${ART}item-${medal}-${kind}.webp`, alt: "" }),
        el("b", { textContent: `${josa(MEDAL_NAMES[index], ["을", "를"])} 받았어요! 체육관 벽에 걸었어요.` })));
      if (!reduced()) dialog.append(confetti());
    }
    const ok = el("button", { type: "button", className: "ok", textContent: "좋아요" });
    lines.push(ok);
    dialog.append(el("div", { className: "panel" }, ...lines));
    root.append(dialog);
    live.textContent = `${title} 힘 Lv ${to}, ${levelName(kind, to)}`;
    const begin = async () => {
      if (tierChanged && !reduced()) {
        dialog.classList.add("shaking");
        await wait(1100);
        dialog.classList.remove("shaking");
      }
      dialog.classList.add("shown");
      vibrate(tierChanged ? 3 : medal ? 2 : 1);
      ok.focus({ preventScroll: true });
    };
    // 그림을 다 읽은 뒤 시작해서 실루엣이 비어 보이지 않게 한다.
    Promise.all([oldImg.decode?.(), newImg.decode?.()].map(p => p?.catch(() => {}))).then(begin);
    const close = () => {
      dialog.remove();
      resolve();
    };
    ok.addEventListener("click", close);
    dialog.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
  });
}

function confetti() {
  const box = el("span", { className: "confetti", ariaHidden: "true" });
  for (let i = 0; i < 28; i++) {
    const bit = el("i");
    bit.style.cssText = `--x:${Math.round(Math.random() * 100)}%;--d:${(Math.random() * 0.8).toFixed(2)}s;--h:${Math.round(Math.random() * 360)}`;
    box.append(bit);
  }
  return box;
}
