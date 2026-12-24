// 공통 로그인창: 놀스토리의 로그인 화면을 지금 화면 위에 띄웁니다. 비밀번호와 계정 정보는 그 안에서만 다루고 이 페이지로 오지 않습니다.
// 창이 열리지 않으면(차단, 연결 문제) 예전처럼 놀스토리 로그인 페이지로 갑니다. 놀퀴즈 홈의 src/knol-login.js 와 같은 파일입니다.
const root = globalThis;
const LOAD_MS = 12000;
const READY_AFTER_LOAD_MS = 5000;
let current = null;

// story: 놀스토리 주소, from: 돌아올 서비스 이름, onClose(changed): 로그인·로그아웃·이름이 바뀌었으면 changed 가 true
export function openLogin({ story, from, onClose }) {
  if (current) return;
  const doc = root.document;
  const origin = new URL(story).origin;
  const full = `${origin}/login${from === 'santa' ? '?from=santa' : ''}`;
  const dialog = doc.createElement('dialog');
  if (typeof dialog.showModal !== 'function') { root.location.assign(full); return; }
  dialog.setAttribute('aria-label', '로그인');
  dialog.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:rgba(24,20,12,.45);color-scheme:light';
  const wait = doc.createElement('div');
  wait.style.cssText = 'position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;padding:20px;color:#fff;font-size:17px;font-weight:700;text-align:center;word-break:keep-all';
  const text = doc.createElement('p');
  text.setAttribute('role', 'status');
  text.style.margin = '0';
  text.textContent = '로그인창을 여는 중이에요';
  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.textContent = '닫기';
  cancel.style.cssText = 'min-width:88px;min-height:44px;padding:0 18px;border:0;border-radius:999px;background:#fff;color:#1b1a17;font:inherit;font-size:15px;cursor:pointer';
  wait.append(text, cancel);
  const frame = doc.createElement('iframe');
  frame.title = '로그인';
  // 보이기 전에는 초점을 받지 않습니다. 색 구성이 같아야 창 바깥이 비쳐 보입니다.
  frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;visibility:hidden;color-scheme:light';
  frame.src = `${origin}/login?window=1&from=${from === 'santa' ? 'santa' : 'knolquiz'}`;
  dialog.append(wait, frame);

  const page = doc.documentElement;
  const before = page.style.overflow;
  let done = false;
  let timer = 0;
  const close = (changed) => {
    if (done) return;
    done = true;
    current = null;
    root.clearTimeout(timer);
    root.removeEventListener('message', hear);
    page.style.overflow = before;
    if (dialog.open) dialog.close();
    dialog.remove();
    if (onClose) onClose(changed);
  };
  const leave = () => { close(false); root.location.assign(full); };
  function hear(event) {
    if (event.origin !== origin || event.source !== frame.contentWindow) return;
    const said = event.data;
    if (!said || said.type !== 'knol-login-window') return;
    if (said.event === 'ready') {
      root.clearTimeout(timer);
      wait.remove();
      dialog.style.background = 'transparent';
      frame.style.visibility = 'visible';
      frame.focus();
    } else if (said.event === 'close') close(said.changed === true);
  }
  root.addEventListener('message', hear);
  cancel.addEventListener('click', () => close(false));
  // 창 밖에서 Esc 를 눌러 닫았을 때는 그 안에서 바뀐 것이 있는지 알 수 없어 다시 확인하게 합니다.
  dialog.addEventListener('close', () => close(true));
  frame.addEventListener('load', () => {
    if (done || !wait.isConnected) return;
    root.clearTimeout(timer);
    timer = root.setTimeout(leave, READY_AFTER_LOAD_MS);
  });
  timer = root.setTimeout(leave, LOAD_MS);
  current = dialog;
  page.style.overflow = 'hidden';
  doc.body.append(dialog);
  dialog.showModal();
  cancel.focus();
}
