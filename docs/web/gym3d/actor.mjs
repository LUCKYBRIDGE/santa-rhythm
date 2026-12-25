// 산타와 순록의 몸짓. A pose is a plain object of number lists; idles and acts write poses and the actor blends them,
// keeps the feet on the floor, and lets hat, beard, belly, mane and ears trail behind like springs.
import { add, clamp, mix, smooth, unit } from "./shape.mjs";
import { BONES, M, Q } from "./render.mjs";
import * as S from "./santa.mjs";
import * as D from "./reindeer.mjs";

const { sin, cos, PI, abs, max, min } = Math, TAU = PI * 2;
const wave = (t, period, phase = 0) => sin((t / period + phase) * TAU);
const bump = (t, a, b) => t <= a || t >= b ? 0 : sin((t - a) / (b - a) * PI);
/** quick wind-up, overshoot, settle: the shape of every strong move */
const punch = t => t < 0 ? 0 : t < .16 ? -.16 * sin(t / .16 * PI) : t < .34 ? smooth(.16, .34, t) * 1.12 : 1 + .12 * Math.exp(-(t - .34) * 7) * cos((t - .34) * 22);
const rotate = ([x, y, z, w], v) => { const a = [y * v[2] - z * v[1], z * v[0] - x * v[2], x * v[1] - y * v[0]].map(q => q * 2); return [v[0] + w * a[0] + y * a[2] - z * a[1], v[1] + w * a[1] + z * a[0] - x * a[2], v[2] + w * a[2] + x * a[1] - y * a[0]]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const blend = (a, b, w) => { if (w <= 0) return a; const o = {}; for (const k in a) o[k] = a[k].map((v, i) => mix(v, b[k][i], w)); return o; };

class Spring {
  constructor(stiff = 90, damp = 9) { Object.assign(this, { stiff, damp, at: null, v: [0, 0, 0] }); }
  /** how far the loose part trails behind `to` */
  lag(to, dt) {
    if (!this.at || dist(this.at, to) > 2) this.at = [...to];
    for (let n = Math.max(1, Math.ceil(dt / .012)), h = dt / n, k = 0; k < n; k++) for (let i = 0; i < 3; i++) { this.v[i] += ((to[i] - this.at[i]) * this.stiff - this.v[i] * this.damp) * h; this.at[i] += this.v[i] * h; }
    return this.at.map((v, i) => clamp(v - to[i], -.3, .3));
  }
}
/** knee position for a leg from hip to foot, bending toward `pole` */
function bend(hip, foot, a, b, pole) {
  const v = add(foot, hip, -1), l = clamp(Math.hypot(...v), .05, (a + b) * .9995), n = unit(v), x = (a * a - b * b + l * l) / (2 * l), h = Math.sqrt(max(0, a * a - x * x)), k = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2];
  return { knee: add(add(hip, n, x), unit(add(pole, n, -k)), h), foot: add(hip, n, l) };
}

class Actor {
  constructor(tier, place) { Object.assign(this, { tier, place, bones: new Float32Array(BONES * 16), act: null, blinkAt: 2, gaze: [0, 0], aim: [0, 0], flash: 0, mood: null }); for (let i = 0; i < BONES; i++) this.bones.set(M.id(), i * 16); }
  /** start a move; `power` 0..1 scales it. The one running is blended out. */
  play(name, seconds, options = {}) { this.last = this.act ? { ...this.act, left: this.time } : null; this.act = { name, from: this.time ?? 0, seconds, ...options }; }
  get busy() { return Boolean(this.act); }
  pose(t) {
    // 효과 줄이기: one still pose per move, no rocking
    const base = this.idle(this.calm ? 0 : t); let p = base;
    if (this.calm && this.act) { const s = t - this.act.from; if (s < this.act.seconds) return this.acts[this.act.name].call(this, base, this.act.still ?? .62, this.act); this.act = null; return base; }
    if (this.act) {
      const s = t - this.act.from; if (s >= this.act.seconds) { this.act = null; } else p = blend(base, this.acts[this.act.name].call(this, base, s, this.act), smooth(0, .14, s) * smooth(this.act.seconds, this.act.seconds - .30, s));
    }
    return p;
  }
  update(time, dt, { calm = false } = {}) {
    this.time = time; this.calm = calm;
    for (let i = 0; i < 2; i++) this.gaze[i] += (this.aim[i] - this.gaze[i]) * min(1, dt * 6);
    if (time > this.blinkAt + .16) this.blinkAt = time + 1.8 + Math.random() * 3.2;
    this.blink = calm ? 0 : bump(time, this.blinkAt, this.blinkAt + .15);
    this.solve(this.pose(time), max(dt, .001), calm);
    const at = this.at ??= {}; for (const k in at) at[k] = M.point(this.world, at[k]);
  }
  set(bone, m) { this.bones.set(M.mul(this.world, m), bone * 16); }
}
const put = (pivot, q, to, s = 1) => M.about(pivot, q, s, add(to, pivot, -1));

// ────────────────────────────── 산타 ──────────────────────────────
const SB = S.B;
export class Santa extends Actor {
  constructor(tier, place) { super(tier, place); this.rig = S.rigOf(tier); this.springs = { tip: new Spring(70, 6), beard: new Spring(120, 10), belly: new Spring(130, 7) }; this.phase = 0; }
  /** arms as unit directions (upper, lower) seen by the viewer: L is the viewer's left */
  rest() {
    const [l, r] = this.rig.arms;
    return { body: [0, 0, 0], lean: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], size: [1, 1], belly: [1], armL: [...l.d1, ...l.d2], armR: [...r.d1, ...r.d2], flex: [0, 0], footL: [0, 0, 0], footR: [0, 0, 0], eye: [1, 1], joy: [0, 0], brow: [0, 0, 0], mouth: [.12, 1], turn: [0], hat: [0], hold: [0] };
  }
  idle(t) {
    const p = this.rest(), k = this.tier, b = wave(t, [1.6, 2.4, 1.8, 2.6, 2.8, 3, 2.6, 3.2][k - 1]), up = b * .5 + .5;
    // the face of each body: shy, cosy, set, sure, sly, proud, jolly, legendary
    const face = [[1, -.6, .30], [.86, -.45, .55], [1, .02, .28], [1, -.18, .34], [.95, -.05, .32], [.95, -.10, .32], [.86, -.45, .60], [1, -.25, .34]][k - 1];
    p.eye = [face[0], face[0]]; p.brow = [face[1], face[1], 0]; p.joy = [face[2], face[2]]; p.mouth = [[.14, .42, .34, .42, .40, .42, .85, .8][k - 1], 1];
    if (k === 5) { p.brow = [.25, -.45, 0]; } if (k === 8) { p.brow = [-.1, -.5, 0]; }
    p.chest = [-.012 * k + .02 + b * .012, 0, 0]; p.size = [1 + up * .012 * (k < 3 ? 1.6 : 1), 1 + up * .018]; p.head = [k === 1 ? .10 : k >= 6 ? -.07 : 0, 0, [-.05, .05, 0, 0, -.05, 0, 0, .06][k - 1]];
    p.body[1] = -.012 * up; p.belly[0] = 1 + b * (k === 2 ? .045 : k === 1 ? .03 : .012);
    const arm = (key, x, y, z) => { for (let i = 0; i < 3; i++) p[key][i] += [x, y, z][i]; };
    if (k === 1) { p.chest[0] = .10 + b * .045; p.body[1] = -.05 - .02 * up; p.footL = [.06, 0, 0]; p.footR = [-.06, 0, 0]; arm("armL", .06, up * .06, .1); arm("armR", -.06, up * .06, .1); p.head[1] = wave(t, 5.2) * .16; }
    if (k === 2) { p.lean[2] = wave(t, 4.8) * .025; p.head[1] = wave(t, 6.4) * .12; p.armL = [-.42, -.80, .40, .46, -.18, .78]; p.armR = [.42, -.80, .40, -.46, -.10 + .05 * b, .78]; }
    if (k === 3) { const j = abs(wave(t, 1.7)); p.body[1] = -.07 + j * .07; p.lean[2] = wave(t, 1.7) * .02; p.armL = [-.45, -.80, .35, .25, .62, .75]; p.armR = [.45, -.80, .35, -.25, .62 + .1 * wave(t, 1.7), .75]; p.head[1] = wave(t, 3.4) * .1; }
    if (k === 4) { const r = wave(t, 2.8), q = wave(t, 2.8, .25); arm("armL", -.12, .14 * r, .22 * q); arm("armR", .12, -.14 * r, -.22 * q); p.lean[2] = r * .028; p.chest[1] = q * .07; }
    if (k === 5) { p.lean[2] = wave(t, 5) * .02; p.armL = [-.62, -.74, .22, .58, -.72, .34]; p.head[1] = -.16 + wave(t, 7) * .1; } // one hand on the hip
    if (k === 6) { p.head[1] = wave(t, 6) * .14; p.armL = [-.72, -.62, .30, .82, .22, .54]; p.armR = [.72, -.62, .30, -.82, .30, .50]; } // arms folded
    if (k === 7) { p.body[1] = -.05 - .025 * up; arm("armL", -.12 - .04 * up, .10, 0); arm("armR", .12 + .04 * up, .10, 0); p.head[2] = wave(t, 4.4) * .04; }
    if (k === 8) { p.armL = [-.72, -.62, .20, .72, -.60, .32]; p.armR = [.72, -.62, .20, -.72, -.60, .32]; p.head[1] = wave(t, 7) * .12; p.body[1] = .012 * up; } // hero stance
    return p;
  }
  acts = {
    // 1~2: 힘을 주지만 몸이 따라 주지 않는다
    strain(p, s) {
      const e = smooth(0, .45, s), shake = this.calm ? 0 : sin(s * 58) * .035 * e, fall = smooth(1.35, 1.62, s);
      const a = -.05 + .75 * e - fall * 1.1;
      return { ...p, armL: [-.80, -.35 + .2 * e - fall * .5, .30, .28 + shake, a, .55], armR: [.80, -.35 + .3 * e - fall * .5, .30, -.28 + shake, a + .1, .55], flex: [.25 * e, .3 * e], eye: [.05, .05], brow: [1, 1, 0], mouth: [fall > .4 ? .9 : .25, .8], lean: [0, 0, shake * .8 + fall * .10], body: [0, -.10 * e - fall * .10, 0], head: [-.05 + fall * .3, shake, shake], chest: [fall * .28, 0, shake], belly: [1 + .06 * fall] };
    },
    // 앞 이두박근 자세: 체형이 커질수록 깊고 크게
    flex(p, s, { side = 0, k = 1 } = {}) {
      const e = punch(s), hold = s > .4 ? sin(s * (12 + this.tier)) * .012 : 0, g = this.tier / 8, L = side <= 0 ? e : .15, R = side >= 0 ? e : .15;
      const arm = (sg, w) => { const rest = sg < 0 ? p.armL : p.armR, to = [sg * .97, .10 + .16 * g, .10, -sg * (.20 + .12 * g), .95 + hold, .20]; return rest.map((v, i) => mix(v, to[i], w)); };
      const out = { ...p, armL: arm(-1, L), armR: arm(1, R), flex: [max(0, L) * (.4 + .6 * g) * k, max(0, R) * (.4 + .6 * g) * k], chest: [-.10 * e, side * .22 * e, 0], head: [-.05, side * .35, side * -.06], body: [0, -.09 * max(0, e) * (1 - .3 * g), 0], size: [1 + .035 * e * g, 1 + .05 * e * g], brow: [.05, -.35, 0], eye: this.tier >= 7 ? [.3, .95] : [.9, .9], joy: this.tier >= 7 ? [1, .3] : [.4, .4], mouth: [this.tier >= 6 ? .9 : .7, 1.05], footL: [-.10 * g * e, 0, 0], footR: [.10 * g * e, 0, 0] };
      return out;
    },
    // 아령 번갈아 들기
    curl(p, s) {
      const w = s * 1.15 * TAU, l = .5 - .5 * cos(w), r = .5 + .5 * cos(w), arm = (sg, u) => [sg * .42, -.88, .16, sg * mix(.10, -.12, u), mix(-.92, .86, u), mix(.42, .46, u)];
      return { ...p, armL: arm(-1, l), armR: arm(1, r), flex: [l * .55, r * .55], hold: [1], lean: [0, 0, (l - r) * .035], head: [.06, (r - l) * .22, 0], eye: [.8, .8], brow: [.2, .2, 0], mouth: [.3 + .4 * max(l, r), .95], body: [0, -.04 - .03 * abs(sin(w)), 0], joy: [0, 0] };
    },
    jog(p, s) {
      const w = s * 2.7 * TAU, f = q => max(0, sin(q)), a = sin(w);
      return { ...p, body: [0, -.08 + .10 * abs(cos(w)), 0], footL: [0, .30 * f(w), .10 * f(w)], footR: [0, .30 * f(w + PI), .10 * f(w + PI)], armL: [-.52, -.78, -.55 * a, .10, .35, .92], armR: [.52, -.78, .55 * a, -.10, .35, .92], chest: [.05, a * .14, 0], head: [0, 0, a * .04], mouth: [.45, .9], brow: [.3, .3, 0], lean: [0, 0, a * .03] };
    },
    box(p, s) {
      const b = (s * 2.4) % 2, l = bump(b, 0, .8), r = bump(b, 1, 1.8), arm = (sg, h) => [sg * mix(.62, .16, h), mix(-.62, .10, h), mix(.45, .98, h), sg * mix(-.42, -.16, h), mix(.72, .12, h), mix(.55, .98, h)];
      return { ...p, armL: arm(-1, l), armR: arm(1, r), flex: [.4 * (1 - l), .4 * (1 - r)], chest: [.06, (l - r) * .42, 0], head: [.03, (l - r) * .1, 0], body: [(l - r) * .06, -.13 + .04 * abs(sin(s * 15)), .08 * max(l, r)], footL: [-.08, 0, .16], footR: [.06, 0, -.10], brow: [.4, .4, 0], eye: [.9, .9], joy: [.2, .2], mouth: [.45 + .4 * max(l, r), .95] };
    },
    // 역기 머리 위로: 앉았다가 밀어 올린다
    press(p, s) {
      const dip = bump(s, .10, .75), up = punch(clamp((s - .55) / .9, 0, 2) * 1.2), e = clamp(up, 0, 1.08), tremble = this.calm ? 0 : sin(s * 40) * .012 * e, arm = sg => [sg * mix(.80, .52, e), mix(-.62, .86, e), mix(.30, .08, e), sg * mix(.05, .22, e), mix(.98, .97, e), mix(.24, .02, e)];
      return { ...p, armL: arm(-1), armR: arm(1), flex: [.7, .7], hold: [2], body: [tremble, -.26 * dip - .05, 0], chest: [-.05, 0, tremble], head: [-.10, 0, 0], brow: [.4 - .7 * e, .4 - .7 * e, 0], eye: [.8, .8], mouth: [.3 + .6 * e, 1], joy: [.2, .2], footL: [-.12, 0, 0], footR: [.12, 0, 0], size: [1.02, 1.03] };
    },
    // 전설: 한 손으로 번쩍, 윙크
    onehand(p, s) {
      const dip = bump(s, .05, .6), e = clamp(punch(clamp((s - .4) / .8, 0, 3)), 0, 1.1);
      return { ...p, armR: [mix(.80, .34, e), mix(-.62, .94, e), mix(.3, .06, e), mix(.05, .06, e), .98, .1], armL: [-.72, -.62, .20, .72, -.60, .32], flex: [0, .8 * e], hold: [3], body: [0, -.22 * dip, 0], chest: [-.06, .12 * e, -.05 * e], head: [-.03, -.12, .10 * e], eye: [.96, .1], joy: [.2, 1], brow: [-.4, .2, 0], mouth: [.95, 1.1], size: [1.03, 1.05], footR: [.10, 0, 0], footL: [-.10, 0, 0] };
    },
    // 거인: 번갈아 발을 구른다 (쿵!)
    stomp(p, s) {
      const b = clamp(s / .62, 0, 3.99), i = Math.floor(b), f = b - i, side = i % 2 ? 1 : -1, live = i < 3 ? 1 : 0, lift = live * (f < .62 ? smooth(0, .4, f) : 1 - smooth(.62, .78, f)), hit = live * bump(f, .74, 1);
      return { ...p, lean: [0, 0, side * lift * .13], body: [-side * lift * .16, -.14 - .12 * hit, 0], footL: [-.16, side < 0 ? lift * .46 : 0, side < 0 ? lift * .12 : 0], footR: [.16, side > 0 ? lift * .46 : 0, side > 0 ? lift * .12 : 0], armL: [-.86, -.42, .28, .42, .74, .52], armR: [.86, -.42, .28, -.42, .74, .52], flex: [.8, .8], brow: [.2, .2, 0], mouth: [.6 + .4 * hit, 1.05], size: [1 + .03 * hit, 1.03], head: [.05, 0, -side * lift * .1] };
    },
    laugh(p, s) {
      const h = abs(sin(s * 9.5)), a = .15 * h;
      return { ...p, armL: [-.52, -.80, .34, .62, -.18, .76], armR: [.52, -.80, .34, -.62, -.18, .76], chest: [-.10 - a * .35, 0, 0], head: [-.16 - a * .5, 0, .05 * sin(s * 5)], body: [0, -.05 + h * .05, 0], belly: [1 + .13 * h], eye: [.4, .4], joy: [1, 1], brow: [-.7, -.7, 0], mouth: [.6 + .5 * h, 1.1], size: [1 + .02 * h, 1 + .03 * h] };
    },
    wave(p, s) { const w = sin(s * 11) * .42; return { ...p, armR: [.78, .30, .22, .20 + w, .95, .16], head: [-.03, .10, .10], eye: [.5, .5], joy: [.95, .95], brow: [-.6, -.6, 0], mouth: [.8, 1.05], body: [0, .02 * abs(sin(s * 11)), 0], lean: [0, 0, -.03] }; },
    sneeze(p, s) {
      const a = smooth(0, .7, s) * (1 - smooth(.78, .86, s)), b = bump(s, .80, 1.35);
      return { ...p, head: [-.26 * a + .42 * b, 0, 0], chest: [-.14 * a + .28 * b, 0, 0], eye: [.1, .1], brow: [-1 * a + 1 * b, -1 * a + b, 0], mouth: [.5 * a + 1.1 * b + .1, .8], body: [0, -.10 * b, .06 * b], armL: [-.45, -.75, .4, .5 * a + .1, .3 * a - .4, .8], armR: [.45, -.75, .4, -.5 * a - .1, .3 * a - .4, .8], hat: [.5 * b], joy: [0, 0] };
    },
    stroke(p, s) { const w = sin(s * 6); return { ...p, armR: [.42, -.72, .56, -.66, .34 + .16 * w, .52], head: [.06, .14, .10], eye: [.6, .6], joy: [.4, .4], brow: [-.5, .3, 0], mouth: [.08, 1], chest: [0, .05, 0] }; },
    hat(p, s) { const g = smooth(.15, .4, s) * smooth(1.3, 1.1, s), w = sin(s * 24) * .05 * g; return { ...p, armR: [.55, .55 * g - .5 * (1 - g), .42, -.42, .86, .14], armL: [-.55, .55 * g - .5 * (1 - g), .42, .42, .86, .14], head: [.12 * g, w, w * 1.4], hat: [.2 * sin(s * 20) * g], eye: [.95, .95], brow: [-.7, -.7, 0], mouth: [.3, .8], joy: [0, 0] }; },
    tap(p, s) { const w = s * 3.2 * TAU, l = max(0, sin(w)), r = max(0, -sin(w)); return { ...p, footL: [-.04, .14 * l, .14 * l], footR: [.04, .14 * r, .14 * r], body: [.05 * sin(w), -.06 + .05 * abs(sin(w)), 0], lean: [0, 0, .05 * sin(w)], armL: [-.72, -.58, .30, .62, -.62, .30], armR: [.72, -.58, .30, -.62, -.62, .30], joy: [.8, .8], eye: [.6, .6], mouth: [.7, 1.05], head: [0, 0, -.09 * sin(w)], brow: [-.4, -.4, 0] }; },
    tired(p, s) { const b = sin(s * 9) * .5 + .5; return { ...p, chest: [.34 + .05 * b, 0, 0], head: [.20 + .05 * b, 0, 0], body: [0, -.24 - .03 * b, -.04], armL: [-.26, -.86, .46, .08, -.92, .40], armR: [.26, -.86, .46, -.08, -.92, .40], eye: [.35, .35], brow: [-.9, -.9, 0], mouth: [.55 + .4 * b, .75], joy: [0, 0], belly: [1 + .05 * b] }; },
    // 숨은 장난: 신나는 춤
    dance(p, s) {
      const w = s * 2.1 * TAU, a = sin(w), h = abs(sin(w)), turn = smooth(2.2, 3.1, s) * TAU;
      return { ...p, turn: [turn], body: [.13 * a, -.10 + .13 * h, 0], lean: [0, 0, .08 * a], chest: [0, .12 * a, 0], head: [0, 0, -.12 * a], armL: [-.72, .30 + .5 * a, .34, -.10, .92, .30], armR: [.72, .30 - .5 * a, .34, .10, .92, .30], footL: [0, .16 * max(0, a), 0], footR: [0, .16 * max(0, -a), 0], eye: [.3, .3], joy: [1, 1], brow: [-.7, -.7, 0], mouth: [.8 + .2 * h, 1.1], flex: [.4, .4], hat: [.3 * a] };
    },
    sleep(p, s) { const b = sin(s * 1.6) * .5 + .5; return { ...p, chest: [.16 + .03 * b, 0, 0], head: [.40 + .05 * b, .10, .14], eye: [0, 0], brow: [-.4, -.4, 0], mouth: [.08 + .30 * b, .6], body: [0, -.09 - .03 * b, 0], belly: [1 + .07 * b], armL: [-.30, -.90, .20, .22, -.86, .44], armR: [.30, -.90, .20, -.22, -.86, .44], joy: [0, 0] }; },
    cheer(p, s) { const j = abs(sin(s * 7.5)), up = this.tier > 2 ? .24 : .12; return { ...p, body: [0, -.08 + up * j, 0], footL: [0, max(0, up * j - .08), 0], footR: [0, max(0, up * j - .08), 0], armL: [-.55, .80, .2, -.16, .98, .1], armR: [.55, .80, .2, .16, .98, .1], eye: [.3, .3], joy: [1, 1], brow: [-.8, -.8, 0], mouth: [1, 1.1], head: [-.10, 0, .06 * sin(s * 7.5)], flex: [.3, .3] }; },
    shy(p, s) { return { ...p, armL: [-.36, -.66, .60, .52, .78, .36], armR: [.36, -.66, .60, -.52, .78, .36], head: [.22, .24 + .04 * sin(s * 7), .14], eye: [.35, .35], joy: [.9, .9], brow: [-.9, -.9, 0], mouth: [.12, .7], lean: [0, 0, .05 * sin(s * 5)], body: [0, -.06, 0] }; },
    look(p, s) { return { ...p, head: [-.10, .45 * sin(s * 1.7), .04], eye: [1, 1], brow: [-.8, -.8, 0], mouth: [.2, .6], joy: [0, 0], armR: [.58, .10, .60, -.80, .56, -.05] }; },
  };
  solve(p, dt, calm) {
    const { rig, springs } = this, { place } = this, g = rig.g, [sx, sy] = p.size;
    this.world = M.mul(M.about([0, 0, 0], Q.axis([0, 1, 0], place.yaw + p.turn[0]), place.scale, [place.x, place.y ?? 0, place.z]), M.id());
    const lean = Q.euler(p.lean[0], p.lean[1], p.lean[2]), hips = put([0, g.hip, 0], lean, add([0, g.hip, 0], p.body)), chestTo = M.point(hips, rig.waist), cq = Q.mul(lean, Q.euler(...p.chest));
    const chest = put(rig.waist, cq, chestTo, [sx, sy, sx]), hq = Q.mul(Q.euler(p.head[0], p.head[1] + this.gaze[0] * .28, p.head[2]), Q.axis([0, 0, 1], p.lean[2] * .4)), neck = [0, rig.head[1] - .42, rig.head[2] - .06], head = put(neck, hq, M.point(chest, neck));
    this.set(SB.ROOT, M.id()); this.set(SB.HIPS, hips); this.set(SB.CHEST, chest); this.set(SB.HEAD, head);
    const bellyAt = [0, g.belt + .05, g.waisty * .6], bl = springs.belly.lag(M.point(chest, bellyAt), dt); this.set(SB.BELLY, M.mul(M.about(bellyAt, [0, 0, 0, 1], [p.belly[0], 1, p.belly[0]], bl.map(v => v * (this.tier < 3 ? 1.1 : .5))), hips));
    // beard and hat trail behind the head
    const beardTip = add(rig.beard, [0, -.55, .1]), bg = springs.beard.lag(M.point(head, beardTip), dt), jaw = M.mul(head, M.about(rig.mouth, Q.axis([1, 0, 0], clamp(p.mouth[0], 0, 1.2) * .10), 1, [0, -.035 * clamp(p.mouth[0], 0, 1.2), 0]));
    this.set(SB.JAW, jaw); this.set(SB.BEARD, M.mul(jaw, M.about(rig.beard, Q.euler(-bg[2] * .9 - p.chest[0] * .7, 0, bg[0] * .9), 1, [0, bg[1] * .3, 0])));
    const tl = springs.tip.lag(M.point(head, rig.pom), dt), hat = M.mul(head, M.about(rig.hat, Q.euler(tl[2] * .3, 0, -tl[0] * .35 + tl[1] * .5 + p.hat[0] * .4))), tip = M.mul(hat, M.about(rig.tip, Q.euler(tl[2] * .8, 0, -tl[0] * .7 + tl[1] * 1.3 + p.hat[0])));
    this.set(SB.HAT, hat); this.set(SB.TIP, tip);
    // eyes, lids, brows, mouth
    for (let i = 0; i < 2; i++) {
      const open = clamp(p.eye[i]) * (1 - this.blink), joy = clamp(p.joy[i]);
      this.set(SB.EYE + i, M.mul(head, M.about(rig.eyes[i], Q.euler(-this.gaze[1] * .32, this.gaze[0] * .42, 0))));
      const slant = Q.axis([0, 0, 1], (i ? -1 : 1) * clamp(.08 - p.brow[i] * .22, -.14, .28));
      this.set(SB.UP + i, M.mul(head, M.about(rig.eyes[i], Q.mul(slant, Q.axis([1, 0, 0], mix(1.18 - joy * .75, -1.12, open)))))); this.set(SB.LOW + i, M.mul(head, M.about(rig.eyes[i], Q.axis([1, 0, 0], mix(.95, -.42, joy * (1 - open * .55))))));
      const s = i ? 1 : -1, b = p.brow[i]; this.set(SB.BROW + i, M.mul(head, M.about(add(rig.eyes[i], [0, .2, .05]), Q.axis([0, 0, 1], s * b * .20), 1, [-s * b * .012, -b * .055 + (1 - open) * -.012, 0])));
    }
    this.set(SB.MOUTH, M.mul(jaw, M.about(rig.mouth, [0, 0, 0, 1], [p.mouth[1], clamp(p.mouth[0], .05, 1.15), 1], [0, .02, 0])));
    // arms
    rig.arms.forEach((a, i) => {
      const v = i ? p.armR : p.armL, d1 = unit(v.slice(0, 3)), d2 = unit(v.slice(3)), at = M.point(chest, a.sh), f = p.flex[i];
      let q = Q.arc(a.d1, d1); const front = rotate(q, [0, 0, 1]), dot = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2], want = unit(add(d2, d1, -dot)), bendy = smooth(.95, .2, dot), side = [d1[1] * front[2] - d1[2] * front[1], d1[2] * front[0] - d1[0] * front[2], d1[0] * front[1] - d1[1] * front[0]];
      q = Q.mul(Q.axis(d1, Math.atan2(want[0] * side[0] + want[1] * side[1] + want[2] * side[2], want[0] * front[0] + want[1] * front[1] + want[2] * front[2]) * bendy * .9), q);
      const up = put(a.sh, q, at), elbow = add(at, d1, a.ul), fq = Q.arc(a.d2, d2), low = put(a.el, fq, elbow, 1 + f * .05), belly = add(add(a.sh, a.d1, a.ul * .56), [0, .02, g.arm * .1]);
      this.set(SB.ARM + i, up); this.set(SB.BICEP + i, M.mul(up, M.about(belly, [0, 0, 0, 1], 1 + f * .34, [0, 0, f * g.arm * .22]))); this.set(SB.FORE + i, low);
      const hand = M.mul(low, M.about(a.wr, [0, 0, 0, 1], 1 + (f > .3 ? .03 : 0))); this.set(SB.HAND + i, hand); (this.hands ??= [])[i] = M.point(this.world, M.point(hand, a.hand)); (this.handTurn ??= [])[i] = fq;
    });
    // legs: the feet stay where they are put
    rig.legs.forEach((l, i) => {
      const lift = i ? p.footR : p.footL, hip = M.point(hips, l.hip), foot = add(l.foot, lift), a = dist(l.hip, l.knee) * 1.015, b = dist(l.knee, l.foot) * 1.015, k = bend(hip, foot, a, b, [(i ? 1 : -1) * .35, .1, 1]);
      const q1 = Q.arc(unit(add(l.knee, l.hip, -1)), unit(add(k.knee, hip, -1))), q2 = Q.arc(unit(add(l.foot, l.knee, -1)), unit(add(k.foot, k.knee, -1)));
      this.set(SB.THIGH + i, put(l.hip, q1, hip)); this.set(SB.SHIN + i, put(l.foot, q2.map((v, n) => n < 3 ? v * .55 : v).map((v, _, all) => v / Math.hypot(...all)), k.foot));
    });
    this.hold = Math.round(p.hold[0]); this.world3 = this.world;
    // places a finger can touch, and where effects start
    this.at = { hat: M.point(head, add(rig.hat, [0, .1, 0])), nose: M.point(head, add(rig.head, [0, -.05, .7])), beard: M.point(head, add(rig.beard, [0, -.22, .35])), belly: M.point(chest, [0, g.belt - .05, g.waisty]), chest: M.point(chest, [0, g.sh - .25, g.chesty]), armL: M.point(chest, add(rig.arms[0].sh, unit(p.armL.slice(0, 3)), .3)), armR: M.point(chest, add(rig.arms[1].sh, unit(p.armR.slice(0, 3)), .3)), boots: [0, .3, .3], top: M.point(head, [0, rig.top, rig.head[2]]), mouth: M.point(head, add(rig.mouth, [0, 0, .1])) };
  }
}

// ────────────────────────────── 순록 ──────────────────────────────
const RB = D.B;
export class Reindeer extends Actor {
  constructor(tier, place) { super(tier, place); this.rig = D.rigOf(tier); this.springs = { mane: new Spring(80, 7), earL: new Spring(170, 9), earR: new Spring(170, 9), tail: new Spring(110, 8) }; this.tips = D.antlerTips(tier); }
  /** feet: [forward, up] for front far, front near, back far, back near (forward = the way it faces) */
  rest() { return { body: [0, 0, 0], pitch: [0], roll: [0], chest: [0, 0], neck: [0, 0], head: [0, .62, 0], ear: [0, 0], tail: [0], feet: [0, 0, 0, 0, 0, 0, 0, 0], eye: [1, 1], joy: [0, 0], mouth: [1], breath: [1], turn: [0], wind: [.12] }; }
  idle(t) {
    const p = this.rest(), k = this.tier, b = wave(t, k < 3 ? 1.9 : 3), ear = max(0, sin(t * 1.3) * 6 - 5) * sin(t * 40);
    p.breath[0] = 1 + b * .012; p.eye = [1 - k * .032, 1 - k * .032]; p.neck[0] = b * .015; p.head = [b * .02 + (k >= 6 ? -.04 : .02), .60 + wave(t, 6.8) * .13, wave(t, 5.1) * .04]; p.ear = [ear * .3, wave(t, 3.3) * .10]; p.tail[0] = wave(t, .5) * .3 * max(0, wave(t, 5)); p.joy = [k < 3 ? .15 : .08, k < 3 ? .15 : .08];
    if (k === 1) { const w = wave(t, 1.8); p.roll[0] = w * .040; p.body = [w * .012, -.035 - .02 * abs(w), 0]; p.feet[0] = -.09; p.feet[2] = .06; p.feet[4] = .08; p.feet[6] = -.06; p.head[2] = w * .14; p.head[0] = .06; } // still finding its legs
    if (k === 2) { const j = max(0, wave(t, 1.25)) ** 1.4; p.body[1] = j * .10 - .02; for (let i = 0; i < 4; i++) p.feet[i * 2 + 1] = max(0, j * .10 - .03); p.ear = [-j * .5, -j * .5]; p.tail[0] = sin(t * 16) * .5; p.head[2] = wave(t, 2.5) * .09; }
    if (k === 3) { const c = (t % 2.6) / 2.6, h = bump(c, .55, .68) + bump(c, .74, .87); p.feet[2] = h * .10; p.feet[3] = h * .22; p.head[0] += h * .05; }
    if (k === 4) { const e = max(0, wave(t, 5.5) - .55) * 2.2; p.head[2] = sin(t * 15) * .13 * e; p.neck[1] = sin(t * 15) * .05 * e; }
    if (k === 5) { p.neck[0] -= .05; p.feet[6] = max(0, wave(t, 4)) * .03; p.head[1] = .56 + wave(t, 8) * .18; }
    if (k === 6) { p.wind[0] = .65; p.neck[0] -= .07; p.chest[0] = -.03 + b * .015; p.head[0] = -.08 + b * .03; p.head[1] = .50; }
    if (k === 7) { p.body[1] = .05 + wave(t, 3.4) * .045; p.wind[0] = .35; for (let i = 0; i < 4; i++) p.feet[i * 2 + 1] = .05 + wave(t, 3.4, -.05 * i) * .045; p.neck[0] -= .08; } // the hooves barely touch
    if (k === 8) { p.wind[0] = .4; p.neck[0] = -.10 + b * .02; p.head[1] = .54 + wave(t, 9) * .12; p.feet[2] = .04; }
    return p;
  }
  acts = {
    hop(p, s) { // 깡충 뛰다 엉덩방아
      const j = bump(s, .12, .55), sit = smooth(.55, .70, s) * smooth(1.55, 1.30, s), w = sin(s * 30) * .04 * sit;
      return { ...p, body: [.05 * sit, .42 * j - .06 * bump(s, 0, .14) - .16 * sit, 0], pitch: [.20 * j - .26 * sit], feet: [.10 * j - .16 * sit, .42 * j, .12 * j - .10 * sit, .46 * j, -.10 * j - .22 * sit, .36 * j, -.08 * j - .24 * sit, .38 * j], ear: [-.9 * j + .5 * sit, -.9 * j + .5 * sit], head: [.10 * sit, .62 + w, w * 2], eye: [sit > .3 ? .35 : 1, sit > .3 ? .35 : 1], tail: [sin(s * 24) * .5], joy: [0, 0], roll: [w] };
    },
    stomp(p, s, { n = 1 } = {}) { // 앞발을 들었다 내리찍기
      const b = s / .52, i = Math.floor(b), f = b - i, live = i < n ? 1 : 0, near = i % 2 === 0, lift = live * (f < .6 ? smooth(0, .42, f) : 1 - smooth(.6, .74, f)), hit = live * bump(f, .70, 1), z = [...p.feet]; z[near ? 2 : 0] = .30 * lift; z[near ? 3 : 1] = (.26 + this.rig.g.leg * .24) * lift;
      return { ...p, feet: z, pitch: [.07 * lift - .03 * hit], body: [0, .02 * lift - .05 * hit, 0], neck: [-.12 * lift + .08 * hit, 0], head: [-.08 * lift + .12 * hit, .60, 0], eye: [.82, .82], ear: [-.3 * lift, -.3 * lift], joy: [0, 0], wind: [.5] };
    },
    shake(p, s) { const e = smooth(0, .15, s) * smooth(1.2, .8, s), w = sin(s * 26) * e; return { ...p, head: [.04, .60 + w * .16, w * .32], neck: [0, w * .10], ear: [w * .9, -w * .9], eye: [.25, .25], joy: [.4, .4], tail: [w * .4], wind: [1] }; },
    rear(p, s) { // 고개를 들고 앞발 접어 뽐내기
      const e = clamp(punch(s), -.1, 1.05), h = this.rig.g.leg;
      return { ...p, feet: [0, 0, .34 * e, h * .40 * e, 0, 0, -.05 * e, 0], neck: [-.22 * e, 0], head: [-.10 * e, .55, 0], chest: [-.06 * e, 0], pitch: [.05 * e], eye: [.72, .72], ear: [-.35 * e, -.35 * e], breath: [1 + .03 * e], wind: [.6], joy: [.25, .25] };
    },
    gallop(p, s) { // 제자리 질주
      const w = s * 2.5 * TAU, leg = (ph, k) => [cos(w + ph) * .34, max(0, sin(w + ph)) * k], k = this.rig.g.leg * .30;
      return { ...p, feet: [...leg(0, k), ...leg(.9, k), ...leg(PI + .5, k), ...leg(PI + 1.4, k)], pitch: [.10 * sin(w + .6)], body: [0, .05 + .08 * abs(sin(w)), 0], neck: [-.04 + .10 * sin(w + 2.2), 0], head: [.02 - .06 * sin(w + 2.2), .42, 0], ear: [-.8, -.8], eye: [.80, .80], tail: [-.5 + .2 * sin(w)], wind: [1.5], joy: [.15, .15] };
    },
    fly(p, s) { // 별빛을 타고 떠오르기
      const e = smooth(.12, .9, s) * smooth(this.act?.seconds - .15 || 3, (this.act?.seconds || 3) - 1.0, s), w = s * 1.35 * TAU, leg = (ph, k) => [cos(w + ph) * .30 * e + k * e, .10 * e + max(0, sin(w + ph)) * .22 * e];
      return { ...p, body: [0, (.78 + .10 * sin(s * 3)) * e - .10 * bump(s, 0, .3), .10 * e], pitch: [.13 * e + .04 * sin(s * 3)], feet: [...leg(0, .16), ...leg(.8, .22), ...leg(PI, -.10), ...leg(PI + .8, -.16)].map((v, i) => i % 2 ? v + (.78 + .10 * sin(s * 3)) * e : v), neck: [-.16 * e, 0], head: [-.06 * e, .55, 0], ear: [-.6 * e, -.6 * e], wind: [1.2], joy: [.5, .5], eye: [.8, .8], tail: [-.4] };
    },
    nuzzle(p, s) { const w = sin(s * 5); return { ...p, neck: [.14, .10 * w], head: [.18, .85, .20 + .08 * w], eye: [.05, .05], joy: [1, 1], ear: [.5, .5], tail: [sin(s * 18) * .6], body: [-.05, -.02, 0] }; },
    snort(p, s) { const a = smooth(0, .5, s) * (1 - smooth(.55, .62, s)), b = bump(s, .56, 1.0); return { ...p, head: [-.22 * a + .34 * b, .62, 0], neck: [-.10 * a + .14 * b, 0], eye: [.1, .1], ear: [.8 * b - .4 * a, .8 * b - .4 * a], body: [.05 * a - .05 * b, -.03 * b, 0], joy: [0, 0], mouth: [1 + .5 * b] }; },
    ear(p, s) { const w = sin(s * 38) * smooth(.9, .1, s); return { ...p, ear: [w * 1.1, w * .5], head: [.05, .72, .12], eye: [.7, .7] }; },
    wag(p, s) { const w = sin(s * 22); return { ...p, tail: [w * 1.1], roll: [w * .025], head: [0, 1.0, .10], eye: [.4, .4], joy: [.9, .9], body: [0, .02 * abs(w), 0] }; },
    tired(p, s) { const b = sin(s * 9) * .5 + .5; return { ...p, neck: [.34 + .03 * b, 0], head: [.24, .55, 0], ear: [.9, .9], eye: [.4, .4], body: [0, -.08 - .02 * b, 0], breath: [1 + .03 * b], joy: [0, 0], feet: [.10, 0, -.06, 0, -.06, 0, .08, 0] }; },
    dance(p, s) { const w = s * 2.1 * TAU, a = sin(w), u = max(0, a), d = max(0, -a); return { ...p, turn: [smooth(2.2, 3.1, s) * -TAU], body: [0, .10 * abs(a), 0], roll: [a * .06], feet: [.06 * u, .30 * u, .06 * d, .30 * d, 0, .20 * d, 0, .20 * u], neck: [-.06 + .08 * abs(a), a * .10], head: [0, .62, a * .22], ear: [a * .7, -a * .7], eye: [.2, .2], joy: [1, 1], tail: [sin(s * 26) * .8] }; },
    sleep(p, s) { const b = sin(s * 1.5) * .5 + .5; return { ...p, neck: [.42 + .02 * b, 0], head: [.26 + .03 * b, .66, .10], eye: [0, 0], ear: [.8, .8], breath: [1 + .025 * b], body: [0, -.05, 0], joy: [0, 0] }; },
    cheer(p, s) { const j = abs(sin(s * 7)); return { ...p, body: [0, .20 * j, 0], pitch: [.06 * sin(s * 7)], feet: [0, .20 * j, 0, .24 * j, 0, .18 * j, 0, .20 * j], neck: [-.14, 0], head: [-.06, .62, .08 * sin(s * 7)], eye: [.2, .2], joy: [1, 1], ear: [-.5 * j, -.5 * j], tail: [sin(s * 24) * .8], wind: [.8] }; },
    look(p, s) { return { ...p, neck: [-.14, .10 * sin(s * 1.7)], head: [-.06, .62 + .5 * sin(s * 1.7), 0], ear: [-.6, -.6], eye: [1, 1], joy: [0, 0] }; },
  };
  solve(p, dt) {
    const { rig, springs, place } = this, { g, ty } = rig;
    this.world = M.about([0, 0, 0], Q.axis([0, 1, 0], place.yaw + p.turn[0]), place.scale, [place.x, place.y ?? 0, place.z]); this.wind = p.wind[0];
    // facing -x: turning about -z lifts the head side
    const mid = [0, ty, 0], bq = Q.mul(Q.axis([0, 0, 1], -p.pitch[0]), Q.axis([1, 0, 0], p.roll[0])), body = put(mid, bq, add(mid, p.body), [1, p.breath[0], p.breath[0]]);
    const cq = Q.mul(bq, Q.axis([0, 0, 1], -(-p.chest[0]))), chest = put(rig.chest, cq, M.point(body, rig.chest), [1, p.breath[0], p.breath[0] ** 1.5]);
    const yaw = p.head[1] + this.gaze[0] * .22, turnNeck = f => Q.mul(cq, Q.mul(Q.axis([0, 1, 0], (yaw * .16 + p.neck[1]) * f), Q.axis([0, 0, 1], p.neck[0] * f)));
    const neck = put(rig.nk, turnNeck(.6), M.point(chest, rig.nk)), nape = put(rig.nape, turnNeck(1), M.point(neck, rig.nape));
    const hq = Q.mul(Q.axis([0, 1, 0], yaw), Q.mul(Q.axis([0, 0, 1], p.head[0] - this.gaze[1] * .16), Q.axis([1, 0, 0], p.head[2]))), base = add(rig.hd, [.02, 0, 0]), head = put(base, hq, M.point(nape, base));
    this.set(RB.ROOT, M.id()); this.set(RB.BODY, body); this.set(RB.CHEST, chest); this.set(RB.NECK, neck); this.set(RB.NAPE, nape); this.set(RB.HEAD, head);
    const front = [-1, 0, 0], ml = springs.mane.lag(M.point(neck, add(rig.nape, [-g.neck, -.3, 0])), dt), gust = sin(this.time * 5) * .03 * p.wind[0]; this.set(RB.MANE, M.mul(neck, M.about(rig.nape, Q.euler(-ml[2] * .8, 0, ml[0] * .8 + ml[1] * .3 + gust))));
    const tl = springs.tail.lag(M.point(body, add(rig.tail, [.3, 0, 0])), dt); this.set(RB.TAIL, M.mul(body, M.about(rig.tail, Q.euler(0, p.tail[0], tl[1] * 1.6 + abs(p.tail[0]) * .2))));
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, tipE = add(rig.ears[i], [0, .1, s * .5]), l = (i ? springs.earR : springs.earL).lag(M.point(head, tipE), dt), open = clamp(p.eye[i]) * (1 - this.blink), joy = clamp(p.joy[i]);
      this.set(RB.EAR + i, M.mul(head, M.about(rig.ears[i], Q.mul(Q.axis([1, 0, 0], s * (p.ear[i] * .55) - s * l[1] * 1.2), Q.axis([0, 1, 0], s * -p.ear[i] * .30 + l[0] * .5)))));
      const look = unit([-.80, 0, s * .60]), axis = [look[2], 0, -look[0]]; // looking along `look`, a turn about this axis opens the lids
      this.set(RB.EYE + i, M.mul(head, M.about(rig.eyes[i], Q.mul(Q.axis([0, 1, 0], this.gaze[0] * .22), Q.axis(axis, this.gaze[1] * -.18)))));
      const slant = Q.axis(look, s * -.30); // outer corners hang a little: a gentle look
      this.set(RB.UP + i, M.mul(head, M.about(rig.eyes[i], Q.mul(slant, Q.axis(axis, mix(1.18 - joy * .75, -1.32, open)))))); this.set(RB.LOW + i, M.mul(head, M.about(rig.eyes[i], Q.axis(axis, mix(.95, -.42, joy * (1 - open * .55))))));
    }
    this.set(RB.MOUTH, M.mul(head, M.about(rig.mouth, [0, 0, 0, 1], [1, p.mouth[0] * (1 + p.joy[0] * .25), 1 + p.joy[0] * .06])));
    this.feet = [];
    rig.legs.forEach((l, i) => {
      const top = M.point(l.front ? chest : body, l.top), foot = add(l.foot, [-p.feet[i * 2], p.feet[i * 2 + 1], 0]), a = dist(l.top, l.knee), b = dist(l.knee, l.foot), k = bend(top, foot, a * 1.012, b * 1.012, l.front ? [-1, .15, 0] : [1, .1, 0]), n = RB.LEG + i * 3;
      const q1 = Q.arc(unit(add(l.knee, l.top, -1)), unit(add(k.knee, top, -1))), d2 = unit(add(k.foot, k.knee, -1)), q2 = Q.arc(unit(add(l.foot, l.knee, -1)), d2), up = clamp(p.feet[i * 2 + 1] * 5), hq2 = unit4(q2.map((v, j) => j < 3 ? v * up * .9 : v));
      this.set(n, put(l.top, q1, top)); this.set(n + 1, put(l.knee, q2, k.knee)); this.set(n + 2, put(l.foot, hq2, k.foot)); this.feet.push(M.point(this.world, k.foot));
    });
    this.antlerTips = this.tips.map(t => M.point(this.world, M.point(head, t)));
    this.at = { antler: M.point(head, add(rig.skull, [.05, .3 * g.head + g.antler * .5, 0])), ear: M.point(head, add(rig.ears[1], [0, .05, .3])), nose: M.point(head, rig.at(rig.tipx - .1, -.08, 0)), head: M.point(head, rig.skull), mane: M.point(neck, add(rig.nape, [-g.neck, -.2, 0])), back: M.point(body, [g.length * .1, ty + g.belly, 0]), rump: M.point(body, rig.tail), hooves: [0, .4, 0], top: M.point(head, [rig.skull[0], rig.top, 0]), mouth: M.point(head, rig.mouth) };
  }
}
const unit4 = q => { const l = Math.hypot(...q); return q.map(v => v / l); };
