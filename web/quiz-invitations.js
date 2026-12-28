// Shared student invitation client. No cookies, storage or account details are read by this script.
(() => {
  'use strict';
  if (window.top !== window || window.__knolQuizInvitations) return;
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
  const base = local ? document.currentScript?.dataset.inviteApi : 'https://story.knolquiz.com';
  if (!base || location.protocol === 'file:') return;
  window.__knolQuizInvitations = true;
  const names = {
    'gugudan-2to9.csv': '구구단',
    'average-chance-100.json': '평균과 가능성',
    'net-cube-100.json': '정육면체 전개도',
    'net-cuboid-100.json': '직육면체 전개도',
    'net-mixed-100.json': '전개도 종합',
  };
  let pending,
    timer,
    popup,
    expires,
    dismissed = '',
    failures = 0;
  async function request(action, body, signal) {
    const response = await fetch(new URL('/api/together/' + action, base), {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Object.assign(Error(), { status: response.status });
    return response.json();
  }
  function remove() {
    clearTimeout(expires);
    if (popup) {
      popup.dialog.close();
      popup.host.remove();
      popup = null;
    }
  }
  function render(invitation) {
    remove();
    const { id, bank, href, size, minutes, remaining } = invitation;
    const url = new URL(href);
    if (
      (local ? !['localhost', '127.0.0.1'].includes(url.hostname) : url.protocol !== 'https:') ||
      url.pathname !== '/together/' ||
      !/^\d{6}$/.test(url.searchParams.get('code'))
    )
      return;
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
    dialog{box-sizing:border-box;background:#fff;color:#153352;border:0;border-radius:24px;width:min(410px,92vw);max-height:90dvh;padding:26px;box-shadow:0 18px 65px #0d203d45;font:17px/1.5 system-ui,sans-serif;word-break:keep-all;text-align:left}
    dialog::backdrop{background:#122a49a6}
    small{font-size:14px;font-weight:800;color:#155eb0}
    h2{font-size:24px;line-height:1.35;margin:10px 0 16px}
    strong{display:block;font-size:19px}
    p{font-size:15px;margin:6px 0 20px;color:#425f76}
    footer{display:flex;gap:10px;flex-wrap:wrap}
    a,button{flex:1 0 auto;text-align:center;font:inherit;font-weight:700;cursor:pointer;border:none;border-radius:12px;padding:12px;text-decoration:none}
    button{background:#edf3f9;color:#294967}a{color:#fff;background:#155eb0}
    :focus-visible{outline:3px solid #d47a12;outline-offset:3px}
    </style><dialog aria-labelledby="heading"><small>놀퀴즈 · 함께 플레이</small>
    <h2 id="heading">선생님이 실시간 퀴즈에 초대했어요</h2>
    <strong></strong><p></p><footer><button type="button">거절하기</button>
    <a target="_blank" rel="noopener noreferrer">지금 참여하기</a></footer></dialog>`;
    const dialog = root.querySelector('dialog');
    root.querySelector('strong').textContent = names[bank] || '실시간 퀴즈';
    root.querySelector('p').textContent =
      size + '문항 · 제한 시간 ' + minutes + '분\n현재 화면을 유지하고 새 탭에서 열어요.';
    root.querySelector('p').style.whiteSpace = 'pre-line';
    const join = root.querySelector('a');
    join.href = url.href;
    function dismiss() {
      dismissed = id;
      remove();
      request('decline', { id }, AbortSignal.timeout(5000)).catch(() => {});
    }
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      dismiss();
    });
    root.querySelector('button').onclick = dismiss;
    join.onclick = () => {
      dismissed = id;
      setTimeout(remove, 0);
    };
    document.body.append(host);
    popup = { dialog, host, id };
    dialog.showModal();
    expires = setTimeout(remove, remaining);
  }
  function restart() {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    remove();
    if (!document.hidden) poll('');
  }
  async function poll(seen) {
    if (document.hidden || pending) return;
    const control = (pending = new AbortController());
    const timeout = setTimeout(() => control.abort(), 35000);
    let next = seen,
      delay = 0;
    try {
      const { id } = await request('watch', { seen }, control.signal);
      if (pending !== control) return;
      if (id !== popup?.id) remove();
      if (id && id !== dismissed && !popup) {
        const entry = await request('peek', { id }, control.signal);
        if (pending !== control) return;
        if (entry?.id === id) render(entry);
      }
      next = id;
      failures = 0;
    } catch (e) {
      if (pending !== control) return;
      remove();
      next = '';
      delay = [401, 403, 404].includes(e.status)
        ? 120000
        : Math.min(60000, 2500 * 2 ** Math.min(5, failures++));
    } finally {
      clearTimeout(timeout);
      if (pending === control) {
        pending = null;
        timer = setTimeout(() => poll(next), delay);
      }
    }
  }
  document.addEventListener('visibilitychange', restart);
  window.addEventListener('online', restart);
  window.addEventListener('pagehide', () => {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    remove();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restart();
  });
  restart();
})();
