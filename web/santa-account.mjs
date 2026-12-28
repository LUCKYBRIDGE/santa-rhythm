// Which wallet this page uses, and who is signed in (planning/world/account.md).
// Accounts belong to 놀스토리: this file asks its server, never shows a password field and never sees the account id.
import { createIndexedDbStore, createWallet, DB_NAME } from "./gift-wallet.mjs";
import { summarize } from "./gift-wallet-core.mjs";
import { openLogin } from "./knol-login.mjs";
import { clearStore, createSync, readStore, recordOf, uploadRecord } from "./santa-sync.mjs";

const MARK = "santa-account-v1";
const ASKED = "santa-account-asked-v1";
const ENDED = "santa-account-ended-v1";
const LATE = "santa-class-late-v1";
const NEXT = "santa-after-login-v1";
const ELSEWHERE_SEEN = "santa-signed-out-seen-v1";
const STORY = "https://story.knolquiz.com";
const RETRY_MS = [5_000, 15_000, 60_000, 180_000];

// Local checks may point at a local account server; every other address always uses the real one.
function storyOrigin() {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) return STORY;
  const local = read(localStorage, "santa-account-origin");
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(local ?? "") ? local : null;
}
const read = (storage, key) => { try { return storage.getItem(key); } catch { return null; } };
const write = (storage, key, value) => { try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); } catch { /* storage blocked: stay on this browser's wallet */ } };
const parsed = text => { try { return JSON.parse(text ?? "null"); } catch { return null; } };

export const accountLink = () => { const origin = storyOrigin(); return origin && origin + "/login?from=santa"; };
// The shared sign-in window over this page (놀스토리 shows it, so no password is ever typed here). Kakao and Google leave
// for their own page and come back; a modified click still opens the plain sign-in page.
export function openAccount(event, onChanged = () => location.reload()) {
  const story = storyOrigin();
  if (!story || event?.ctrlKey || event?.metaKey || event?.shiftKey) return;
  event?.preventDefault();
  openLogin({ story, from: "santa", onClose: changed => { if (changed) onChanged(); } });
}
export const studentLink = () => { const origin = storyOrigin(); return origin && origin + "/student"; };
export const KNOLQUIZ_MY = "https://knolquiz.com/my";
// Teachers manage their class and its student accounts in 놀스토리.
export const teacherLink = tab => { const origin = storyOrigin(); return origin && origin + "/teacher" + (tab ? "?tab=" + tab : ""); };
// Whoever leaves the class page to sign in comes back to it, not only to the lobby.
export const returnToClass = () => write(sessionStorage, NEXT, String(Date.now()));
export function takeClassReturn() {
  const at = Number(read(sessionStorage, NEXT) ?? 0);
  write(sessionStorage, NEXT, null);
  return at > 0 && Date.now() - at < 30 * 60_000;
}
export const accountDatabase = playerId => DB_NAME + "-" + playerId;
function activeMark() {
  const mark = parsed(read(localStorage, MARK));
  return mark && /^[a-f0-9]{32}$/.test(mark.playerId) ? mark : null;
}

async function call(path, { body, player, timeout = 15_000 } = {}) {
  const origin = storyOrigin();
  if (!origin) throw Object.assign(new Error("ACCOUNT_OFF"), { code: "ACCOUNT_OFF" });
  let response;
  let answer;
  try {
    response = await fetch(origin + "/api/v1/santa" + path, {
      method: body === undefined ? "GET" : "POST", credentials: "include", cache: "no-store", signal: AbortSignal.timeout(timeout),
      headers: { Accept: "application/json; santa=2", ...(player ? { "X-Santa-Player": player } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    answer = await response.json();
  } catch {
    throw Object.assign(new Error("OFFLINE"), { code: "OFFLINE" });
  }
  if (answer?.success) return answer.data;
  throw Object.assign(new Error("ACCOUNT"), { code: answer?.error?.code ?? "OFFLINE", retryAfter: Number(response.headers.get("retry-after")) || 0 });
}
const apiFor = player => (path, body) => call(path, { body, player });
// A whole class connects in the same minute: a turned-away request was not processed, so ask again a few times first.
const patientApi = player => async (path, body) => {
  for (let tries = 0; ; tries += 1) {
    try { return await call(path, { body, player }); } catch (error) {
      if (!["SERVER_BUSY", "RATE_LIMITED"].includes(error.code) || tries === 4) throw error;
      await new Promise(resolve => setTimeout(resolve, (1_000 + Math.random() * 3_000) * (tries + 1)));
    }
  }
};

// Match only a confirmed session. Never put account identifiers or class rosters in public files.
const deliveryNotices = new Set([
  "45dd741d6693908e2dc8db8ce7a536a9ded2dce19ff268c45291ed9249296bf7",
  "d7b542e45efe21324ecd232db4b6d7621a67797d1f7f59c33308f61b5d9cea40",
]);

async function warnOnDelivery(now) {
  if (!now?.signedIn || now.role !== "student" || !now.playerId) return;
  const data = new TextEncoder().encode("delivery-fair-v1:" + now.playerId);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const digest = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
  const key = "santa-warning-" + digest;
  if (!deliveryNotices.has(digest) || read(localStorage, key)) return;
  window.alert("⚠️ 선물배달 경고\n빠른 배속으로 반복해서 연주한 기록이 확인되어 학급에서 보낸 선물과 산타·순록 레벨을 기존의 1/3로 조정했어요.\n앞으로는 음표에 맞춰 눌러 주세요. 배속 보상은 연주 시간에 맞춰 계산해요.");
  write(localStorage, key, "1");
}

let session;
// { signedIn, playerId, role, name, studentNumber, wallet } or { signedIn: false, replacedAt? }. Rejects when the account server is off or unreachable.
export function checkSession({ fresh = false, timeout = 4_000 } = {}) {
  if (fresh || !session) {
    session = call("/session", { timeout });
    session.then(warnOnDelivery).catch(() => {});
  }
  return session;
}

// 학생은 한 기기: a newer sign-in on another device ended this one's. The server then says when, and the page says why once.
export const ELSEWHERE = { title: "다른 기기에서 로그인해서 여기서는 로그아웃됐어요", detail: "내가 로그인한 게 아니면 선생님께 알려 주세요" };
export const signedOutElsewhere = now => now?.signedIn === false && Number.isSafeInteger(now.replacedAt) && now.replacedAt > Number(read(globalThis.localStorage, ELSEWHERE_SEEN) ?? 0);
export const dismissElsewhere = now => write(globalThis.localStorage, ELSEWHERE_SEEN, String(now.replacedAt));

export function playerLabel({ role, name, studentNumber }) {
  if (role === "student") return studentNumber ? studentNumber + "번 학생" : "학생";
  return name || (role === "teacher" ? "선생님" : "내 계정");
}

// The state the lobby shows: signed-out | off | saved | saving | waiting | ended | refused.
let state = { status: "signed-out", dropped: 0 };
const watchers = new Set();
function setState(change) {
  state = { ...state, ...change };
  watchers.forEach(watcher => watcher(state));
}
export const accountState = () => state;
export function watchAccount(watcher) {
  watchers.add(watcher);
  watcher(state);
  return () => watchers.delete(watcher);
}

// Stop using the account wallet here. What it could not send stays in its own database for the next sign-in.
function leave(mark) {
  write(localStorage, MARK, null);
  write(sessionStorage, ENDED, playerLabel(mark));
}
export function takeEndedNotice() {
  const label = read(sessionStorage, ENDED);
  write(sessionStorage, ENDED, null);
  return label;
}

// Class rounds that were saved after the teacher had closed the class. Told once, on the class page.
export function takeLateRounds() {
  const count = Number(read(sessionStorage, LATE) ?? 0);
  write(sessionStorage, LATE, null);
  return count;
}

// 학급 모드: what the class map shows, and what the teacher can do. Rejects with { code }.
async function classCall(path, body) {
  const now = await checkSession();
  if (!now.signedIn) throw Object.assign(new Error("SESSION_REQUIRED"), { code: "SESSION_REQUIRED" });
  return call(path, { body, player: now.playerId });
}
// 운영 현황: counts for the operators of 놀스토리. Anyone else gets ADMIN_ONLY.
export const adminView = () => classCall("/admin");
export const classView = () => classCall("/class");
export const openClass = minutes => classCall("/class/open", { minutes });
export const closeClass = () => classCall("/class/close", {});
export const resetClass = () => classCall("/class/reset", {});

let syncNow = async () => {};
export const saveNow = () => syncNow();

// Browser entry for gift-wallet.mjs openWallet().
export async function openActiveWallet() {
  const mark = activeMark();
  if (!mark) return createWallet(await createIndexedDbStore());
  let head;
  try {
    const now = await checkSession();
    if (!now.signedIn || now.playerId !== mark.playerId || !now.wallet) {
      leave(mark);
      return createWallet(await createIndexedDbStore());
    }
    head = now.wallet;
    write(localStorage, MARK, JSON.stringify({ playerId: now.playerId, role: now.role, name: now.name, studentNumber: now.studentNumber }));
  } catch { /* offline or the server is resting: keep playing in the account's wallet and send later */ }
  return openAccountWallet(mark, head);
}

async function openAccountWallet(mark, head) {
  const name = accountDatabase(mark.playerId);
  const store = await createIndexedDbStore(indexedDB, name);
  const wallet = createWallet(store, typeof BroadcastChannel === "function" ? { channel: new BroadcastChannel(name) } : {});
  const sync = createSync({ store, api: apiFor(mark.playerId), onAdopted: () => wallet.announce(),
    onLate: count => write(sessionStorage, LATE, String(Number(read(sessionStorage, LATE) ?? 0) + count)) });
  let timer;
  let failures = 0;
  const later = delay => { clearTimeout(timer); timer = setTimeout(syncNow, delay); };
  syncNow = async known => {
    clearTimeout(timer);
    setState({ status: "saving" });
    try {
      const { dropped } = await sync.run(known);
      failures = 0;
      setState({ status: "saved", savedAt: Date.now(), dropped: state.dropped + dropped });
    } catch (error) {
      if (["SESSION_REQUIRED", "PLAYER_CHANGED"].includes(error.code)) return setState({ status: "ended" });
      if (["OPERATION_REFUSED", "WALLET_FULL", "WALLET_NOT_FOUND", "INVALID_REQUEST"].includes(error.code)) {
        console.error("계정에 저장하지 못했어요.", error.code);
        return setState({ status: "refused", code: error.code });
      }
      setState({ status: "waiting" });
      // Spread a class's retries out instead of sending them together.
      const wait = Math.max(error.retryAfter * 1000 || 0, RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]);
      failures += 1;
      later(wait * (1 + Math.random() * 0.5));
    }
  };
  wallet.subscribe(() => { if (!["ended", "refused"].includes(state.status)) later(failures ? RETRY_MS[0] : 800 + Math.random() * 1_200); });
  addEventListener("online", () => later(Math.random() * 3_000));
  // Wait for the first look at the server only when it has news, and never for long.
  const { mark: synced } = await readStore(store);
  const behind = head && (!synced || synced.walletId !== head.walletId || synced.seq < head.seq);
  if (behind) await Promise.race([syncNow(head), new Promise(resolve => setTimeout(resolve, 6_000))]);
  else if (head) syncNow(head);
  else { setState({ status: "waiting" }); later(RETRY_MS[0]); }
  return wallet;
}

// What the lobby should do for a signed-in player who is not using their account wallet on this page yet.
// choice: "account" (just open it), "new" (nothing anywhere), "move" (only this browser has a record), "choose" (both do).
export async function planConnection(now) {
  const store = await createIndexedDbStore();
  const local = await readStore(store);
  const played = local.operations.length > 0;
  const device = local.profile ? summarize(local.profile) : null;
  if (!now.wallet) return { choice: played ? "move" : "new", device };
  const asked = parsed(read(localStorage, ASKED)) ?? [];
  const moved = local.profile?.profileId === now.wallet.profileId; // it was moved, but the page closed before this browser was cleared
  if (!played || moved || asked.includes(now.playerId + "/" + local.profile.profileId)) return { choice: "account", device, moved };
  return { choice: "choose", device, account: { ...now.wallet.summary, updatedAt: now.wallet.updatedAt } };
}

// source: "account" keeps the account's record, "device" moves this browser's record in, "new" starts an empty one.
// `now` is the session the player saw: a record that changed since then is never replaced.
export async function connect(now, source, { moved = false } = {}) {
  const api = patientApi(now.playerId);
  const guest = await createIndexedDbStore();
  const local = await readStore(guest);
  if (source !== "account") {
    const record = source === "device" ? recordOf(local) : recordOf({ operations: [], deliveries: {} });
    if (!record) throw Object.assign(new Error("RECORD_BROKEN"), { code: "RECORD_BROKEN" });
    await uploadRecord(api, record, now.wallet?.walletId ?? null);
  }
  // The player said this browser's record is not the one to use: never ask this player about it again.
  if (source !== "device" && local.operations.length && !moved) {
    const asked = parsed(read(localStorage, ASKED)) ?? [];
    write(localStorage, ASKED, JSON.stringify([...asked, now.playerId + "/" + local.profile.profileId].slice(-60)));
  }
  // Bring the account's record into its own database before switching, so the next page never shows a wrong amount.
  const store = await createIndexedDbStore(indexedDB, accountDatabase(now.playerId));
  await createSync({ store, api }).run();
  if (source === "device" || moved) await clearStore(guest);
  write(localStorage, MARK, JSON.stringify({ playerId: now.playerId, role: now.role, name: now.name, studentNumber: now.studentNumber }));
}

export const usingAccount = () => activeMark();
