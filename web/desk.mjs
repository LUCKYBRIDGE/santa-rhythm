// Reuse the existing class commands without starting the game, wallet sync or the map timer.
import { checkSession, classView, openClass, closeClass } from "./santa-account.mjs";
import { sentRanking, studentGroups } from "./class-mode.mjs";

const story = "https://story.knolquiz.com";
const main = document.querySelector("main");
let busy = false, expires;
function text(tag, content) {
  const el = document.createElement(tag);
  el.textContent = content;
  return el;
}
function button(label, action) {
  const el = text("button", label);
  el.onclick = () => update(action);
  return el;
}
async function update(action) {
  if (busy) return;
  busy = true;
  clearTimeout(expires);
  main.querySelectorAll("button").forEach(el => { el.disabled = true; });
  try {
    const session = await checkSession();
    if (!session.signedIn || session.role !== "teacher") {
      main.textContent = "놀클래스에서 교사 계정을 확인해 주세요.";
      return;
    }
    const view = await action();
    if (!view.joined || !view.teaches) {
      main.textContent = "놀클래스에서 학급과 학생을 먼저 등록해 주세요.";
      return;
    }
    const panel = document.createElement("section");
    const end = view.round?.closesAt;
    const clock = performance.now();
    const remaining = () => Math.max(0, end - view.now - (performance.now() - clock));
    function controls() {
      if (end && remaining() > 0) {
        const time = new Date(end).toLocaleTimeString("ko-KR", {hour:"numeric", minute:"2-digit"});
        panel.replaceChildren(text("h1", "학급 시간 · " + time + "까지"),
          button("10분 더 열기", () => openClass(Math.min(60, 10 + Math.round(remaining()/60000)))),
          button("지금 닫기", closeClass));
        expires = setTimeout(controls, Math.ceil(remaining()) + 10);
      } else {
        panel.replaceChildren(text("h1", "학급 시간 열기"), ...[10,20,30,40].map(n => button(n+"분", () => openClass(n))));
      }
    }
    controls();
    const summary = document.createElement("section");
    const ranking = document.createElement("ul");
    const groups = studentGroups(view);
    for (const p of sentRanking(view.players)) {
      const status = groups.here.includes(p.number) ? "함께하는 중" : groups.ready.includes(p.number) ? "준비됨" : "시작 전";
      ranking.append(text("li", (p.rank ? p.rank+"위" : "–")+" · "+p.number+"번 · "+status+" · "+p.sent.toLocaleString("ko-KR")+"개"));
    }
    summary.append(text("h2","우리 반이 보낸 선물 "+view.total.sent.toLocaleString("ko-KR")+"개"),
      text("p","참여 중 "+groups.here.length+"명 · 새로고침하면 현재 기록을 볼 수 있어요."),
      button("현황 새로고침", classView), text("h2","선물 순위"),ranking);
    main.replaceChildren(panel,summary);
  } catch {
    main.replaceChildren(text("p","처리 결과를 확인하지 못했어요. 현황을 다시 확인해 주세요."),button("현황 다시 확인",classView));
  } finally { busy = false; }
}
function openDesk(event) {
  if (parent === window || parent !== top || event.source !== parent || event.origin !== story || event.data !== "knol-desk-open") return;
  removeEventListener("message", openDesk);
  parent.postMessage("knol-desk-ready",story);
  // Nothing is typed here, so 놀클래스 may close without a warning.
  parent.postMessage({type:"knol-desk-draft",draft:false},story);
  main.textContent = "우리 반 기록을 불러오고 있어요.";
  void update(classView);
}
addEventListener("message", openDesk);
