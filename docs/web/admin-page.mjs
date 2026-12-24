// `?admin`: 운영 현황 (planning/world/account.md). Counts only; who they belong to is never sent.
import { accountLink, adminView, checkSession, KNOLQUIZ_MY, openAccount } from "./santa-account.mjs";

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const whole = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString("ko-KR") : "–";

// What the operator reads, in order. A move that stopped halfway is worth a look only when many pile up.
export const adminRows = view => [
  ["기록을 저장한 계정", whole(view.saved) + "개"],
  ["지난 7일 동안 저장한 계정", whole(view.recent) + "개"],
  ["지금 학급 시간이 열린 학급", whole(view.openClasses) + "개"],
  ["함께 모으기를 해 본 학급", whole(view.classes) + "개"],
  ["학급들이 함께 보낸 선물", whole(view.classSent) + "개"],
  ["계정으로 옮기다 멈춘 기록", whole(view.halfway) + "개"],
];

export async function mountAdmin(root) {
  const header = el("header", {}, el("a", { className: "back", href: "./", textContent: "‹ 첫 화면" }), el("h1", { textContent: "운영 현황" }));
  const stop = (text, ...next) => root.replaceChildren(header, el("section", { className: "class-card class-stop" }, el("p", { role: "status", textContent: text }), ...next));
  const signIn = text => el("a", { className: "main", href: accountLink(), onclick: openAccount }, el("b", { textContent: text }));
  const again = () => el("a", { className: "main", href: "?admin" }, el("b", { textContent: "다시 불러오기" }));
  stop("불러오는 중이에요");
  let view;
  try {
    if (!(await checkSession()).signedIn) return stop("운영자 계정으로 로그인해 주세요.", signIn("로그인"));
    view = await adminView();
  } catch (error) {
    if (error.code === "ADMIN_ONLY") return stop("운영자만 볼 수 있어요.", signIn("계정 바꾸기"));
    if (error.code === "SESSION_REQUIRED") return stop("로그인이 끝났어요. 다시 로그인해 주세요.", signIn("로그인"));
    return stop("지금은 불러올 수 없어요. 잠시 뒤 다시 열어 주세요.", again());
  }
  root.replaceChildren(header, el("section", { className: "class-card class-admin" },
    el("dl", {}, ...adminRows(view).map(([name, value]) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: value })))),
    el("p", { className: "class-hint", textContent: "계정 관리는 놀스토리에서 해요. 여기에는 누구의 기록인지 나오지 않아요." }),
    el("div", { className: "class-tools" }, el("a", { href: "?admin", textContent: "새로 고침" }), el("a", { href: KNOLQUIZ_MY, textContent: "전체 현황 (놀퀴즈)" }))));
}
