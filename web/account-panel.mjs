// Lobby: the profile button, the account line (only while something is left to do) and its window (planning/world/account.md). Every decision about records is made here by the player.
import { accountLink, accountState, openAccount, checkSession, connect, dismissElsewhere, ELSEWHERE, planConnection, playerLabel, saveNow, signedOutElsewhere, takeClassReturn, takeEndedNotice, usingAccount, watchAccount } from "./santa-account.mjs";
import { formatGifts } from "./gift-wallet.mjs";
import { createProfile } from "./profile-menu.mjs";

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const time = at => new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
const LATER = "santa-account-later-v1";
const later = player => { try { if (player) sessionStorage.setItem(LATER, player); return sessionStorage.getItem(LATER); } catch { return null; } };

const STATUS = {
  saved: "계정에 저장했어요",
  saving: "저장하는 중이에요",
  waiting: "이 기기에 두었어요. 연결되면 저장해요",
  refused: "계정에 저장하지 못했어요",
};
const ERRORS = {
  RECORD_LINKED_ELSEWHERE: "이 기록은 다른 계정에 연결되어 있어요. 새로 시작하거나 그 계정으로 로그인해 주세요.",
  RECORD_BROKEN: "이 기기의 기록은 수량이 맞지 않아 옮길 수 없어요. 기록은 이 기기에 그대로 있어요.",
  OPERATION_REFUSED: "이 기기의 기록은 규칙과 맞지 않아 옮길 수 없어요. 기록은 이 기기에 그대로 있어요.",
  WALLET_FULL: "기록이 너무 많아 계정에 옮길 수 없어요. 기록은 이 기기에 그대로 있어요.",
  WALLET_CHANGED: "그사이 계정 기록이 바뀌었어요. 창을 닫고 다시 확인해 주세요.",
  SESSION_REQUIRED: "로그인이 끝났어요. 다시 로그인해 주세요.",
  PLAYER_CHANGED: "다른 계정으로 로그인되어 있어요. 화면을 새로 고쳐 주세요.",
};
const errorText = code => ERRORS[code] ?? "연결하지 못했어요. 기록은 바뀌지 않았어요. 잠시 뒤 다시 눌러 주세요.";

export async function mountAccount({ bar, dialog, reload = () => location.reload(), onPlayer = () => {}, links }) {
  const show = (title, detail, action, status = "") => {
    const text = el("span", {}, el("b", { textContent: title }), detail);
    text.dataset.status = status;
    bar.classList.remove("is-notice");
    bar.replaceChildren(text, action);
    bar.hidden = false;
  };
  const link = (textContent = "로그인") => el("a", { href: accountLink(), textContent, onclick: openAccount });
  // Signing out is for all three services at once, so it says so.
  const leaveLink = () => el("a", { href: accountLink(), textContent: "로그아웃 · 계정 바꾸기", onclick(event) { dialog.close(); openAccount(event); } });
  const say = (text, error = false) => {
    const line = dialog.querySelector(".msg");
    line.textContent = text;
    line.classList.toggle("error", error);
  };
  const open = (title, text, ...body) => {
    dialog.replaceChildren(el("h2", { id: "account-title", textContent: title }), el("p", { textContent: text }), ...body,
      el("p", { className: "msg", role: "status" }));
    if (!dialog.open) dialog.showModal();
  };
  const closer = (textContent = "닫기", then) => el("button", { type: "button", className: "quiet", textContent, onclick() { dialog.close(); then?.(); } });

  let signedIn;
  // `plan`: signed in, but the record is still this browser's own.
  function showProfile(player, plan) {
    const picker = bar.closest(".picker");
    picker.querySelector(".profile")?.remove();
    const profile = createProfile(player, {
      note: "곡과 펀치의 최고기록은 이 기기에만 있어요.",
      status: () => plan ? "아직 계정에 저장하지 않아요" : STATUS[accountState().status],
      rows({ row, say: tell, close }) {
        const now = accountState();
        const main = (text, action) => { const item = row(text, "", action); item.classList.add("is-main"); return item; };
        return [
          ...(now.dropped ? [el("p", { className: "warn", textContent: `다른 기기에서도 함께 놀아서 선물이 모자란 기록 ${now.dropped}개는 더하지 못했어요.` })] : []),
          ...(plan ? [main("계정에 저장하기", () => { close(); ask(player, plan); })]
            : now.status !== "saved" ? [main("지금 저장하기", async event => {
              const item = event.currentTarget;
              item.disabled = true;
              tell("저장하는 중이에요");
              await saveNow();
              const { status } = accountState();
              item.disabled = false;
              if (status === "saved") item.remove();
              tell(STATUS[status] ?? "로그인이 끝났어요. 화면을 새로 고쳐 주세요");
            })] : []),
          ...(signedIn?.admin ? [row("운영 현황", "숫자만 봐요", "?admin")] : []),
        ];
      },
    });
    picker.append(profile);
    picker.classList.add("has-profile");
  }

  // One choice at a time: buttons stay off while it runs, and nothing changes unless the whole move succeeds.
  function choice(now, plan, label, source, className = "") {
    return el("button", { type: "button", textContent: label, className, async onclick() {
      const buttons = dialog.querySelectorAll("button");
      buttons.forEach(button => { button.disabled = true; });
      say("계정과 맞추는 중이에요. 이 화면을 닫지 마세요.");
      try {
        await connect(now, source, plan);
        if (!usingAccount()) throw Object.assign(new Error("STORAGE"), { code: "STORAGE" });
        reload();
      } catch (error) {
        console.error(error);
        say(errorText(error.code), true);
        buttons.forEach(button => { button.disabled = false; });
      }
    } });
  }
  function table(device, account) {
    const rows = [["모은 선물", "owned"], ["보낼 선물", "ready"], ["보낸 선물", "dispatched"], ["완료한 지역", "completedChild"]];
    const cell = (tag, textContent) => el(tag, { textContent });
    return el("table", {}, el("thead", {}, el("tr", {}, cell("th", ""), cell("th", "계정 기록"), cell("th", "이 기기 기록"))),
      el("tbody", {}, ...rows.map(([name, key]) => el("tr", {}, cell("th", name), ...[account, device].map(side =>
        cell("td", key === "completedChild" ? side[key] + "곳" : formatGifts(side[key])))))));
  }
  function ask(now, plan) {
    const label = playerLabel(now);
    const notNow = el("div", { className: "choices" }, closer("나중에 하기", () => { later(now.playerId); waitingLine(now, plan); }), leaveLink());
    if (plan.choice === "new") {
      open(label + " 계정에 저장할까요?", "선물과 성장, 세계지도 기록을 계정에 저장해요. 다른 기기에서 로그인해도 이어서 할 수 있어요.",
        el("div", { className: "choices" }, choice(now, plan, "계정에 저장하며 시작하기", "new", "main")), notNow);
    } else if (plan.choice === "move") {
      open("이 기기의 기록이 내 기록인가요?", `모은 선물 ${formatGifts(plan.device.owned)}개, 보낸 선물 ${formatGifts(plan.device.dispatched)}개가 이 기기에 있어요. ${label} 계정으로 옮기면 이 기기의 기록은 처음 상태로 돌아가요.`,
        el("div", { className: "choices" }, choice(now, plan, "내 기록이에요. 계정으로 옮기기", "device", "main"),
          choice(now, plan, "내 기록이 아니에요. 새로 시작하기", "new")), notNow);
    } else {
      open("어느 기록으로 할까요?", `${label} 계정과 이 기기에 기록이 하나씩 있어요. 두 기록은 합칠 수 없어요.`, table(plan.device, plan.account),
        el("p", { textContent: `계정 기록은 ${time(plan.account.updatedAt)}에 마지막으로 저장했어요. 계정 기록을 고르면 이 기기 기록도 로그아웃했을 때 쓰는 기록으로 남아요.` }),
        el("div", { className: "choices" }, choice(now, plan, "계정 기록으로 하기", "account", "main"),
          el("button", { type: "button", className: "danger", textContent: "이 기기 기록으로 바꾸기", onclick: () => confirmReplace(now, plan) })), notNow);
    }
  }
  function confirmReplace(now, plan) {
    open("계정 기록을 지우고 바꿀까요?", "이 기기 기록이 계정으로 옮겨 가요.", table(plan.device, plan.account),
      el("p", { className: "warn", textContent: "지금 계정에 있는 기록은 지워지고 되돌릴 수 없어요." }),
      el("div", { className: "choices" }, choice(now, plan, "계정 기록을 지우고 바꾸기", "device", "danger"),
        el("button", { type: "button", textContent: "다시 고르기", onclick: () => ask(now, plan) })));
  }
  // A teacher comes to run the class: saving waits in the profile menu. A student sees the button that starts it.
  const waitingLine = (now, plan) => {
    showProfile(now, plan);
    if (now.role === "teacher") { bar.hidden = true; return; }
    show("아직 계정에 저장하지 않아요", "저장하면 다른 기기에서도 이어서 해요", el("button", { type: "button", textContent: "저장하기", onclick: () => ask(now, plan) }));
  };

  // The browser's back button after signing in shows the kept page from before: look again.
  addEventListener("pageshow", event => { if (event.persisted && navigator.onLine) reload(); });
  if (usingAccount()) {
    if (takeClassReturn()) return location.replace("?class");
    checkSession().then(now => { if (now.signedIn) { signedIn = now; onPlayer(now); } }).catch(() => {});
    const mark = usingAccount();
    let told = 0;
    showProfile(mark);
    watchAccount(({ status, dropped }) => {
      // The sign-in ended while this page was open: reopen on this browser's own wallet.
      if (status === "ended") return reload();
      // The line speaks only when the record is not safe in the account yet; otherwise the profile menu tells it.
      if (status === "waiting" || status === "refused") show(playerLabel(mark), STATUS[status], el("button", { type: "button", className: "quiet", textContent: "다시 저장", onclick: () => saveNow() }), status);
      else if (dropped > told) show(playerLabel(mark), `다른 기기와 겹쳐 기록 ${dropped}개를 더하지 못했어요`, el("button", { type: "button", className: "quiet", textContent: "닫기", onclick() { told = dropped; bar.hidden = true; } }), "waiting");
      else bar.hidden = true;
    });
    return;
  }
  let now;
  try { now = await checkSession(); } catch { bar.hidden = true; return; } // accounts are off or unreachable: the game is as before
  // Guests see both pages; a teacher or a student has the class tile instead.
  if (links) links.hidden = now.signedIn;
  if (!now.signedIn) {
    // Signing in may finish in another tab. Coming back to this one is enough to go on.
    let asked = Date.now();
    document.addEventListener("visibilitychange", async () => {
      if (document.hidden || Date.now() - asked < 5_000) return;
      asked = Date.now();
      const again = await checkSession({ fresh: true }).catch(() => null);
      if (again?.signedIn) reload();
    });
    const ended = takeEndedNotice();
    // An ordinary 놀스토리 account plays like a guest here. What it saved before stays in the account.
    if (now.member) return show("선생님과 학생만 로그인해요", "선생님은 교사 등록을 하면 기록을 이어서 저장해요", link("교사 등록"));
    const usual = () => ended ? show(ended + " 로그인이 끝났어요", "다시 로그인하면 이어서 할 수 있어요", link())
      : show("로그인하면 기록을 저장해요", "다른 기기에서도 이어서 할 수 있어요", link());
    if (!signedOutElsewhere(now)) return usual();
    show(ELSEWHERE.title, ELSEWHERE.detail, el("span", { className: "both" }, link("다시 로그인"),
      el("button", { type: "button", className: "quiet", textContent: "닫기", ariaLabel: "로그아웃 안내 닫기", onclick() { dismissElsewhere(now); usual(); bar.querySelector("a").focus(); } })));
    bar.classList.add("is-notice");
    return;
  }
  if (now.role === "teacher" && takeClassReturn()) return location.replace("?class");
  signedIn = now;
  onPlayer(now);
  const plan = await planConnection(now);
  if (plan.choice === "account") {
    show(playerLabel(now), "계정 기록을 불러오는 중이에요", "");
    try {
      await connect(now, "account", plan);
      if (usingAccount()) return reload();
    } catch (error) { console.error(error); }
    return show(playerLabel(now), "계정 기록을 불러오지 못했어요", el("button", { type: "button", textContent: "다시", onclick: reload }), "waiting");
  }
  waitingLine(now, plan);
  // No window stands in a teacher's way.
  if (later() !== now.playerId && now.role !== "teacher") ask(now, plan);
}
