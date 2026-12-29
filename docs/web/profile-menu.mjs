// 프로필 단추와 메뉴 (planning/world/account.md). The lobby and the class page share it: one round button in the top row,
// and everything about the account — who it is, the page of the role, 서비스 전환, signing out — opens from it.
import { accountLink, KNOLQUIZ_MY, openAccount, playerLabel, studentLink, teacherLink } from "./santa-account.mjs";

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// `rows()` and `status()` are read each time the menu opens, so it always tells the present state.
export function createProfile(player, { rows = () => [], status = () => "", note = "" } = {}) {
  const student = player.role === "student";
  const label = playerLabel(player);
  const letter = student ? String(player.studentNumber ?? "학") : Array.from(label)[0];
  const said = el("small", { role: "status" });
  const say = text => { said.textContent = text; };
  const panel = el("div", { className: "profile-panel", id: "profile-panel", hidden: true });
  const button = el("button", { type: "button", className: "profile-button", onclick: () => toggle(panel.hidden) }, el("span", { textContent: letter }));
  button.setAttribute("aria-label", "프로필 메뉴 · " + label);
  button.setAttribute("aria-controls", panel.id);
  button.setAttribute("aria-expanded", "false");
  const root = el("div", { className: "profile" }, button, panel);

  const service = (name, icon, href, current) => {
    const link = el("a", { href }, el("img", { src: "web/brand/" + icon, alt: "", width: 36, height: 36 }), name);
    if (current) link.setAttribute("aria-current", "true");
    return link;
  };
  const row = (textContent, detail, action) => {
    const inside = [textContent, ...(detail ? [el("small", { textContent: detail })] : [])];
    return typeof action === "string" ? el("a", { className: "profile-row", href: action }, ...inside)
      : el("button", { type: "button", className: "profile-row", onclick: action }, ...inside);
  };
  function draw() {
    say(status() || (student ? "학생 계정" : "교사 계정"));
    const face = el("span", { className: "profile-face", textContent: letter });
    face.setAttribute("aria-hidden", "true");
    const services = el("nav", {}, el("p", { textContent: "서비스 전환" }), el("div", {},
      service("놀퀴즈", "knolquiz-mark.svg", KNOLQUIZ_MY),
      service("놀스토리", "knolstory-mark.svg", student ? studentLink() : teacherLink()),
      service("리듬 산타", "rhythmsanta-mark.webp", "./", true)));
    services.setAttribute("aria-label", "서비스 전환");
    const account = el("a", { className: "profile-row", href: accountLink(), textContent: student ? "로그아웃" : "이름 고치기 · 로그아웃", onclick(event) { toggle(false); openAccount(event); } });
    panel.replaceChildren(el("div", { className: "profile-who" }, face, el("span", {}, el("b", { textContent: label }), said)),
      ...rows({ row, say, close: () => toggle(false) }), row(student ? "학생 페이지" : "교사 페이지", student ? "우리 반 모으기" : "학급 시간", "?class"),
      el("a", { className: "profile-row", href: "https://story.knolquiz.com/class-desk?from=santa", target: "_blank", rel: "noopener noreferrer" },
        student ? "내 학급 · 과제" : "학생 관리 · 접속 QR"),
      el("a", {className:"profile-row", href:"https://profile.knolquiz.com/", target:"_blank", rel:"noopener noreferrer"}, "내 프로필 꾸미기 ↗"),
      services, account, el("p", { className: "profile-note", textContent: "로그아웃은 연결된 서비스에 함께 적용돼요." + (note ? " " + note : "") }));
  }
  function toggle(open) {
    if (open) draw();
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
  }
  document.addEventListener("click", event => { if (!event.composedPath().includes(root)) toggle(false); });
  root.addEventListener("focusout", event => { if (event.relatedTarget && !root.contains(event.relatedTarget)) toggle(false); });
  root.addEventListener("keydown", event => { if (event.key === "Escape" && !panel.hidden) { toggle(false); button.focus(); } });
  return root;
}
