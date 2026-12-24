// `?class`: 우리 반 함께 모으기 (planning/world/account.md). One page for the students and the teacher's big screen.
import { accountLink, checkSession, classView, closeClass, openClass, playerLabel, resetClass, returnToClass, saveNow, takeLateRounds, teacherLink, usingAccount } from "./santa-account.mjs";
import { leftText, newFlights, sentRanking, studentGroups } from "./class-mode.mjs";
import { growth } from "./santa-gym-core.mjs";
import { SONG_LIMITS } from "./gift-wallet-core.mjs";
import { formatGifts, shortGifts } from "./gift-wallet.mjs";
import { createClassMap } from "../world/map/class-map.mjs";

const POLL_MS = 10_000;
const SHOWN = "santa-class-shown-v1";
const LEAST_SONG = Math.min(...Object.values(SONG_LIMITS)) * 10_000;
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const memory = {
  get() { try { return JSON.parse(sessionStorage.getItem(SHOWN) ?? "null"); } catch { return null; } },
  set(value) { try { sessionStorage.setItem(SHOWN, JSON.stringify(value)); } catch { /* the count simply starts at the total */ } },
};
export async function mountClass(root, { wallet }) {
  const back = el("a", { className: "back", href: "./", textContent: "‹ 첫 화면" });
  const title = el("h1", { textContent: "우리 반 함께 모으기" });
  const state = el("p", { className: "class-state", role: "status" });
  const total = el("p", { className: "class-total" });
  const maps = el("section", { ariaLabel: "선물을 받은 어린이" });
  const actions = el("section", { className: "class-actions" });
  const friends = el("ul", { className: "class-friends", ariaLabel: "함께한 친구" });
  const ranking = el("section", { className: "class-ranking", hidden: true });
  const note = el("p", { className: "class-note", role: "status" });
  const dialog = el("dialog", { className: "backup class-manage", ariaLabel: "학급 관리" });
  root.replaceChildren(el("header", {}, back, title, state), maps, total, actions, note, friends, ranking, dialog);
  let stopped = false;
  // The page has nothing more to show: say why, with the one button that helps.
  const stop = (text, ...next) => {
    stopped = true;
    maps.remove(); total.remove(); friends.remove(); ranking.remove();
    state.textContent = "";
    note.textContent = text;
    note.after(actions);
    actions.replaceChildren(...next);
    dialog.close();
  };
  const away = (text, href, detail = "") => el("a", { className: "main", href, onclick: returnToClass }, el("b", { textContent: text }), ...(detail ? [el("small", { textContent: detail })] : []));
  const signIn = () => away("로그인", accountLink(), "끝나면 이 화면으로 돌아와요");
  const toStory = (text, tab) => el("a", { className: "main", href: teacherLink(tab) }, el("b", { textContent: text }));

  let now;
  try { now = await checkSession(); } catch { return stop("지금은 연결할 수 없어요. 잠시 뒤 다시 열어 주세요."); }
  if (!now.signedIn) return stop("선생님이나 학급 학생 계정으로 로그인하면 함께할 수 있어요.", signIn());
  if (now.role === "student" && !usingAccount()) return stop("먼저 내 기록을 계정에 저장해 주세요. 첫 화면에서 ‘저장하기’를 누르면 돼요.", away("첫 화면에서 저장하기", "./", "저장하면 이 화면으로 돌아와요"));
  if (now.role === "student") await Promise.race([saveNow(), new Promise(resolve => setTimeout(resolve, 5_000))]);

  let view;
  let map;
  let timer;
  let skew = 0;
  let mine = null;
  let busy = false;
  let failed = 0;
  let drawn = "";

  function renderFriends() {
    const key = JSON.stringify(view.players.map(({ number, santa, here }) => [number, santa, here]));
    if (key === drawn) return;
    drawn = key;
    friends.replaceChildren(...view.players.map(player => el("li", { className: (player.here ? "here" : "") + (player.mine ? " mine" : "") },
      el("img", { src: `web/gym/santa-t${player.santa}-a.webp`, alt: "", loading: "lazy" }),
      el("span", { textContent: player.mine ? "나" : player.number + "번" }))));
  }
  let ranked = "";
  function renderRanking() {
    const list = sentRanking(view.players);
    const key = JSON.stringify(list.map(({ rank, number, sent, santa }) => [rank, number, sent, santa]));
    if (key === ranked) return;
    ranked = key;
    ranking.hidden = !list.length;
    ranking.replaceChildren(el("h2", { textContent: "선물 보낸 순위" }), el("ul", {}, ...list.map(player =>
      el("li", { className: (player.rank <= 3 ? "top" : "") + (player.mine ? " mine" : "") }, el("b", { textContent: player.rank + "위" }),
        el("img", { src: `web/gym/santa-t${player.santa}-a.webp`, alt: "", loading: "lazy" }),
        el("span", { textContent: player.number + "번" + (player.mine ? " (나)" : "") }), el("span", { className: "sent", textContent: formatGifts(player.sent) + "개" })))));
  }
  function button(text, detail, onclick, className = "") {
    return el("button", { type: "button", className, onclick }, el("b", { textContent: text }), ...(detail ? [el("small", { textContent: detail })] : []));
  }
  function link(text, detail, href, className = "") {
    return el("a", { className, href }, el("b", { textContent: text }), el("small", { textContent: detail }));
  }
  async function change(task) {
    if (busy) return;
    busy = true;
    actions.querySelectorAll("button").forEach(item => { item.disabled = true; });
    note.textContent = "";
    try { accept(await task()); return true; } catch (error) {
      console.error(error);
      if (!signedOut(error)) note.textContent = "바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요.";
      return false;
    } finally { busy = false; if (!stopped) renderActions(); }
  }
  function signedOut(error) {
    if (error.code === "PLAYER_CHANGED") location.reload();
    else if (error.code === "SESSION_REQUIRED") stop("로그인이 끝났어요. 다시 로그인하면 이어서 할 수 있어요.", signIn());
    else return false;
    return true;
  }
  // 학급 관리: who is ready, by number only, because this window opens on the classroom's big screen.
  const listKey = () => JSON.stringify([studentGroups(view), Boolean(view.round), Boolean(view.total.sent || view.total.collected)]);
  function renderManage() {
    dialog.dataset.list = listKey();
    const groups = studentGroups(view);
    const row = (name, numbers) => numbers.length ? [el("dt", { textContent: `${name} ${numbers.length}명` }), el("dd", { textContent: numbers.map(number => number + "번").join(", ") })] : [];
    const open = Boolean(view.round);
    dialog.replaceChildren(el("h2", { textContent: "학급 관리" }),
      groups.all ? el("dl", {}, ...row("이번에 함께한 학생", groups.here), ...row("준비된 학생", groups.ready), ...row("아직 시작하지 않은 학생", groups.missing))
        : el("p", { textContent: "아직 학생이 없어요. 놀스토리에서 학생을 더해 주세요." }),
      ...(groups.missing.length ? [el("p", { textContent: "아직 시작하지 않은 학생은 리듬 산타 첫 화면에서 학급 코드로 로그인하고 저장하기를 눌러야 해요." })] : []),
      el("a", { href: teacherLink("students"), target: "_blank", rel: "noopener", textContent: "학생 계정·비밀번호 관리 (놀스토리)" }),
      el("button", { type: "button", textContent: "우리 반 지도 처음부터 다시 하기", disabled: open || !(view.total.sent || view.total.collected), onclick: askReset }),
      ...(open ? [el("p", { textContent: "지도를 다시 시작하려면 먼저 ‘지금 닫기’를 눌러 주세요." })] : []),
      el("button", { type: "button", className: "quiet", textContent: "닫기", onclick: () => dialog.close() }));
  }
  function askReset() {
    dialog.dataset.list = "";
    const said = el("p", { className: "msg", role: "status" });
    const go = el("button", { type: "button", className: "danger", textContent: "0개부터 다시 시작하기", async onclick() {
      go.disabled = true;
      if (await change(resetClass)) dialog.close();
      else { go.disabled = false; said.textContent = "다시 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요."; }
    } });
    dialog.replaceChildren(el("h2", { textContent: "지도를 처음부터 다시 할까요?" }),
      el("p", { className: "warn", textContent: `우리 반이 보낸 선물 ${view.total.sent.toLocaleString("ko-KR")}개가 0개가 되고 되돌릴 수 없어요.` }),
      el("p", { textContent: "학생마다 모은 선물과 산타·순록의 성장은 그대로예요." }), go,
      el("button", { type: "button", className: "quiet", textContent: "그만두기", onclick: renderManage }), said);
  }
  function renderActions() {
    const open = view.round && view.round.closesAt > Date.now() + skew;
    if (view.teaches) {
      actions.replaceChildren(...(open ? [button("10분 더 열기", "", () => change(() => openClass(Math.min(60, 10 + Math.round((view.round.closesAt - Date.now() - skew) / 60_000)))), "main"),
        button("지금 닫기", "", () => change(closeClass))]
        : [10, 20, 30, 40].map(minutes => button(minutes + "분 열기", "", () => change(() => openClass(minutes)), minutes === 20 ? "main" : ""))));
      if (view.students) actions.append(button("학급 관리", "", () => { renderManage(); dialog.showModal(); }));
      return;
    }
    if (!open) return actions.replaceChildren();
    const ready = mine.owned >= LEAST_SONG;
    const send = link("2 선물 보내기", ready ? "연주하면 바로 지도에 뿌려요" : `모은 선물이 ${shortGifts(LEAST_SONG)}개는 있어야 해요`, "?game=delivery&class=1", ready ? "main" : "off");
    if (!ready) { send.removeAttribute("href"); send.setAttribute("aria-disabled", "true"); }
    actions.replaceChildren(link("1 선물 모으기", `내가 모은 선물 ${shortGifts(mine.owned)}개`, "?game=punch&class=1", ready ? "" : "main"), send);
  }
  function renderState() {
    if (!view || stopped) return;
    const left = view.round ? view.round.closesAt - Date.now() - skew : 0;
    const here = view.players.filter(player => player.here).length;
    if (left > 0) state.textContent = leftText(left) + (here ? ` · ${here}명이 함께하고 있어요` : "");
    else if (view.teaches) state.textContent = "닫혀 있어요. 열면 학생들이 들어올 수 있어요.";
    else state.textContent = "지금은 닫혀 있어요. 선생님이 열면 함께할 수 있어요.";
  }
  let wasOpen = null;
  function accept(next, first = false) {
    const before = view;
    view = next;
    skew = next.now - Date.now();
    const open = Boolean(next.round);
    if (first) {
      map = createClassMap(maps, { targets: next.targets, onNumber: sent => { total.textContent = `우리 반이 보낸 선물 ${sent.toLocaleString("ko-KR")}개`; } });
      const seen = memory.get();
      const start = seen?.player === now.playerId && seen.sent <= next.total.sent ? seen.sent : next.total.sent;
      map.show(start);
      if (start < next.total.sent) {
        // Coming back from a song: the count goes on from the number this player saw last.
        const me = next.players.find(player => player.mine);
        setTimeout(() => map.send(next.total.sent, me ? [{ tier: me.reindeer, label: "나" }] : []), 500);
      }
    } else if (next.total.sent < map.goal) {
      map.show(next.total.sent); // the teacher started over
    } else if (next.total.sent > map.goal) {
      map.send(next.total.sent, newFlights(before.players, next.players));
    }
    memory.set({ player: now.playerId, sent: next.total.sent });
    renderFriends();
    renderRanking();
    // The teacher watches the class arrive: the open list follows, but never replaces the question about starting over.
    if (dialog.open && dialog.dataset.list && dialog.dataset.list !== listKey()) renderManage();
    renderState();
    if (open !== wasOpen || first) { wasOpen = open; if (!busy) renderActions(); }
  }
  async function look() {
    clearTimeout(timer);
    if (stopped) return;
    if (!document.hidden && !busy) {
      try {
        const next = await classView();
        if (!busy) accept(next);
        failed = 0;
        if (note.dataset.kind === "offline") { note.textContent = ""; delete note.dataset.kind; }
      } catch (error) {
        if (signedOut(error)) return;
        failed += 1;
        if (failed > 1) { note.dataset.kind = "offline"; note.textContent = "연결이 끊겼어요. 다시 연결하는 중이에요."; }
      }
    }
    // A class does not ask all at once, and a struggling server gets more room.
    timer = setTimeout(look, POLL_MS * Math.min(6, 1 + failed) * (.85 + Math.random() * .3));
  }

  try { view = await classView(); } catch (error) {
    console.error(error);
    return stop("우리 반 기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.");
  }
  if (!view.joined) {
    if (now.role === "teacher") return stop("놀스토리에서 학급과 학생 계정을 만들면 우리 반 모으기를 열 수 있어요.", toStory("놀스토리에서 학급 만들기"));
    if (now.role === "member") return stop("선생님이라면 놀스토리에서 교사 등록을 하고 학급을 만들어 주세요. 학생이라면 선생님이 만든 학급 계정으로 로그인해 주세요.", away("계정 바꾸기", accountLink()));
    return stop("선생님이 만든 학급의 학생만 함께할 수 있어요.");
  }
  if (now.role === "student") {
    const summary = await wallet.summary();
    mine = summary.class;
    title.after(el("p", { className: "class-me" }, el("img", { src: `web/gym/santa-t${growth("santa", summary.santaExp).tier}-a.webp`, alt: "" }),
      el("span", { textContent: playerLabel(now) })));
  }
  accept(view, true);
  const late = takeLateRounds();
  if (late) note.textContent = `닫힌 뒤에 끝난 ${late}판은 우리 반 지도에 더하지 못했어요. 산타와 순록은 그만큼 자랐어요.`;
  timer = setTimeout(look, POLL_MS);
  setInterval(() => {
    if (stopped) return;
    const before = wasOpen;
    if (view.round && view.round.closesAt <= Date.now() + skew) { view = { ...view, round: null }; wasOpen = false; }
    if (before !== wasOpen && !busy) renderActions();
    renderState();
  }, 1_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
  // Back from a game with the browser's own button: the kept page would still show the gifts from before.
  addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
}

// After a class song: the same maps in the game page, with this player's own sleigh. Resolves when the player goes on.
export async function showClassArrival({ amount, sent, reducedMotion }, { targets, tier }) {
  const go = el("button", { type: "button", className: "main" }, el("b", { textContent: "연주 결과 보기" }));
  const maps = el("section");
  const dialog = el("dialog", { className: "class-arrival" }, el("h1", { textContent: `선물 ${shortGifts(amount)}개를 뿌렸어요!` }), maps, go);
  dialog.setAttribute("aria-label", "우리 반 지도에 선물 도착");
  document.body.append(dialog);
  dialog.showModal();
  const map = createClassMap(maps, { targets });
  map.show(Math.max(0, sent - amount));
  if (reducedMotion) map.show(sent);
  else setTimeout(() => map.send(sent, [{ tier, label: "" }]), 350);
  for (const event of ["keydown", "keyup", "keypress"]) dialog.addEventListener(event, e => e.stopPropagation());
  go.addEventListener("click", () => dialog.close());
  go.focus();
  // The class page goes on counting from here.
  const seen = memory.get();
  if (seen && seen.sent < sent) memory.set({ ...seen, sent });
  await new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
  map.destroy();
  dialog.remove();
}
