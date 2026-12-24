// 저사양·고사양 모드 (planning/game-feel.md, "화면 모드"). The lobby asks before a game starts; every page reads the answer here.
const CHOICE = 'santa-quality';
const CHOPPY = 'santa-quality-choppy';

function read(storage, key) {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}
function write(storage, key, value) {
  try { if (value === null) storage?.removeItem(key); else storage?.setItem(key, value); } catch { /* the choice still holds for this page */ }
}

/** Chromium tells the memory size; Safari and Firefox do not, and a guess there would be a coin toss, so they start high. */
export function guessQuality({ deviceMemory, hardwareConcurrency, connection } = globalThis.navigator ?? {}) {
  if (connection?.saveData) return 'low';
  if (deviceMemory === undefined) return 'high';
  return deviceMemory <= 4 || hardwareConcurrency <= 4 ? 'low' : 'high';
}

export function readQuality({ storage = globalThis.localStorage, device = globalThis.navigator } = {}) {
  const chosen = read(storage, CHOICE);
  return chosen === 'low' || chosen === 'high' ? { mode: chosen, chosen: true } : { mode: guessQuality(device), chosen: false };
}

/** Screen pixels per CSS pixel for a game canvas. The stage is 9:16; its height in pixels is what a frame costs. */
export function canvasDensity(mode, { width, height, native }) {
  const stage = Math.max(1, Math.min(height, width * 16 / 9));
  return Math.min(native, Math.max(0.75, (mode === 'low' ? 960 : 1920) / stage));
}

/** Godot sizes its canvas from devicePixelRatio, so a game page answers that question with the mode's own density. */
export function limitCanvas(mode, page = globalThis) {
  const holder = page.Window?.prototype ?? page;
  const found = Object.getOwnPropertyDescriptor(page, 'devicePixelRatio') ?? Object.getOwnPropertyDescriptor(holder, 'devicePixelRatio');
  const native = () => (found?.get ? found.get.call(page) : found?.value) || 1;
  Object.defineProperty(page, 'devicePixelRatio', { configurable: true,
    get: () => canvasDensity(mode, { width: page.innerWidth, height: page.innerHeight, native: native() }) });
}

/** The game says after each round whether it stuttered. Someone who picked 고사양 themselves is not asked again:
 *  a phone saving power runs every game at 30 frames, and 저사양 would not change that. */
export function noteRound(choppy, mode, storage = globalThis.localStorage) {
  write(storage, CHOPPY, choppy && mode === 'high' && !read(storage, CHOICE) ? '1' : null);
}

/** Two buttons and one line of help, the same wherever a game can be started. */
export function mountQuality(root, { storage = globalThis.localStorage, onChange } = {}) {
  root.innerHTML = '<div class="quality-row" role="group" aria-label="화면 모드">'
    + '<button type="button" data-mode="low"><b>저사양</b><small>가볍고 부드럽게</small></button>'
    + '<button type="button" data-mode="high"><b>고사양</b><small>선명하고 화려하게</small></button></div><p class="quality-tip" role="status" hidden></p>';
  const tip = root.querySelector('.quality-tip');
  const show = () => {
    const { mode } = readQuality({ storage });
    for (const button of root.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    tip.hidden = !(mode === 'high' && read(storage, CHOPPY));
    tip.textContent = '지난 판이 조금 끊겼어요. 저사양으로 하면 더 부드러워요.';
    onChange?.(mode);
  };
  for (const button of root.querySelectorAll('button')) {
    button.addEventListener('click', () => {
      write(storage, CHOICE, button.dataset.mode);
      write(storage, CHOPPY, null);
      show();
    });
  }
  show();
  root.hidden = false;
}
