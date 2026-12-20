// 산타 체육관 화면 (planning/santa-gym.md 1·4·5절). 웹 셸의 `?gym`에서 엔진 없이 뜬다.
// 지갑은 읽기만 한다. 경험치 → 힘 Lv → 체형 → 배수는 전부 santa-gym-core.mjs가 계산한다.
import {
  closerTier, growth, levelName, LEVEL_MAX, MEDAL_LEVELS, MEDAL_NAMES, roomItems, tierName, tierOf,
} from "./santa-gym-core.mjs";

const ART = "web/gym/";
const SEEN_KEY = "santa-gym-seen";
const WHO = { santa: "산타", reindeer: "순록" };
const GAIN = { santa: "모으기", reindeer: "배달" };
const WHY = {
  santa: "펀치로 모은 선물이 모두 경험치가 돼요. 배달해도 줄지 않아요. 체형이 바뀌면 펀치에서 선물을 더 많이 모아요.",
  reindeer: "곡으로 배달한 선물이 모두 경험치가 돼요. 어려운 곡을 잘 칠수록 빨리 자라요. 체형이 바뀌면 연주로 선물을 더 많이 배달해요.",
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
  if (!count || !navigator.vibrate) return;
  navigator.vibrate(Array.from({ length: count * 2 - 1 }, (_, i) => (i % 2 ? 46 : 34)));
};

export function readSeen(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage.getItem(SEEN_KEY));
    if (value && Number.isSafeInteger(value.santa) && Number.isSafeInteger(value.reindeer)) return value;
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

export function mountGym(root, { summary, preview = false, seen = undefined, storage = globalThis.localStorage } = {}) {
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

  const heroes = {};
  for (const kind of ["santa", "reindeer"]) {
    const { tier } = states[kind];
    const hero = el("button", { type: "button", className: `gym-hero ${kind}`, ariaLabel: `${WHO[kind]} 누르기` });
    hero.dataset.tier = tier;
    const body = el("span", { className: "body" },
      el("img", { className: "pose-a", src: pose(kind, tier, "a"), alt: `${tierName(kind, tier)} 그림`, decoding: "async" }),
      el("img", { className: "pose-b", src: pose(kind, tier, "b"), alt: "", decoding: "async" }));
    const bubble = el("span", { className: "bubble", ariaHidden: "true" });
    hero.append(body, bubble);
    if (tier === 8) for (let i = 0; i < 6; i++) {
      body.append(el("i", { className: "spark", style: `left:${18 + i * 12}%;top:${14 + (i % 3) * 18}%;animation-delay:${i * 0.3}s` }));
    }
    stage.append(hero);
    heroes[kind] = { hero, bubble, taps: [], restUntil: 0 };
  }

  const cards = el("section", { className: "gym-cards", ariaLabel: "산타와 순록의 힘" });
  for (const kind of ["santa", "reindeer"]) cards.append(card(kind, states[kind]));

  const heart = el("p", { className: "gym-heart" },
    el("span", { className: "heart", ariaHidden: "true" }),
    el("span", { textContent: "마음 " }),
    el("b", { textContent: `${format(summary.completedChild ?? 0)} / ${format(summary.areaCount ?? 237)}` }),
    el("span", { textContent: " 나라에 선물을 다 채웠어요" }));

  const next = nextCard(summary);
  const go = el("nav", { className: "gym-go", ariaLabel: "키우러 가기" },
    el("a", { className: "punch", href: "?guide=punch", textContent: "펀치로 산타 키우기" }),
    el("a", { className: "delivery", href: "?go=delivery", textContent: "연주로 순록 키우기" }));
  const live = el("p", { className: "gym-live", role: "status", ariaLive: "polite" });

  root.append(head, stage, cards, heart, next, go, live);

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
    say(kind, text, 900);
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
  const before = seen === undefined ? readSeen(storage) : seen;
  const shows = levelUpShows(before, states);
  const remember = () => {
    if (preview) return;
    try { storage.setItem(SEEN_KEY, JSON.stringify({ santa: states.santa.level, reindeer: states.reindeer.level })); } catch { /* private mode */ }
  };
  const done = shows.length ? playShows(root, shows, live).then(remember) : Promise.resolve(remember());

  return {
    states, shows, done,
    destroy() { timers.forEach(clearTimeout); },
  };
}

function card(kind, state) {
  const { level, tier, percent, exp, nextLevelExp, progress } = state;
  const node = el("button", { type: "button", className: `gym-card ${kind}`, ariaExpanded: "false" });
  node.dataset.tier = tier;
  const face = el("span", { className: "face", ariaHidden: "true" }, el("img", { src: pose(kind, tier), alt: "", decoding: "async" }));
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
