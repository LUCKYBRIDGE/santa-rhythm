// `?class`: 우리 반 함께 모으기 (planning/world/account.md). One page for the students and the teacher's big screen.
import { serviceMoves } from "./service-moves.mjs";
import { accountLink, checkSession, classView, connect, planConnection, closeClass, openAccount, openClass, playerLabel, resetClass, returnToClass, saveNow, takeClassReturn, takeLateRounds, teacherLink, usingAccount } from "./santa-account.mjs";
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
// Three areas: the maps, the class time (with what to press now), and one panel (순위, and 학생 관리 for the teacher).
export async function mountClass(root, { wallet }) {
  const title = el("h1", { textContent: "우리 반 함께 모으기" });
  const header = el("header", {}, el("a", { className: "back", href: "./", textContent: "‹ 첫 화면" }), title);
  const total = el("p", { className: "class-total" });
  const maps = el("div");
  const board = el("section", { className: "class-board", ariaLabel: "우리 반 지도" }, maps);
  const state = el("p", { className: "class-state", role: "status", textContent: "불러오는 중이에요" });
  const hint = el("p", { className: "class-hint" });
  const actions = el("div", { className: "class-actions" });
  const note = el("p", { className: "class-note", role: "status" });
  const time = el("section", { className: "class-card class-time", ariaLabel: "학급 시간" }, state, hint, actions, note);
  const tabs = el("div", { className: "class-tabs" });
  const panel = el("div", { className: "class-panel" });
  const side = el("section", { className: "class-card class-side", hidden: true }, tabs, panel);
  const dialog = el("dialog", { className: "backup", ariaLabel: "지도 처음부터 다시 하기" });
  const layout = el("div", { className: "class-layout" }, time, board, side);
  board.hidden = true;
  root.replaceChildren(header, layout, dialog);

  let stopped = false;
  // The page has nothing more to show: say why, with the one button that helps.
  const stop = (text, ...next) => {
    stopped = true;
    dialog.close();
    layout.replaceWith(el("section", { className: "class-card class-stop" }, el("p", { role: "status", textContent: text }), ...next));
  };
  const away = (text, href, detail = "") => el("a", { className: "main", href, onclick: returnToClass }, el("b", { textContent: text }), ...(detail ? [el("small", { textContent: detail })] : []));
  // Kakao and Google leave this page, so remember it; whoever finishes in the window is still here.
  const account = (text, detail) => {
    const link = away(text, accountLink(), detail);
    link.onclick = event => { returnToClass(); openAccount(event, () => { takeClassReturn(); location.reload(); }); };
    return link;
  };
  // Who is signed in, the other two services, and the way out: a classroom tablet is handed on many times a day.
  const menu = el("dialog", { className: "backup", ariaLabel: "내 계정" });
  const openMenu = () => {
    menu.replaceChildren(el("h2", { textContent: playerLabel(now) }), el("p", { textContent: "로그아웃하면 놀퀴즈·놀스토리·리듬 산타에서 모두 로그아웃돼요." }), serviceMoves(now.role),
      el("button", { type: "button", className: "quiet", textContent: now.role === "student" ? "로그아웃" : "이름 고치기 · 로그아웃", onclick(event) { menu.close(); openAccount(event); } }),
      el("button", { type: "button", className: "quiet", textContent: "닫기", onclick: () => menu.close() }));
    root.append(menu);
    menu.showModal();
  };
  const me = (...label) => {
    const item = el("button", { type: "button", className: "class-me", onclick: openMenu }, ...label);
    item.setAttribute("aria-label", "내 계정 · " + playerLabel(now));
    item.setAttribute("aria-haspopup", "dialog");
    return item;
  };
  // A student who has no record anywhere can start right here; choosing between two records stays on the first page.
  const start = () => {
    const said = el("p", { className: "class-note", role: "status" });
    const go = el("button", { type: "button", className: "main", async onclick() {
      go.disabled = true;
      said.textContent = "계정과 맞추는 중이에요. 이 화면을 닫지 마세요.";
      try { await connect(now, "new", {}); location.reload(); } catch (error) {
        console.error(error);
        said.textContent = "연결하지 못했어요. 잠시 뒤 다시 눌러 주세요.";
        go.disabled = false;
      }
    } }, el("b", { textContent: "저장하고 들어가기" }), el("small", { textContent: "모은 선물이 내 계정에 저장돼요" }));
    header.append(me(playerLabel(now)));
    return stop("우리 반과 함께 모은 선물을 내 계정에 저장해요. 다른 기기에서도 이어서 할 수 있어요.", go, said);
  };
  const signIn = (text = "로그인") => account(text, "끝나면 이 화면으로 돌아와요");

  let now;
  try { now = await checkSession(); } catch { return stop("지금은 연결할 수 없어요. 잠시 뒤 다시 열어 주세요."); }
  if (!now.signedIn) {
    const as = new URLSearchParams(location.search).get("class");
    if (as === "teacher" || as === "student") title.textContent = as === "teacher" ? "교사 페이지" : "학생 페이지";
    if (now.member) return stop("선생님과 학생만 로그인할 수 있어요. 선생님이라면 교사 등록을 해 주세요. 학생이라면 선생님이 만든 학급 계정으로 로그인해 주세요.", signIn("교사 등록 · 계정 바꾸기"));
    return stop(as === "teacher" ? "선생님 계정으로 로그인하면 학급 시간을 열고 우리 반 지도와 순위를 볼 수 있어요."
      : as === "student" ? "선생님이 준 학급 코드로 로그인하면 반 친구들과 선물을 모아 보낼 수 있어요." : "선생님이나 학급 학생 계정으로 로그인하면 함께할 수 있어요.", signIn());
  }
  if (now.role === "student" && !usingAccount()) {
    title.textContent = "학생 페이지";
    const plan = await planConnection(now).catch(() => null);
    if (plan?.choice === "new") return start();
    if (plan?.choice === "account") {
      try { await connect(now, "account", plan); if (usingAccount()) return location.reload(); } catch (error) { console.error(error); }
    }
  }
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
  let tab = "ranking";

  function button(text, onclick, className = "") {
    return el("button", { type: "button", className, onclick }, el("b", { textContent: text }));
  }
  function link(text, detail, href, className = "") {
    return el("a", { className, href }, el("b", { textContent: text }), el("small", { textContent: detail }));
  }
  const face = player => el("img", { src: `web/gym/santa-t${player.santa}-a.webp`, alt: "", loading: "lazy" });
  function signedOut(error) {
    if (error.code === "PLAYER_CHANGED") location.reload();
    else if (error.code === "SESSION_REQUIRED") stop("로그인이 끝났어요. 다시 로그인하면 이어서 할 수 있어요.", signIn());
    else return false;
    return true;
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

  const timeLeft = () => view.round ? view.round.closesAt - Date.now() - skew : 0;
  function renderActions() {
    const open = timeLeft() > 0;
    time.classList.toggle("is-open", open);
    if (view.teaches) {
      hint.textContent = open ? "" : view.total.sent || view.total.collected ? "몇 분 동안 열까요? 지난 기록에 이어서 모아요." : "몇 분 동안 열까요?";
      actions.className = "class-actions " + (open ? "two" : "four");
      actions.replaceChildren(...(open ? [button("10분 더 열기", () => change(() => openClass(Math.min(60, 10 + Math.round(timeLeft() / 60_000)))), "main"), button("지금 닫기", () => change(closeClass))]
        : [10, 20, 30, 40].map(minutes => button(minutes + "분", () => change(() => openClass(minutes)), minutes === 20 ? "main" : ""))));
      return;
    }
    hint.textContent = open ? "" : view.total.sent || view.total.collected ? "선생님이 다시 열면 이어서 할 수 있어요." : "선생님이 열면 함께할 수 있어요.";
    actions.className = "class-actions two";
    if (!open) return actions.replaceChildren();
    const ready = mine.owned >= LEAST_SONG;
    const send = link("2 선물 보내기", ready ? "연주하면 지도에 뿌려요" : `${shortGifts(LEAST_SONG)}개부터 보낼 수 있어요`, "?game=delivery&class=1", ready ? "main" : "off");
    if (!ready) { send.removeAttribute("href"); send.setAttribute("aria-disabled", "true"); }
    actions.replaceChildren(link("1 선물 모으기", `모은 선물 ${shortGifts(mine.owned)}개`, "?game=punch&class=1", ready ? "" : "main"), send);
  }
  function renderState() {
    if (!view || stopped) return;
    const left = timeLeft();
    const here = view.players.filter(player => player.here).length;
    const text = left > 0 ? leftText(left) + (here ? ` · ${here}명 참여` : "") : "지금은 닫혀 있어요";
    if (state.textContent !== text) state.textContent = text;
  }

  function rankingPanel() {
    const list = sentRanking(view.players);
    const me = list.find(player => player.mine);
    if (!list.length) return [el("p", { className: "class-hint", textContent: "아직 학생이 없어요." })];
    return [
      ...(me ? [el("p", { className: "class-mine", textContent: me.rank ? `나는 ${me.rank}위 · ${formatGifts(me.sent)}개 보냈어요` : "아직 보낸 선물이 없어요. 보내면 순위가 나와요." })] : []),
      el("ul", { className: "class-ranking" }, ...list.map(player =>
        el("li", { className: [player.rank ? (player.rank <= 3 ? "top" : "") : "none", player.mine ? "mine" : ""].join(" ").trim() }, el("b", { textContent: player.rank ? player.rank + "위" : "–" }), face(player),
          el("span", { textContent: player.number + "번" + (player.mine ? " (나)" : "") }), el("span", { className: "sent", textContent: formatGifts(player.sent) + "개" })))),
    ];
  }
  // By number only: this panel is on the classroom's big screen.
  function managePanel() {
    const groups = studentGroups(view);
    const kinds = [["here", "함께하는 중"], ["ready", "준비됨"], ["missing", "시작 전"]];
    const kindOf = number => kinds.find(([key]) => groups[key].includes(number));
    const open = timeLeft() > 0;
    const empty = !(view.total.sent || view.total.collected);
    return [
      ...(groups.all ? [
        el("p", { className: "class-legend" }, ...kinds.map(([key, name]) => el("span", { className: key, textContent: `${name} ${groups[key].length}명` }))),
        el("ul", { className: "class-students" }, ...view.students.map(({ number }) => {
          const [key, name] = kindOf(number);
          const item = el("li", { className: key, title: name }, el("span", { textContent: number }));
          item.setAttribute("aria-label", `${number}번 ${name}`);
          return item;
        })),
        ...(groups.missing.length ? [el("p", { className: "class-hint", textContent: "‘시작 전’ 학생은 리듬 산타 첫 화면에서 학급 코드로 로그인하고 저장하기를 누르면 돼요." })] : []),
      ] : [el("p", { className: "class-hint", textContent: "아직 학생이 없어요. 놀스토리에서 학생을 더해 주세요." })]),
      el("div", { className: "class-tools" },
        el("a", { href: teacherLink("students"), target: "_blank", rel: "noopener", textContent: "학생 계정·비밀번호 관리" }),
        el("button", { type: "button", textContent: "지도 처음부터 다시 하기", disabled: open || empty, onclick: askReset }),
        ...(open && !empty ? [el("p", { className: "class-hint", textContent: "지도는 학급 시간을 닫은 뒤에 다시 시작할 수 있어요." })] : [])),
    ];
  }
  function renderPanel() {
    const key = JSON.stringify([tab, tab === "ranking" ? view.players.map(({ number, santa, sent }) => [number, santa, sent]) : [studentGroups(view), timeLeft() > 0, view.total.sent > 0 || view.total.collected > 0]]);
    if (key === drawn) return;
    drawn = key;
    const names = view.students ? [["ranking", "선물 순위"], ["manage", "학생 관리"]] : [];
    if (names.length) {
      const focused = tabs.contains(document.activeElement);
      tabs.replaceChildren(...names.map(([id, name]) => {
        const item = el("button", { type: "button", textContent: name, onclick() { tab = id; renderPanel(); panel.scrollTop = 0; } });
        item.setAttribute("aria-pressed", String(tab === id));
        return item;
      }));
      if (focused) tabs.querySelector("[aria-pressed=true]").focus();
    } else tabs.replaceChildren(el("h2", { textContent: "선물 순위" }));
    const at = panel.scrollTop;
    panel.replaceChildren(...(tab === "manage" ? managePanel() : rankingPanel()));
    panel.scrollTop = at;
  }
  function askReset() {
    const said = el("p", { className: "msg", role: "status" });
    const go = el("button", { type: "button", className: "danger", textContent: "0개부터 다시 시작하기", async onclick() {
      go.disabled = true;
      if (await change(resetClass)) dialog.close();
      else { go.disabled = false; said.textContent = "다시 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요."; }
    } });
    dialog.replaceChildren(el("h2", { textContent: "지도를 처음부터 다시 할까요?" }),
      el("p", { className: "warn", textContent: `우리 반이 보낸 선물 ${formatGifts(view.total.sent)}개와 순위가 지워지고 되돌릴 수 없어요.` }),
      el("p", { textContent: "학생마다 모은 선물과 산타·순록의 성장은 그대로예요." }),
      el("div", { className: "row" }, el("button", { type: "button", textContent: "그만두기", onclick: () => dialog.close() }), go), said);
    dialog.showModal();
  }

  let wasOpen = null;
  function accept(next, first = false) {
    const before = view;
    view = next;
    skew = next.now - Date.now();
    const open = Boolean(next.round);
    if (first) {
      board.hidden = side.hidden = false;
      map = createClassMap(maps, { targets: next.targets, onNumber: sent => { total.replaceChildren(el("span", { textContent: "우리 반이 보낸 선물" }), el("strong", { textContent: formatGifts(sent) + "개" })); } });
      maps.prepend(total);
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
    renderPanel();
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
    if (now.role === "teacher") return stop("놀스토리에서 학급과 학생 계정을 만들면 우리 반 모으기를 열 수 있어요.", el("a", { className: "main", href: teacherLink() }, el("b", { textContent: "놀스토리에서 학급 만들기" })));
    return stop("선생님이 만든 학급의 학생만 함께할 수 있어요.");
  }
  if (now.role === "student") {
    const summary = await wallet.summary();
    mine = summary.class;
    header.append(me(face({ santa: growth("santa", summary.santaExp).tier }), playerLabel(now)));
  } else header.append(me("내 계정"));
  title.prepend(el("small", { textContent: view.teaches ? "교사 페이지" : "학생 페이지" }));
  accept(view, true);
  const late = takeLateRounds();
  if (late) note.textContent = `닫힌 뒤에 끝난 ${late}판은 우리 반 지도에 더하지 못했어요. 산타와 순록은 그만큼 자랐어요.`;
  timer = setTimeout(look, POLL_MS);
  setInterval(() => {
    if (stopped) return;
    const before = wasOpen;
    if (view.round && timeLeft() <= 0) { view = { ...view, round: null }; wasOpen = false; renderPanel(); }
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
