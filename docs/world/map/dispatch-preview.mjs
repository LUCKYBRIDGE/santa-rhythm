import { nextDestinations, deliveryStyle, earnedMilestone, formatPercent, MILESTONES, nextMilestone, quoteDelivery, territoryMedal } from "./dispatch-rules.mjs";
import { orderBatch, putOrder, reservedAmount } from "./dispatch-batch.mjs";
import { createReception } from "./dispatch-receive.mjs";

import { regions, REGION_FIELDS } from "./data/regions.mjs";
import { compareRegions, regionMetric, SORTS } from "./dispatch-regions.mjs";
import { readLayout, saveLayout } from "./dispatch-layout.mjs";

const rows = regions.map(values => Object.fromEntries(REGION_FIELDS.map((field, index) => [field, values[index]])));
const get = id => document.getElementById(id);
const format = new Intl.NumberFormat("ko-KR").format;
const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
const normalize = value => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const arrivalSound = { first: "good", ten: "great", half: "great", complete: "perfect" };
const medalLabel = { bronze: "동색 영토", silver: "은색 영토", gold: "금색 영토" };
const rankPattern = /^#?(\d{1,3})\s*위?$/;
const storage = (() => { try { return localStorage; } catch { return undefined; } })();

function playSound(sound, volume) {
  if (!get("sound").checked) return;
  const audio = new Audio("../../assets/audio/" + sound + ".ogg");
  audio.volume = volume;
  audio.play().catch(() => {});
}

function createMilestoneMarkers() {
  return MILESTONES.map(level => {
    const marker = document.createElement("li");
    marker.style.setProperty("--marker", level.percent + "%");
    const symbol = document.createElement("i");
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = level.symbol;
    marker.append(symbol, level.percent + "%");
    get("milestones").append(marker);
    return { ...level, marker };
  });
}

// ledger: { wallet, summary, sent } when the shared wallet is open, or { practice: true } as a labeled demo.
function setup(fixture, createDeliveryMap, ledger) {
  const places = rows.map(place => ({ ...place, target: place.children }));
  for (const [id, [children]] of Object.entries(fixture.population.samples)) {
    if (places.find(place => place.id === id)?.target !== children) throw new Error("Region data differs from the UN fixture: " + id);
  }
  const practiceReady = fixture.wallet.steps.find(([op]) => op === "delivery")[2][1];
  const wallet = ledger.wallet;
  const initialReady = wallet ? ledger.summary.ready : practiceReady;
  let sackCapacity = Math.max(1, initialReady);
  const markers = createMilestoneMarkers();
  let sort = { key: "population", descending: true };
  let state = { place: places.find(place => place.id === "798"), ready: initialReady, sent: { ...(ledger.sent ?? {}) },
    dispatched: wallet ? ledger.summary.dispatched : 0, stage: "ready", award: null };
  let orders = [];
  let carry = 0;
  let lastArrival;
  let route;
  let routeSummary;
  let currentFlight;
  let ranking = [];
  let layout = readLayout(storage);
  // On a phone the enlarged map opens with its panel folded, so the map is seen first.
  if (layout.view === "map" && matchMedia("(max-width: 820px)").matches) layout = { ...layout, drawer: false };
  let flightFold = false;
  const reception = createReception(get("world-receive"));

  const motion = get("motion");
  const reduceMotion = () => motion.checked || systemMotion.matches;
  function syncMotion() {
    motion.disabled = systemMotion.matches;
    document.body.dataset.motion = reduceMotion() ? "reduce" : "normal";
    if (reduceMotion() && state.stage === "flying") get("skip").click();
  }
  const syncSystemMotion = () => {
    if (systemMotion.matches) motion.checked = true;
    syncMotion();
  };
  syncSystemMotion();
  motion.addEventListener("change", syncMotion);
  systemMotion.addEventListener("change", syncSystemMotion);

  const map = createDeliveryMap(get("world-map"), {
    places, onSelect: id => select(id), onDispute: showDispute,
    onCamera: ({ zoom }) => { get("zoom-value").textContent = Math.round(zoom * 100) + "%"; },
  });
  for (const [id, sent] of Object.entries(state.sent)) {
    const place = places.find(entry => entry.id === id);
    if (place && sent > 0) {
      map.markDelivered(id, { medal: territoryMedal(sent, place.target), milestone: earnedMilestone(0, sent, place.target)?.id, instant: true });
    }
  }
  map.setSleigh(ledger.reindeerTier ?? 2);
  // Another tab (a finished song, a punch round) can change the stock while the map is open.
  wallet?.subscribe(message => {
    if (message.type !== "changed" || state.stage !== "ready") return;
    state = { ...state, ready: message.summary.ready, dispatched: message.summary.dispatched };
    sackCapacity = Math.max(sackCapacity, state.ready);
    render();
  });
  const placeButtons = new Map(places.map(place => {
    const button = document.createElement("button");
    button.type = "button";
    const rank = document.createElement("b");
    const label = document.createElement("span");
    const region = document.createElement("small");
    const metric = document.createElement("em");
    const stat = document.createElement("small");
    rank.className = "place-rank";
    label.className = "place-label";
    region.className = "place-area";
    metric.className = "place-metric";
    stat.className = "place-stat";
    label.textContent = place.name;
    region.textContent = place.region;
    label.append(region);
    button.append(rank, label, metric, stat);
    button.addEventListener("click", () => select(place.id, true));
    return [place.id, { button, rank, metric, stat }];
  }));

  function quantity() {
    return quoteDelivery(get("amount").value, {
      ready: state.ready - (route ? 0 : reservedAmount(orders, state.place.id)),
      sent: state.sent[state.place.id] || 0, target: state.place.target,
    });
  }

  function orderPlaces() {
    const option = SORTS[sort.key];
    const ordered = [...places].sort((first, second) => compareRegions(first, second, sort));
    let rank = 0;
    ranking = ordered.filter(place => sort.key === "name" || place[sort.key] !== null);
    get("rank-input").max = String(ranking.length);
    for (const place of ordered) {
      const { button, rank: rankLabel, metric } = placeButtons.get(place.id);
      const value = place[sort.key];
      const measured = sort.key === "name" || value !== null;
      rank += measured ? 1 : 0;
      rankLabel.textContent = measured ? String(rank) : "–";
      metric.textContent = sort.key === "name" ? "" : regionMetric(sort.key, value);
      metric.dataset.missing = String(!measured);
      button.setAttribute("aria-label", place.name + ", " + (measured ? rank + "위" : "자료 없음")
        + (sort.key === "name" ? "" : ", " + option.label + " " + regionMetric(sort.key, value)));
      get("places").append(button);
    }
    get("sort-order").textContent = sort.descending ? "높은 순 ↓" : "낮은 순 ↑";
    if (sort.key === "name") get("sort-order").textContent = sort.descending ? "하→가 ↓" : "가→하 ↑";
    get("sort-order").setAttribute("aria-label", "정렬 방향: " + (sort.descending ? "내림차순" : "오름차순"));
    get("sort-note").textContent = option.source + " · 자료가 없는 곳은 맨 아래";
    renderPlaces();
    renderRank();
  }

  function rankOf(place) {
    return ranking.indexOf(place) + 1;
  }

  function renderRank(message, error = false) {
    const note = get("rank-note");
    note.dataset.error = String(error);
    if (message) {
      note.textContent = message;
      return;
    }
    const rank = rankOf(state.place);
    note.textContent = rank
      ? state.place.name + " · " + SORTS[sort.key].label + " " + rank + "위 / " + ranking.length + "곳"
      : state.place.name + " · " + SORTS[sort.key].label + " 자료 없음";
    get("rank-prev").disabled = rank <= 1 || state.stage === "flying";
    get("rank-next").disabled = (rank && rank >= ranking.length) || state.stage === "flying";
  }

  function jumpToRank(rank) {
    if (state.stage === "flying" || state.stage === "saving") return;
    const place = ranking[rank - 1];
    if (!Number.isInteger(rank) || !place) {
      renderRank("1위부터 " + ranking.length + "위까지 입력해 주세요.", true);
      return;
    }
    get("search").value = "";
    setLayout({ list: true });
    select(place.id, true);
    scrollToSelected();
  }

  function stepRank(offset) {
    const rank = rankOf(state.place);
    jumpToRank(rank ? rank + offset : offset > 0 ? 1 : ranking.length);
  }

  function renderPlaces() {
    const raw = get("search").value.trim();
    const rankQuery = raw.match(rankPattern);
    const query = rankQuery ? "" : normalize(raw);
    let visible = 0;
    for (const place of places) {
      const { button, stat } = placeButtons.get(place.id);
      const sent = state.sent[place.id] || 0;
      const matches = (!get("waiting-only").checked || sent < place.target) && [place.name, place.region, ...place.aliases.split(" ")].some(term => normalize(term).includes(query));
      visible += matches ? 1 : 0;
      button.hidden = !matches;
      button.disabled = state.stage === "flying";
      button.setAttribute("aria-pressed", String(place.id === state.place.id));
      stat.textContent = sent === place.target ? "✓ 완료" : formatPercent(sent, place.target);
    }
    get("empty").hidden = visible > 0;
    get("place-count").textContent = rankQuery ? "Enter로 " + rankQuery[1] + "위 이동" : visible + "곳";
  }

  function scrollToSelected() {
    placeButtons.get(state.place.id)?.button.scrollIntoView({ block: "nearest" });
  }

  function renderGauges(sent, projected) {
    const target = state.place.target;
    const percent = formatPercent(sent, target);
    get("ready").textContent = format(state.ready);
    get("delivered").textContent = format(state.dispatched);
    get("sack-fill").style.width = Math.min(100, state.ready * 100 / sackCapacity) + "%";
    get("sack-capacity").textContent = wallet ? (state.ready ? "지금 보낼 수 있어요" : "선물배달에서 연주하면 생겨요") : "연습 모드 · 처음 " + format(practiceReady) + "개";
    get("percent").textContent = percent;
    const medal = territoryMedal(sent, target);
    get("territory-status").dataset.medal = medal || "";
    get("territory-status").textContent = medalLabel[medal] || "";
    get("territory-status").hidden = !medal;
    get("progress").max = target;
    get("progress").value = sent;
    get("progress").setAttribute("aria-valuetext", percent);
    get("region-fill").style.width = (sent * 100 / target) + "%";
    get("region-projected").style.width = (projected * 100 / target) + "%";
    get("sent").textContent = format(sent) + "명";
    get("target").textContent = format(target) + "명";
    for (const level of markers) {
      const reached = sent * 100 >= target * level.percent;
      level.marker.dataset.achieved = String(reached);
      level.marker.dataset.new = String(state.award?.id === level.id);
      level.marker.setAttribute("aria-label", level.percent + "% " + (reached ? "달성" : "미달성"));
    }
  }

  function renderForm({ raw, amount, limit, remaining, valid, projected }, goal) {
    const tier = valid ? deliveryStyle(amount) : null;
    get("limit").textContent = "최대 " + format(limit) + "개까지 보낼 수 있어요 · 기다리는 어린이 " + format(remaining) + "명";
    get("next").disabled = !goal || goal.amount > limit;
    get("next").textContent = goal ? goal.percent + "%에 필요한 수량" : "다음 목표에 필요한 수량";
    get("ten").disabled = limit < 10000;
    get("hundred").disabled = limit < 100000;
    get("max").disabled = limit === 0;
    get("max").textContent = limit && limit === remaining ? "기다리는 어린이 수만큼" : "최대로";
    get("send").disabled = !valid || orders.length > 0;
    get("send").textContent = valid ? format(amount) + "개 보내기" : "선물 보내기";
    get("route-jump").hidden = orders.length === 0;
    get("route-jump").textContent = "보낼 목록 " + orders.length + "곳 ↓";
    get("amount").disabled = limit === 0;
    get("prepare-link").hidden = !wallet || state.ready > 0 || remaining === 0;
    get("amount").setAttribute("aria-invalid", String(!!raw && !valid));
    get("route-add").disabled = !valid;
    get("route-add").textContent = orders.some(({ id }) => id === state.place.id) ? "이곳에 보낼 수량 바꾸기" : "보낼 목록에 추가";
    get("error").textContent = remaining === 0 ? "이곳의 어린이 배달을 완료했어요."
      : limit === 0 ? "보낼 선물이 없어요. 선물배달에서 연주하면 생겨요."
      : raw && !valid ? "1개부터 " + format(limit) + "개까지, 1개 단위로 입력해 주세요." : "";
    get("flight-preview").hidden = !tier;
    get("tier-label").textContent = tier?.title || "";
    get("projected-label").textContent = tier ? "도착 후 " + formatPercent(projected, state.place.target) : "";
  }

  function render() {
    const order = quantity();
    const goal = nextMilestone(order.sent, state.place.target);
    const busy = state.stage === "flying" || state.stage === "saving";
    const ready = state.stage === "ready";
    get("place-name").textContent = state.place.name;
    get("place-region").textContent = state.place.region;
    renderGauges(order.sent, ready ? order.projected : order.sent);
    get("next-goal").textContent = goal
      ? "다음 목표 " + goal.percent + "%까지 선물 " + format(goal.amount) + "개 남음"
      : "이곳의 어린이 배달을 완료했어요.";
    renderForm(order, goal);
    get("search").disabled = busy;
    get("map-search").hidden = busy;
    const song = get("song-link");
    song.hidden = !wallet || !ready || order.remaining === 0;
    song.href = "../../?game=delivery&area=" + encodeURIComponent(state.place.id);
    get("find-waiting").hidden = !ready || order.remaining > 0 || !state.ready;
    get("form").hidden = !ready;
    get("flight").hidden = !busy;
    get("skip").hidden = !busy;
    get("receipt").hidden = state.stage !== "arrived";
    get("more").hidden = order.limit === 0;
    for (const id of ["zoom-in", "zoom-out", "zoom-reset"]) get(id).disabled = busy;
    renderPlaces();
    renderRank();
    renderRoute();
    get("panel-summary").innerHTML = "";
    const title = document.createElement("b");
    title.textContent = state.place.name + " " + get("percent").textContent;
    const detail = document.createElement("span");
    detail.textContent = busy ? get("map-phase").textContent : "보낼 선물 " + format(state.ready) + "개";
    get("panel-summary").append(title, detail);
  }

  function select(id, center = false) {
    if (state.stage === "flying" || state.stage === "saving") return;
    const place = places.find(place => place.id === id);
    if (!place) return;
    state = { ...state, place, stage: "ready", award: null };
    get("map-phase").textContent = place.name + " 선택";
    get("arrival-banner").hidden = true;
    const pending = Math.min(carry, quantity().limit);
    get("amount").value = pending > 0 ? format(pending) : "";
    if (center) map.focusOn(id);
    else map.select(id);
    render();
  }

  function setAmount(amount) {
    if (amount > 0) get("amount").value = format(amount);
    render();
  }

  function showArrival(place, amount, award, instant, medal) {
    const banner = get("arrival-banner");
    const coin = get("arrival-medal");
    const percent = MILESTONES.find(({ id }) => id === award?.id)?.percent;
    banner.dataset.award = String(Boolean(percent));
    coin.hidden = !percent;
    coin.dataset.medal = medal || "bronze";
    coin.textContent = percent ? percent + "%" : "";
    banner.dataset.milestone = award?.id || "";
    banner.dataset.instant = String(instant);
    get("arrival-symbol").textContent = award?.symbol || "✓";
    get("arrival-title").textContent = award?.title || "선물이 도착했어요";
    get("arrival-count").textContent = place.name + " · " + format(amount) + "개";
    banner.hidden = false;
  }

  function renderRoute() {
    const entries = route?.entries ?? orders;
    const status = get("route-status");
    const list = get("route-list");
    const camera = get("camera-strip");
    const focused = document.activeElement?.dataset.routeId;
    list.replaceChildren();
    camera.replaceChildren();
    for (const order of entries) {
      const place = places.find(({ id }) => id === order.id);
      const button = document.createElement("button");
      button.type = "button";
      if (route) {
        const landed = route.done.includes(order.id);
        const selected = route.active === order.id;
        button.textContent = place.name + (landed ? " · 도착" : " · " + format(order.amount) + "개");
        button.dataset.routeId = order.id;
        button.disabled = landed && !selected;
        button.setAttribute("aria-pressed", String(selected));
        button.onclick = () => switchRouteCamera(order.id);
        camera.append(button);
        if (focused === order.id && !button.disabled) button.focus({ preventScroll: true });
      } else {
        button.textContent = place.name + " · " + format(order.amount) + "개 ×";
        button.setAttribute("aria-label", place.name + "을 보낼 목록에서 빼기");
        button.onclick = () => { orders = orders.filter(({ id }) => id !== order.id); render(); };
        list.append(button);
      }
    }
    camera.hidden = !route;
    get("route-priority").disabled = state.stage === "flying";
    const launch = get("route-launch");
    launch.disabled = !orders.length || state.stage === "flying";
    launch.textContent = route ? "목록의 선물 배달 중…"
      : orders.length ? orders.length + "곳에 선물 " + format(reservedAmount(orders)) + "개 보내기"
      : "목록의 선물 보내기";
    status.textContent = route ? route.done.length + " / " + entries.length + "곳 도착"
      : orders.length ? orders.length + "곳 · 총 " + format(reservedAmount(orders)) + "개를 목록에 추가했어요."
      : routeSummary || "보낼 수량을 정한 뒤 목록에 추가해요.";
  }

  function switchRouteCamera(id) {
    if (!route || state.stage === "saving" || route.active === id || route.done.includes(id)) return;
    currentFlight?.cancel();
    startRouteScene(id, true);
  }

  async function startRouteScene(id, inTransit = false) {
    const order = route.entries.find(entry => entry.id === id);
    const place = places.find(entry => entry.id === id);
    if (!route.saved?.includes(id)) {
      state = { ...state, stage: "saving" };
      render();
      if (!await commit(place, order.amount)) {
        route = undefined;
        state = { ...state, stage: "ready" };
        render();
        return;
      }
      route = { ...route, saved: [...(route.saved ?? []), id] };
    }
    route = { ...route, active: id };
    state = { ...state, place, stage: "ready", award: null };
    get("amount").value = format(order.amount);
    animateDelivery(place, order.amount, state.sent[id] || 0, inTransit);
  }

  // The shared wallet records the delivery first; the flight only shows what is already saved.
  async function commit(place, amount) {
    if (!wallet) return true;
    const result = await wallet.dispatch({ areaId: place.id, amount, target: place.target })
      .catch(error => ({ ok: false, code: error.code ?? "SAVE_UNAVAILABLE" }));
    if (result.ok) return true;
    const reasons = { INSUFFICIENT_STOCK: "보낼 선물이 모자라요.", OVER_TARGET: "남은 어린이 수보다 많아요.",
      LOCKED_COHORT: "아직 열리지 않은 연령대예요." };
    showSaveError(reasons[result.code] ?? "배달 기록을 저장하지 못했어요. 다시 시도해 주세요.");
    const latest = await Promise.all([wallet.summary(), wallet.deliveries("child")]).catch(() => null);
    if (latest) state = { ...state, ready: latest[0].ready, dispatched: latest[0].dispatched, sent: latest[1] };
    render();
    return false;
  }

  function showSaveError(message) {
    const status = get("save-status");
    status.textContent = message;
    status.hidden = false;
    clearTimeout(showSaveError.timer);
    showSaveError.timer = setTimeout(() => { status.hidden = true; }, 5200);
  }

  async function send(event) {
    event.preventDefault();
    const { sent, amount, valid } = quantity();
    if (state.stage !== "ready" || !valid || orders.length) return;
    state = { ...state, stage: "saving" };
    render();
    const saved = await commit(state.place, amount);
    state = { ...state, stage: "ready" };
    if (saved) animateDelivery(state.place, amount, sent);
    else render();
  }

  function finishReceipt(place, amount, award, pending) {
    lastArrival = place.id;
    state = { ...state, stage: "arrived", award };
    carry = Math.min(state.ready, Math.max(0, pending));
    const receipt = get("receipt");
    receipt.dataset.milestone = award?.id || "";
    get("receipt-title").textContent = amount ? place.name + "에 도착!"
      : (state.sent[place.id] || 0) >= place.target ? place.name + " 배달은 이미 완료됐어요" : "이번 연주로 도착한 선물이 없어요";
    get("receipt-milestone").hidden = !award;
    get("receipt-milestone").textContent = award?.title || "";
    get("receipt-amount").textContent = format(amount) + "개";
    get("receipt-ready").textContent = format(state.ready) + "개";
    const choices = nextDestinations(places, state.sent, place.id, carry);
    get("reroute").hidden = !carry;
    get("reroute-note").textContent = choices.length
      ? "남은 선물 " + format(carry) + "개를 어디에 보낼까요?"
      : "모든 목적지의 어린이가 선물을 받았어요. 남은 선물은 보관돼요.";
    get("reroute-choices").replaceChildren(...choices.map(({ place: next, room }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = next.name + " · " + format(Math.min(carry, room)) + "개 보내기 준비";
      button.onclick = () => {
        select(next.id, true);
        get("send").focus();
      };
      return button;
    }));
    if (layout.view === "map" && !layout.drawer) setLayout({ drawer: true });
    render();
    receipt.focus();
  }

  function animateDelivery(place, amount, sent, inTransit = false, replay = null) {
    const nextSent = sent + amount;
    const award = earnedMilestone(sent, nextSent, place.target);
    const tier = deliveryStyle(amount);
    const reducedMotion = reduceMotion();
    let settled = false;
    let skipped = false;
    let anchors;
    let parcelColors;
    const clearScene = () => {
      reception.stop();
      get("rain-caption").hidden = true;
      delete get("map-frame").dataset.rain;
      delete get("map-frame").dataset.cinematic;
      flightFold = false;
      applyLayout();
    };
    currentFlight = { cancel() { map.cancel(); clearScene(); } };
    get("arrival-banner").hidden = true;
    state = { ...state, stage: "flying" };
    if (!reducedMotion && layout.view === "map") {
      flightFold = true;
      applyLayout();
    }
    get("flight-tier").textContent = tier.title;
    get("flight-detail").textContent = place.name + " · " + format(amount) + "개 배달 중";
    get("map-phase").textContent = "출발 · " + place.name;
    render();
    if (!reducedMotion) {
      if (tier.id === "large") get("map-frame").dataset.cinematic = "true";
      const compact = matchMedia("(max-width: 820px), (max-height: 540px)").matches;
      get("world-map").closest(".map-panel").scrollIntoView({ block: compact ? "start" : "nearest" });
      get("skip").focus({ preventScroll: true });
    }
    get("skip").onclick = () => { skipped = true; map.skip(); };
    const phases = {
      launch: "출발 · " + place.name,
      flight: "이동 중 · " + place.name,
      approach: place.name + " 상공으로 선회",
      drop: place.name + " · " + tier.title,
      receive: place.name + " · 아이들이 선물을 받아요",
      arrival: place.name + " 도착",
    };
    function settle() {
      if (settled) return;
      settled = true;
      if (!replay) state = { ...state, ready: state.ready - amount, dispatched: state.dispatched + amount,
        sent: { ...state.sent, [place.id]: nextSent }, award };
      if (route) route = { ...route, done: [...route.done, place.id] };
      const current = state.sent[place.id] || 0;
      map.markDelivered(place.id, { medal: territoryMedal(current, place.target),
        milestone: earnedMilestone(0, current, place.target)?.id, instant: reducedMotion || skipped });
      get("rain-caption").hidden = true;
      delete get("map-frame").dataset.rain;
      showArrival(place, amount, award, reducedMotion || skipped, territoryMedal(nextSent, place.target));
      get("flight-detail").textContent = place.name + " · " + format(amount) + "개 도착";
      playSound(arrivalSound[award?.id] || "good", 0.4);
      render();
    }
    map.play({
      fromId: !replay && lastArrival !== place.id ? lastArrival : undefined,
      id: place.id, amount, reducedMotion, milestone: award?.id ?? null, inTransit,
      medal: territoryMedal(nextSent, place.target),
      onReceiveLayout: layout => { anchors = layout.anchors; parcelColors = layout.parcelColors; reception.position(anchors); },
      onReceiveFrame: reception.render,
      onPhase: phase => {
        get("map-phase").textContent = phases[phase];
        if (phase === "drop" && tier.id !== "small") {
          get("map-frame").dataset.rain = tier.id;
          get("rain-title").textContent = tier.title;
          get("rain-amount").textContent = format(amount) + "개";
          get("rain-caption").hidden = false;
          playSound("release", 0.22);
        }
        if (phase === "receive" && !skipped && !reducedMotion) {
          get("rain-caption").hidden = true;
          reception.play({ amount, milestone: award?.id, anchors, parcelColors });
        }
        if (phase === "arrival") settle();
      },
      onFinish: () => {
        if (state.stage !== "flying") return;
        settle();
        clearScene();
        currentFlight = undefined;
        lastArrival = place.id;
        if (route) {
          const next = route.entries.find(({ id }) => !route.done.includes(id));
          if (next) { startRouteScene(next.id, true); return; }
          routeSummary = route.done.length + "곳에 선물 " + format(reservedAmount(route.entries)) + "개가 모두 도착했어요.";
          route = undefined;
        }
        get("map-phase").textContent = place.name + " 도착";
        finishReceipt(place, amount, award, replay ? replay.gifts - amount
          : carry ? carry - amount : nextSent >= place.target ? state.ready : 0);
      },
    });
  }

  get("waiting-only").addEventListener("change", renderPlaces);
  get("sort-key").addEventListener("change", event => {
    sort = { key: event.target.value, descending: SORTS[event.target.value].descending };
    orderPlaces();
    scrollToSelected();
  });
  get("sort-order").addEventListener("click", () => {
    sort = { ...sort, descending: !sort.descending };
    orderPlaces();
    scrollToSelected();
  });
  get("search").addEventListener("input", renderPlaces);
  get("search").addEventListener("keydown", event => {
    if (event.isComposing || event.keyCode === 229) return;
    const rankQuery = get("search").value.trim().match(rankPattern);
    if (rankQuery && event.key === "Enter") {
      event.preventDefault();
      jumpToRank(Number(rankQuery[1]));
      return;
    }
    const first = get("places").querySelector("button:not([hidden])");
    if (!first) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      first.focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      first.click();
    }
  });
  get("map-search").addEventListener("click", () => { setLayout({ drawer: true, list: true }); get("search").focus(); });
  get("amount").addEventListener("input", render);
  get("form").addEventListener("submit", send);
  get("route-add").addEventListener("click", () => {
    if (state.stage !== "ready") return;
    const { amount, sent, valid } = quantity();
    if (!valid) return;
    const updated = putOrder(orders, { id: state.place.id, amount, sent, target: state.place.target }, state.ready);
    if (updated.error) return;
    orders = updated.orders;
    routeSummary = undefined;
    render();
  });
  get("route-launch").addEventListener("click", () => {
    if (state.stage === "flying" || !orders.length) return;
    route = { entries: orderBatch(orders, get("route-priority").value), done: [], active: null };
    orders = [];
    startRouteScene(route.entries[0].id);
  });
  get("next").addEventListener("click", () => setAmount(nextMilestone(quantity().sent, state.place.target)?.amount));
  get("ten").addEventListener("click", () => setAmount(10000));
  get("hundred").addEventListener("click", () => setAmount(100000));
  get("max").addEventListener("click", () => setAmount(quantity().limit));
  get("more").addEventListener("click", () => {
    select(state.place.id);
    get("amount").focus();
  });
  get("find-waiting").onclick = () => { carry ||= state.ready; get("again").click(); };
  get("again").addEventListener("click", () => {
    get("search").value = "";
    get("waiting-only").checked = carry > 0;
    setLayout({ drawer: true, list: true });
    select(state.place.id);
    get("search").focus();
  });
  get("zoom-in").addEventListener("click", () => map.zoomBy(1.45));
  get("zoom-out").addEventListener("click", () => map.zoomBy(1 / 1.45));
  get("zoom-reset").addEventListener("click", () => map.resetView());
  const boundaryGuide = get("map-boundary-guide");
  const guideButton = get("open-boundary-guide");
  guideButton.addEventListener("click", () => {
    boundaryGuide.open = !boundaryGuide.open;
    guideButton.setAttribute("aria-expanded", String(boundaryGuide.open));
    if (boundaryGuide.open) boundaryGuide.scrollIntoView({ block: "nearest" });
  });
  boundaryGuide.addEventListener("toggle", () => guideButton.setAttribute("aria-expanded", String(boundaryGuide.open)));
  function setLayout(change) {
    layout = { ...layout, ...change };
    saveLayout(storage, layout);
    applyLayout();
  }

  function applyLayout() {
    const enlarged = layout.view === "map";
    document.body.dataset.view = layout.view;
    const expand = get("map-expand");
    expand.setAttribute("aria-pressed", String(enlarged));
    expand.textContent = enlarged ? "원래 크기" : "크게 보기";
    const open = !enlarged || (layout.drawer && !flightFold);
    get("dispatch-panel").dataset.collapsed = String(!open);
    get("panel-toggle").setAttribute("aria-expanded", String(open));
    get("panel-toggle").textContent = open ? "패널 접기" : "패널 펴기";
    get("place-browser").hidden = !layout.list;
    get("places-toggle").setAttribute("aria-expanded", String(layout.list));
    get("places-toggle").textContent = layout.list ? "목록 접기" : "목록 펴기";
    get("route-body").hidden = !layout.route;
    get("route-toggle").setAttribute("aria-expanded", String(layout.route));
    get("route-toggle").textContent = layout.route ? "접기" : "펴기";
    get("map-frame").dataset.overlays = layout.overlays ? "shown" : "hidden";
    get("map-overlays").setAttribute("aria-pressed", String(layout.overlays));
    get("map-pins").setAttribute("aria-pressed", String(layout.pins));
    get("dispute-mode").value = layout.disputes;
    map.setPins(layout.pins);
    map.setDisputeMode(layout.disputes);
  }

  let disputeTimer;
  function showDispute({ claimants }) {
    const names = claimants.map(code => places.find(place => place.code === code)?.name ?? code);
    const note = get("dispute-note");
    note.innerHTML = "";
    const label = document.createElement("b");
    label.textContent = "분쟁지역";
    note.append(label, " · " + names.join(" · ") + " 반짝반짝");
    note.hidden = false;
    clearTimeout(disputeTimer);
    disputeTimer = setTimeout(() => { note.hidden = true; }, 3600);
  }

  get("map-expand").addEventListener("click", () => {
    const enlarged = layout.view !== "map";
    setLayout({ view: enlarged ? "map" : "page", ...(enlarged && matchMedia("(max-width: 820px)").matches ? { drawer: false } : {}) });
    if (!enlarged) get("map-frame").scrollIntoView({ block: "nearest" });
    get("world-map").focus({ preventScroll: true });
  });
  get("panel-toggle").addEventListener("click", () => {
    flightFold = false;
    setLayout({ drawer: get("dispatch-panel").dataset.collapsed === "true" });
  });
  get("places-toggle").addEventListener("click", () => setLayout({ list: !layout.list }));
  get("route-toggle").addEventListener("click", () => setLayout({ route: !layout.route }));
  get("map-overlays").addEventListener("click", () => setLayout({ overlays: !layout.overlays }));
  get("map-pins").addEventListener("click", () => setLayout({ pins: !layout.pins }));
  get("dispute-mode").addEventListener("change", event => setLayout({ disputes: event.target.value }));
  get("search").addEventListener("input", () => {
    if (!layout.list && get("search").value.trim()) setLayout({ list: true });
  });
  get("rank-jump").addEventListener("submit", event => {
    event.preventDefault();
    jumpToRank(Number(get("rank-input").value));
  });
  get("rank-prev").addEventListener("click", () => stepRank(-1));
  get("rank-next").addEventListener("click", () => stepRank(1));
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || layout.view !== "map" || document.querySelector("dialog[open]")) return;
    setLayout({ view: "page" });
  });
  applyLayout();
  const syncCalm = () => map.setCalm(reduceMotion());
  syncCalm();
  motion.addEventListener("change", syncCalm);
  systemMotion.addEventListener("change", syncCalm);

  const preview = new URLSearchParams(location.search).get("show");
  const rainPreview = preview === "gift-rain";
  if (preview === "world-route") {
    const amounts = { "410": 100000, "798": 3632, "768": 10000 };
    orders = places.filter(({ id }) => amounts[id]).map(({ id, target }) => ({ id, target, amount: amounts[id], sent: 0 }));
  }
  orderPlaces();
  select(rainPreview ? "410" : state.place.id);
  scrollToSelected();
  setAmount(rainPreview ? 100000 : orders[0]?.amount ?? nextMilestone(0, state.place.target)?.amount);
  return () => {
    const receipt = ledger.receipt;
    const arrival = receipt?.arrival;
    const place = places.find(item => item.id === arrival?.areaId);
    if (!place) { get("world-map").focus({ preventScroll: true }); return; }
    select(place.id, true);
    if (arrival.amount > 0) animateDelivery(place, arrival.amount, arrival.sent - arrival.amount, false, receipt);
    else finishReceipt(place, 0, null, receipt.gifts);
  };
}

async function openLedger() {
  if (new URLSearchParams(location.search).has("practice")) return { practice: true };
  try {
    const { openWallet } = await import("../../web/gift-wallet.mjs");
    const wallet = await openWallet();
    const runId = new URLSearchParams(location.search).get("run");
    const [summary, sent, receipt] = await Promise.all([wallet.summary(), wallet.deliveries("child"),
      runId ? wallet.songReceipt(runId) : null]);
    const { growth } = await import("../../web/santa-gym-core.mjs");
    return { wallet, summary, sent, receipt, reindeerTier: growth("reindeer", summary.reindeerExp).tier };
  } catch (error) {
    console.error(error);
    return { practice: true, failed: true };
  }
}

try {
  const [response, { createDeliveryMap }, ledger] = await Promise.all([
    fetch("./examples.json"), import("./dispatch-map.mjs"), openLedger(),
  ]);
  if (!response.ok) throw new Error("World delivery examples are unavailable.");
  const fixture = await response.json();
  const banner = get("ledger-banner");
  banner.hidden = !ledger.practice;
  banner.textContent = ledger.failed ? "이 브라우저에 배달 기록을 저장할 수 없어 연습 모드로 열었어요. 새로고침하면 이번 기록이 사라져요."
    : "연습 모드에서는 배달 기록을 저장하지 않아요.";
  if (ledger.practice) get("preview-note").textContent = "연습 모드 · 237개 지역에 보낼 수 있어요. 새로고침하면 연습 기록이 사라져요.";
  const enterMap = setup(fixture, createDeliveryMap, ledger);
  get("load-status").hidden = true;
  get("atlas").hidden = false;
  const notice = get("map-notice");
  notice.addEventListener("close", enterMap, { once: true });
  notice.showModal();
} catch (error) {
  console.error(error);
  get("load-status").textContent = "세계지도를 불러오지 못했어요. 페이지를 새로고침해 주세요.";
}
