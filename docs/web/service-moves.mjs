// 다른 서비스로 가기 (planning/world/account.md): inside the account window only, so no screen gives it room.
// 놀퀴즈 and 놀스토리 open in this tab, on the same role's page.
import { KNOLQUIZ_MY, studentLink, teacherLink } from "./santa-account.mjs";

export function serviceMoves(role) {
  const student = role === "student";
  const page = student ? "학생 페이지" : "교사 페이지";
  const nav = Object.assign(document.createElement("nav"), { className: "moves" });
  nav.setAttribute("aria-label", "다른 서비스로 가기");
  nav.append(...[["놀스토리", "knolstory-mark.svg", student ? studentLink() : teacherLink()], ["놀퀴즈", "knolquiz-mark.svg", KNOLQUIZ_MY]].map(([name, icon, href]) => {
    const label = document.createElement("span");
    label.append(name, Object.assign(document.createElement("small"), { textContent: page }));
    const link = Object.assign(document.createElement("a"), { href });
    link.append(Object.assign(document.createElement("img"), { src: "web/brand/" + icon, alt: "", width: 32, height: 32 }), label);
    return link;
  }));
  return nav;
}
