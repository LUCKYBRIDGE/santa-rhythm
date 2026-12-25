// 체육관 방과 레벨로 생기는 기구 (planning/santa-gym.md 5절). Lathes, rounded boxes and tubes; no picture files.
import { add, clamp, cross, mix, mix3, noise, random, smooth, spline, unit } from "./shape.mjs";

const TAU = Math.PI * 2, { sin, cos } = Math;
const RED = [.46, .010, .020], GOLD = [1, .60, .17], WHITE = [.90, .83, .73], GREEN = [.035, .13, .045], WOOD = [.30, .115, .040], DARK = [.14, .045, .016];
const LOOK = {
  felt: { rough: .8, sheen: .6 }, gold: { rough: .22, metal: 1 }, wood: { rough: .5 }, matte: { rough: .85 }, shine: { rough: .18 }, fur: { rough: .95, sheen: .4, fur: .07 }, ice: { rough: .10 }, glow: { rough: .5, glow: 1 },
};
const euler = ([x = 0, y = 0, z = 0]) => { const a = cos(x), b = sin(x), c = cos(y), d = sin(y), e = cos(z), f = sin(z); return [e * c, e * d * b - f * a, e * d * a + f * b, f * c, f * d * b + e * a, f * d * a - e * b, -d, c * b, c * a]; };

class Shape {
  constructor(fine = 1) { this.v = []; this.i = []; this.stack = [{ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0], s: 1 }]; this.fine = fine; }
  /** draw inside a moved, turned, scaled frame */
  in(t, turn, s, draw) {
    const p = this.stack.at(-1), r = euler(turn), m = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(p.m[i * 3] * r[j] + p.m[i * 3 + 1] * r[3 + j] + p.m[i * 3 + 2] * r[6 + j]);
    this.stack.push({ m, t: this.point(t), s: p.s * s }); draw(this); this.stack.pop(); return this;
  }
  point([x, y, z]) { const { m, t, s } = this.stack.at(-1); return [t[0] + (m[0] * x + m[1] * y + m[2] * z) * s, t[1] + (m[3] * x + m[4] * y + m[5] * z) * s, t[2] + (m[6] * x + m[7] * y + m[8] * z) * s]; }
  turn([x, y, z]) { const { m } = this.stack.at(-1); return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]; }
  /** grid of nu × nv points; f(u, v) → [position, colour?]; normals come from the grid itself */
  sheet(nu, nv, f, color, look = LOOK.matte, { shade = 1, kind = 0, tag = 0, flip = false, flat = false } = {}) {
    const P = [], C = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [p, c] = f(i / nu, j / nv); P.push(p); C.push(c ?? color); }
    const at = (i, j) => P[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)], N = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const wrapU = Math.hypot(...add(at(0, j), at(nu, j), -1)) < 1e-6, wrapV = Math.hypot(...add(at(i, 0), at(i, nv), -1)) < 1e-6;
      const a = add(wrapU && i === nu ? at(1, j) : at(i + 1, j), wrapU && i === 0 ? at(nu - 1, j) : at(i - 1, j), -1), b = add(wrapV && j === nv ? at(i, 1) : at(i, j + 1), wrapV && j === 0 ? at(i, nv - 1) : at(i, j - 1), -1); let n = cross(a, b);
      if (Math.hypot(...n) < 1e-9) { const q = j < nv / 2 ? 1 : -1; n = cross(add(at(i + 1, j + q), at(i - 1, j + q), -1), b); if (Math.hypot(...n) < 1e-9) n = add(at(0, j), at(0, j + q), -1); }
      N.push(unit(n).map(v => flip ? -v : v));
    }
    const push = (k, n) => { this.v.push({ p: this.point(P[k]), n: this.turn(n), c: C[k], look, shade: typeof shade === "function" ? shade(P[k]) : shade, kind, tag }); return this.v.length - 1; };
    if (flat) { for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, q = [[a, a + 1, a + nu + 2], [a, a + nu + 2, a + nu + 1]]; for (const t of q) { let n = cross(add(P[t[1]], P[t[0]], -1), add(P[t[2]], P[t[0]], -1)); if (Math.hypot(...n) < 1e-9) continue; n = unit(n).map(v => flip ? -v : v); const k = t.map(e => push(e, n)); this.i.push(...(flip ? [k[0], k[2], k[1]] : k)); } } return this; }
    const base = this.v.length; P.forEach((_, k) => push(k, N[k]));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1; this.i.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); }
    return this;
  }
  /** turned on a lathe: rows of [radius, height] */
  lathe(rows, color, look, { n = 28, squash = 1, paint, ...rest } = {}) { n = Math.round(n * this.fine); return this.sheet(n, rows.length - 1, (u, v) => { const [r, y] = rows[Math.round(v * (rows.length - 1))], a = -u * TAU; return [[r * sin(a), y, r * cos(a) * squash], paint?.(u, v, y)]; }, color, look, { ...rest, flip: !rest.flip }); }
  ball(c, r, color, look, { n = 18, paint, ...rest } = {}) { const [a, b, d] = typeof r === "number" ? [r, r, r] : r; n = Math.round(n * this.fine); return this.sheet(n, n >> 1, (u, v) => { const t = -u * TAU, q = (v - .5) * Math.PI; return [[c[0] + a * cos(q) * sin(t), c[1] + b * sin(q), c[2] + d * cos(q) * cos(t)], paint?.(cos(q) * sin(t), sin(q), cos(q) * cos(t))]; }, color, look, { ...rest, flip: !rest.flip }); }
  /** tube along [x, y, z, r] rows */
  tube(rows, color, look, { n = 10, seg, paint, flat: thin = 1, ...rest } = {}) {
    const pts = seg ? spline(rows, seg) : rows, L = pts.length, frames = []; let up = [0.03, 1, 0.02];
    pts.forEach((p, i) => { const d = unit(add(pts[Math.min(L - 1, i + 1)], pts[Math.max(0, i - 1)], -1)); let s = cross(d, up); if (Math.hypot(...s) < .1) s = cross(d, [1, 0, .1]); s = unit(s); up = unit(cross(s, d)); frames.push([s, up]); });
    return this.sheet(n, L - 1, (u, v) => { const i = Math.round(v * (L - 1)), [s, t] = frames[i], a = u * TAU, r = pts[i][3]; return [add(add(pts[i].slice(0, 3), s, cos(a) * r), t, sin(a) * r * thin), paint?.(u, v)]; }, color, look, { ...rest, flip: !rest.flip });
  }
  /** box with rounded edges */
  box(c, h, r, color, look = LOOK.wood, opt = {}) {
    const faces = [[0, 1, 2], [1, 2, 0], [2, 0, 1]], steps = [-1, -.96, -.8, .8, .96, 1];
    r = Math.min(r, ...h);
    for (const [a, b, d] of faces) for (const s of [-1, 1]) this.sheet(5, 5, (u, v) => {
      const q = [0, 0, 0], U = Math.round(u * 5), W = Math.round(v * 5), e = k => k === 0 || k === 5 ? 0 : k === 1 || k === 4 ? .5 : 1; q[a] = (steps[U] < 0 ? -1 : 1) * (h[a] - r * (e(U) === 1 ? 1 : e(U) === .5 ? .5 : 0)); q[b] = (steps[W] < 0 ? -1 : 1) * (h[b] - r * (e(W) === 1 ? 1 : e(W) === .5 ? .5 : 0)); q[d] = s * h[d];
      const core = q.map((v2, i) => clamp(v2, -h[i] + r, h[i] - r)), off = add(q, core, -1), l = Math.hypot(...off) || 1; return [add(add(c, core), off, r / l)];
    }, color, look, { ...opt, flip: s < 0 });
    return this;
  }
  pack() {
    const n = this.v.length, data = new ArrayBuffer(n * 32), f = new Float32Array(data), u = new Uint8Array(data), b = new Int8Array(data), solid = [], furry = [];
    this.v.forEach((q, i) => {
      const at = i * 32, l = { rough: .7, metal: 0, sheen: 0, glow: 0, fur: 0, ...q.look }; f.set(q.p, at / 4); for (let c = 0; c < 3; c++) { b[at + 12 + c] = Math.round(q.n[c] * 127); u[at + 16 + c] = Math.round(clamp(q.c[c]) ** (1 / 2.2) * 255); }
      u[at + 19] = Math.round(clamp(q.shade) * 255); u[at + 20] = Math.round(l.rough * 255); u[at + 21] = Math.round(l.metal * 255); u[at + 22] = Math.round(clamp(l.fur / .5) * 255); u[at + 23] = l.glow ? 170 + Math.round(l.glow * 85) : Math.round(l.sheen * 80); u[at + 24] = q.kind; u[at + 25] = q.tag; u[at + 28] = 255;
    });
    for (let i = 0; i < this.i.length; i += 3) { solid.push(this.i[i], this.i[i + 1], this.i[i + 2]); if (this.v[this.i[i]].look?.fur) furry.push(this.i[i], this.i[i + 1], this.i[i + 2]); }
    const index = new Uint32Array(solid.length + furry.length); index.set(solid); index.set(furry, solid.length);
    return { data, index, solid: solid.length, fur: furry.length, count: n };
  }
}

// ── small parts used again and again ──
const ringOf = (r, w, n = 28, y = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU; return [r * sin(a), y, r * cos(a), w]; });
function bow(s, at, k = 1, color = RED) {
  s.in(at, [], k, () => {
    for (const d of [-1, 1]) { s.tube([[0, 0, 0, .03], [d * .13, .10, .03, .075], [d * .25, .07, .02, .085], [d * .24, -.05, .02, .075], [d * .11, -.03, .03, .055], [0, 0, 0, .03]], color, LOOK.felt, { seg: 16, n: 8, flat: .55 }); s.tube([[0, 0, .01, .035], [d * .09, -.14, .04, .05], [d * .15, -.30, .02, .055]], color, LOOK.felt, { seg: 8, n: 8, flat: .4 }); }
    s.ball([0, 0, .03], [.055, .06, .05], GOLD, LOOK.gold, { n: 14 });
  });
}
const star5 = (s, c, r, depth, color, look, turn = 0) => s.in(c, [0, 0, turn], 1, () => { const pt = i => { const a = i / 10 * TAU, q = i % 2 ? r * .46 : r; return [sin(a) * q, cos(a) * q]; }; for (const d of [-1, 1]) s.sheet(10, 1, (u, v) => { const [x, y] = pt(Math.round(u * 10)); return [v < .5 ? [0, 0, d * depth] : [x, y, 0]]; }, color, look, { flat: true, flip: d > 0 }); });
const holly = (s, at, k = 1) => s.in(at, [], k, () => { for (const d of [-1, 1]) s.ball([d * .09, .01, 0], [.10, .045, .03], GREEN, LOOK.shine, { n: 10 }); for (const [x, y] of [[-.03, .02], [.035, .025], [0, -.03]]) s.ball([x, y, .04], .033, [.62, .012, .02], LOOK.shine, { n: 10 }); });
const plate = (s, x, r, w, color, look = LOOK.shine, edge = GOLD) => s.in([x, 0, 0], [0, 0, Math.PI / 2], 1, () => { s.lathe([[0, -w], [r * .55, -w], [r * .62, -w * .8], [r * .86, -w * .8], [r * .90, -w], [r * .97, -w * .8], [r, -w * .3], [r, w * .3], [r * .97, w * .8], [r * .90, w], [r * .86, w * .8], [r * .62, w * .8], [r * .55, w], [0, w]], color, look, { n: 34 }); s.tube(ringOf(r * .74, r * .035, 28, w * .8), edge, LOOK.gold, { n: 6 }); s.tube(ringOf(r * .74, r * .035, 28, -w * .8), edge, LOOK.gold, { n: 6 }); });
const bar = (s, half, r, color = GOLD, look = LOOK.gold, paint) => s.in([0, 0, 0], [0, 0, Math.PI / 2], 1, () => s.lathe([[0, -half], [r, -half], ...(paint ? Array.from({ length: 25 }, (_, i) => [r, -half + i / 24 * half * 2]) : [[r, half]]), [0, half]], color, look, { n: 14, paint }));
const candy = (u, v) => ((u + v * 6) % 1 + 1) % 1 < .5 ? [.62, .012, .02] : WHITE;
const twist = (count) => (u, v) => ((u + v * count) % 1 + 1) % 1 < .5 ? [.62, .012, .02] : WHITE;
function dumbbell(s, tier) {
  const k = [.55, .68, .82, .94, 1.06, 1.18, 1.3, 1.4][tier - 1], colors = [WHITE, [.62, .012, .02], [.05, .20, .09], [.08, .14, .42], RED];
  bar(s, .24 * k + .04, .035 * k, GOLD, LOOK.gold);
  for (const d of [-1, 1]) { plate(s, d * .20 * k, .15 * k, .05 * k, colors[Math.min(4, tier - 1)]); if (tier >= 3) plate(s, d * .30 * k, .11 * k, .04 * k, colors[Math.min(4, tier - 1)]); }
}
/** what he lifts: 1 dumbbell, 2 barbell, 3 the giant star bell */
export function buildProp(kind, tier) {
  const s = new Shape(1);
  if (kind === 1) dumbbell(s, tier);
  else if (kind === 2) { bar(s, 1.85, .045, GOLD, LOOK.gold); bar(s, .72, .052, RED, LOOK.shine, twist(9)); for (const d of [-1, 1]) { plate(s, d * 1.34, .50 + tier * .03, .085, RED); plate(s, d * 1.52, .40 + tier * .03, .075, [.04, .17, .075]); if (tier >= 6) plate(s, d * 1.67, .32 + tier * .03, .06, [.08, .14, .42]); } }
  else { bar(s, 1.35, .065, GOLD, LOOK.gold); for (const d of [-1, 1]) { s.ball([d * 1.55, 0, 0], .58, [.045, .055, .24], LOOK.shine, { n: 34, paint: (x, y, z) => { const v = noise(x * 2.4 + d, y * 2.4, z * 2.4); return mix3([.03, .035, .20], [.36, .12, .50], smooth(-.1, .7, v)); } }); s.in([d * 1.55, 0, 0], [.3, 0, d * .35], 1, () => s.tube(ringOf(.80, .05, 40), GOLD, LOOK.gold, { n: 8, flat: .4 })); const rnd = random(d + 9); for (let i = 0; i < 16; i++) { const a = rnd() * TAU, y = rnd() * 2 - 1, q = Math.sqrt(1 - y * y); s.ball([d * 1.55 + q * sin(a) * .58, y * .58, q * cos(a) * .58], .022, [1, .9, .6], LOOK.glow, { n: 6 }); } } }
  return s.pack();
}

const METAL = { 10: [.60, .27, .12], 20: [.52, .62, .78], 30: GOLD, 40: [1, .8, .5] };
function medal(s, level, who) {
  const c = METAL[level];
  for (const d of [-1, 1]) s.sheet(1, 8, (u, v) => { const x = d * mix(.24, .05, v) + (u - .5) * .17, y = mix(.62, .16, v); return [[x, y, .015 + .015 * d + .01 * sin(v * 6)], u < .5 ? RED : [.62, .03, .04]]; }, RED, LOOK.felt, { flip: false }).sheet(1, 1, (u, v) => [[d * mix(.24, .05, v) + (u - .5) * .17, mix(.62, .16, v), -.01]], RED, LOOK.felt, { flip: true });
  s.in([0, -.14, .03], [Math.PI / 2, 0, 0], 1, () => { s.lathe([[0, -.035], [.29, -.035], [.31, 0], [.29, .035], [.25, .035], [.24, .015], [0, .015]], c, LOOK.gold, { n: 40, paint: level === 40 ? (u, v) => v > .3 ? [0, 1, 2].map(i => .06 + .94 * (.5 + .5 * cos((u + i / 3) * TAU)) ** 1.6) : c : undefined }); });
  if (who === "santa") star5(s, [0, -.14, .055], .17, .045, mix3(c, [1, .95, .8], .4), LOOK.gold); else for (const d of [-1, 1]) s.ball([d * .065, -.14, .055], [.055, .12, .03], mix3(c, [1, .95, .8], .3), LOOK.gold, { n: 14 });
  s.ball([0, .17, .02], .05, GOLD, LOOK.gold, { n: 12 }); holly(s, [0, .20, .06], .8);
}
function trophy(s, who) {
  s.box([0, .10, 0], [.26, .10, .26], .03, RED, LOOK.shine); s.box([0, .215, 0], [.21, .025, .21], .015, GOLD, LOOK.gold);
  s.lathe([[0, .24], [.17, .24], [.15, .28], [.05, .34], [.045, .42], [.08, .45], [.05, .48], [.16, .56], [.25, .70], [.28, .88], [.30, .90], [.28, .92], [.25, .90], [.20, .72], [0, .60]], GOLD, LOOK.gold, { n: 40 });
  for (const d of [-1, 1]) s.tube([[d * .26, .84, 0, .024], [d * .42, .82, 0, .026], [d * .42, .66, 0, .026], [d * .22, .60, 0, .022]], GOLD, LOOK.gold, { seg: 14, n: 8 });
  bow(s, [0, .72, .26], .5);
  if (who === "santa") star5(s, [0, 1.12, 0], .24, .08, [1, .82, .4], { rough: .25, metal: .6, glow: .5 }); else for (const d of [-1, 1]) s.ball([d * .085, 1.06, 0], [.08, .19, .06], [1, .82, .4], { rough: .25, glow: .45 }, { n: 16 });
}

const ITEMS = {
  santa: {
    2: s => { s.in([-.2, .13, 0], [0, .5, 0], .9, () => dumbbell(s, 2)); s.in([.22, .13, .28], [0, -.35, 0], .9, () => dumbbell(s, 2)); },
    5: s => { // 쿠키와 우유
      s.lathe([[0, .74], [.44, .74], [.46, .78], [.44, .82], [0, .82]], WOOD, LOOK.wood, { n: 32 }); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .4; s.tube([[sin(a) * .3, .76, cos(a) * .3, .045], [sin(a) * .40, 0, cos(a) * .40, .035]], DARK, LOOK.wood, { n: 8 }); }
      s.lathe([[0, .825], [.22, .83], [.31, .87], [.32, .88], [.30, .88], [.20, .845], [0, .845]], WHITE, LOOK.shine, { n: 32 }); s.tube(ringOf(.315, .010, 30, .88), GOLD, LOOK.gold, { n: 6 });
      for (const [x, z, y, r] of [[-.08, .06, .87, .11], [.10, .04, .87, .10], [0, -.09, .87, .105], [.02, .03, .915, .105]]) s.in([x, y, z], [], 1, () => {
        s.lathe([[0, -.02], [r, -.02], [r * 1.05, 0], [r * .95, .022], [0, .03]], [.52, .24, .075], LOOK.matte, { n: 18 });
        for (let i = 0; i < 4; i++) { const a = i * 1.7 + x * 20; s.ball([sin(a) * r * .55, .028, cos(a) * r * .55], .017, [.09, .03, .012], LOOK.matte, { n: 8 }); }
      });
      s.lathe([[0, .825], [.085, .825], [.10, 1.12], [.092, 1.12], [.088, 1.07], [0, 1.07]], [.95, .93, .90], LOOK.shine, { n: 22 }); 
    },
    7: s => { for (let k = 0; k < 3; k++) s.tube(Array.from({ length: 41 }, (_, i) => { const a = i / 40 * TAU; return [(.30 + k * .035) * sin(a), (.42 + k * .04) * cos(a) - .1, .05 + k * .045 + .02 * sin(a * 3 + k), .026]; }), WHITE, LOOK.felt, { n: 8, paint: twist(16) }); for (const d of [-1, 1]) s.tube([[d * .10, -.50, .14, .04], [d * .17, -.88, .16, .055]], RED, LOOK.shine, { n: 12 }).ball([d * .17, -.90, .16], .06, GOLD, LOOK.gold, { n: 12 }); s.box([0, .38, .03], [.09, .05, .10], .03, GOLD, LOOK.gold); bow(s, [0, .40, .16], .7); },
    12: s => { // 눈사람 샌드백
      s.lathe([[0, 0], [.46, 0], [.48, .05], [.42, .13], [.18, .17], [0, .17]], [.24, .09, .03], LOOK.shine, { n: 32 }); s.tube(ringOf(.45, .025, 32, .08), GOLD, LOOK.gold, { n: 8 }); const snow = [.86, .89, .97];
      s.ball([0, .60, 0], [.50, .47, .48], snow, LOOK.matte, { n: 32 }); s.ball([0, 1.28, 0], [.37, .36, .36], snow, LOOK.matte, { n: 28 });
      for (const d of [-1, 1]) { s.ball([d * .12, 1.36, .325], [.036, .046, .03], [.01, .008, .01], LOOK.shine, { n: 12 }); s.ball([d * .20, 1.24, .285], [.055, .035, .03], [.85, .20, .20], LOOK.matte, { n: 10 }); s.tube([[d * .44, .78, .10, .028], [d * .66, .98, .18, .022], [d * .78, 1.10, .2, .012]], DARK, LOOK.wood, { n: 6 }); s.ball([d * .70, 1.03, .19], .11, RED, LOOK.felt, { n: 14 }); }
      s.tube([[0, 1.28, .33, .045], [.04, 1.26, .60, .006]], [.90, .24, .02], LOOK.matte, { n: 10 }); for (const y of [.52, .72]) s.ball([0, y, .47], .038, [.01, .008, .01], LOOK.shine, { n: 10 });
      s.tube(ringOf(.29, .085, 26, 1.0), [.05, .22, .10], LOOK.felt, { n: 10 }); s.tube([[.18, .98, .28, .07], [.24, .74, .44, .075], [.22, .52, .50, .07]], [.05, .22, .10], LOOK.felt, { seg: 8, n: 8, flat: .5 });
      s.tube([[0, 1.52, 0, .31], [0, 1.68, 0, .26], [.05, 1.88, 0, .15], [.22, 1.94, 0, .07]], RED, LOOK.felt, { seg: 12, n: 20 }); s.tube(ringOf(.30, .06, 24, 1.54), WHITE, LOOK.fur, { n: 8 }); s.ball([.27, 1.92, 0], .09, WHITE, LOOK.fur, { n: 14 });
    },
    17: s => { // 굴뚝 철봉
      const brick = (x, y0, y1, w) => { const rows = Math.round((y1 - y0) / .20); for (let j = 0; j < rows; j++) for (let i = 0; i < 2; i++) { const id = (j * 7 + i * 3 + (x > 0 ? 5 : 0)) % 5; s.box([x + (i - .5) * w + (j % 2 ? .05 : -.05), y0 + (j + .5) * .20, 0], [w * .47, .092, .20], .02, mix3([.34, .055, .030], [.50, .12, .06], id / 4), LOOK.matte); } s.box([x, (y0 + y1) / 2, 0], [w * .94, (y1 - y0) / 2, .17], .02, [.55, .47, .40], LOOK.matte, { shade: .6 }); };
      for (const d of [-1, 1]) { brick(d * .95, 0, 3.6, .24); s.box([d * .95, 3.66, 0], [.33, .07, .27], .03, [.40, .30, .24], LOOK.matte); s.ball([d * .95, 3.76, 0], [.36, .12, .29], [.88, .92, 1], LOOK.matte, { n: 20 }); s.box([d * .95, .05, 0], [.36, .06, .3], .03, [.40, .30, .24], LOOK.matte); bow(s, [d * .95, 2.6, .24], .9); }
      s.in([0, 3.25, 0], [], 1, () => bar(s, .8, .05, GOLD, LOOK.gold)); s.in([0, 3.25, 0], [], 1, () => bar(s, .5, .058, RED, LOOK.felt, twist(7)));
    },
    24: s => s.in([0, .42, 0], [0, .35, 0], 1, () => { bar(s, .55, .07); for (const d of [-1, 1]) { plate(s, d * .42, .42, .11, RED); plate(s, d * .64, .32, .09, [.04, .17, .075]); s.in([d * .53, 0, 0], [0, 0, Math.PI / 2], 1, () => s.tube(ringOf(.35, .05, 26), WHITE, LOOK.fur, { n: 8 })); } }),
    27: s => { // 썰매 벤치
      for (const d of [-1, 1]) { s.tube([[-1.0, .30, d * .32, .032], [-.95, .10, d * .32, .036], [-.6, .05, d * .32, .036], [.7, .05, d * .32, .036], [1.05, .14, d * .32, .036], [1.16, .40, d * .32, .034], [.98, .48, d * .32, .030], [.92, .36, d * .32, .026]], GOLD, LOOK.gold, { seg: 40, n: 10 }); for (const x of [-.55, .45]) s.tube([[x, .06, d * .32, .028], [x, .44, d * .30, .028]], GOLD, LOOK.gold, { n: 8 }); }
      s.box([-.05, .47, 0], [.85, .06, .36], .04, WOOD, LOOK.wood); s.box([.05, .58, 0], [.74, .09, .32], .08, RED, LOOK.felt); s.in([-.88, .86, 0], [0, 0, .5], 1, () => { s.box([0, 0, 0], [.08, .46, .32], .07, RED, LOOK.felt); s.box([-.09, 0, 0], [.03, .48, .34], .03, WOOD, LOOK.wood); for (const y of [-.2, .02, .24]) for (const z of [-.14, .14]) s.ball([.085, y, z], .022, GOLD, LOOK.gold, { n: 8 }); }); s.tube([[-.66, .60, .32, .06], [.76, .60, .32, .06]], WHITE, LOOK.fur, { n: 8 });
    },
    34: s => { // 빙산 역기
      for (const x of [-.62, .62]) { s.box([x, .45, 0], [.05, .45, .05], .02, GOLD, LOOK.gold); s.box([x, .04, 0], [.08, .04, .30], .03, GOLD, LOOK.gold); }
      s.in([0, .96, 0], [], 1, () => { bar(s, 1.0, .045, RED, LOOK.shine, twist(10)); for (const d of [-1, 1]) { const rnd = random(d + 4), rough = Array.from({ length: 40 }, () => .8 + .4 * rnd()); s.in([d * 1.02, 0, 0], [0, 0, Math.PI / 2], 1, () => s.sheet(8, 4, (u, v) => { const j = Math.round(v * 4), i = Math.round(u * 8) % 8, r = [0, .40, .52, .38, 0][j] * rough[j * 8 + i], a = -i / 8 * TAU; return [[r * sin(a), (v - .5) * .56, r * cos(a)], mix3([.30, .62, .86], [.80, .93, 1], rough[j * 8 + i] - .6)]; }, [.5, .8, 1], { ...LOOK.ice, sheen: .9 }, { flat: true })); } });
    },
    44: s => s.in([0, .62, 0], [-.18, 0, .2], 1, () => { // 달 원판
      // crescent: an outer arc and a shallower inner arc that meet at the two horns
      const horn = .95, outer = u => { const a = mix(horn, TAU - horn, u); return [cos(a) * .6, sin(a) * .6]; }, hx = .6 * cos(horn), hy = .6 * sin(horn), cx = .30, r = Math.hypot(hx - cx, hy), h = Math.atan2(hy, hx - cx), inner = u => { const a = mix(h, TAU - h, u); return [cx + cos(a) * r, sin(a) * r]; };
      s.sheet(44, 12, (u, v) => { const a = v * TAU, w = .5 - .5 * cos(a), p = outer(u), q = inner(u); return [[mix(p[0], q[0], w), mix(p[1], q[1], w), sin(a) * .12 * sin(u * Math.PI) ** .6]]; }, [1, .78, .36], { rough: .3, metal: .7 });
      s.ball([-.42, 0, .11], .06, RED, LOOK.shine); bow(s, [-.22, .44, .10], .7);
    }),
    47: s => { // 엘프 코치
      const skin = [.84, .44, .28], green = [.05, .24, .08]; for (const d of [-1, 1]) { s.tube([[d * .12, .30, 0, .085], [d * .14, .12, .05, .08]], RED, LOOK.felt, { n: 10, paint: (u, v) => v * 3 % 1 < .5 ? RED : WHITE }); s.ball([d * .15, .07, .12], [.09, .07, .16], [.05, .20, .07], LOOK.felt, { n: 14 }); s.tube([[d * .15, .32, .27, .035], [d * .16, .14, .30, .001]], GOLD, LOOK.gold, { n: 6 }); s.tube([[d * .20, .66, 0, .075], [d * .36, .56, .10, .065], [d * .24, .50, .24, .055]], green, LOOK.felt, { seg: 10, n: 10 }); s.ball([d * .22, .50, .26], .07, WHITE, LOOK.felt, { n: 12 }); }
      s.lathe([[0, .22], [.27, .24], [.25, .34], [.17, .55], [.15, .72], [0, .76]], green, LOOK.felt, { n: 24 }); s.tube(ringOf(.215, .035, 24, .42), DARK, LOOK.shine, { n: 8 }); s.box([0, .42, .22], [.05, .045, .02], .012, GOLD, LOOK.gold); s.tube(ringOf(.27, .045, 24, .25), WHITE, LOOK.fur, { n: 8 }); s.tube([[.05, .66, .19, .016], [0, .50, .25, .014]], [.9, .85, .8], LOOK.shine, { n: 6 }); s.ball([0, .48, .26], [.035, .035, .03], GOLD, LOOK.gold, { n: 10 });
      s.ball([0, .98, 0], [.27, .25, .25], skin, LOOK.matte, { n: 26, paint: (x, y, z) => mix3(skin, [.85, .14, .09], .65 * Math.exp(-(((Math.abs(x) - .52) / .2) ** 2 + ((y + .22) / .18) ** 2)) * (z > 0 ? 1 : 0)) });
      for (const d of [-1, 1]) { s.tube([[d * .24, .98, -.02, .07], [d * .36, 1.04, -.04, .05], [d * .48, 1.12, -.06, .008]], skin, LOOK.matte, { n: 8, flat: .6 }); s.ball([d * .10, 1.00, .225], [.040, .050, .028], [.015, .010, .008], LOOK.shine, { n: 12 }); s.ball([d * .10 - .012, 1.018, .252], .010, [1, 1, 1], LOOK.glow, { n: 6 }); }
      s.ball([0, .94, .255], .034, [.86, .30, .20], LOOK.matte, { n: 10 }); s.tube([[-.07, .875, .232, .011], [0, .855, .243, .013], [.07, .875, .232, .011]], [.30, .03, .02], LOOK.matte, { seg: 8, n: 6 }); s.tube([[0, 1.10, 0, .25], [0, 1.26, -.01, .19], [-.08, 1.42, 0, .10], [-.24, 1.44, 0, .035]], green, LOOK.felt, { seg: 12, n: 18 }); s.tube(ringOf(.245, .045, 24, 1.11), WHITE, LOOK.fur, { n: 8 }); s.ball([-.28, 1.43, 0], .05, GOLD, LOOK.gold, { n: 12 });
    },
    50: s => s.in([0, 0, 0], [], 1.15, () => trophy(s, "santa")),
  },
  reindeer: {
    2: s => { // 당근 바구니
      s.lathe([[0, .02], [.26, .02], [.30, .10], [.36, .38], [.33, .38], [.28, .12], [0, .12]], [.46, .22, .07], LOOK.matte, { n: 32, paint: (u, v, y) => (Math.floor(u * 32) + Math.floor(y * 22)) % 2 ? [.52, .27, .09] : [.36, .16, .05] }); s.tube(ringOf(.355, .045, 28, .39), WHITE, LOOK.fur, { n: 8 });
      s.tube([[-.35, .38, 0, .025], [-.30, .72, 0, .025], [0, .88, 0, .025], [.30, .72, 0, .025], [.35, .38, 0, .025]], [.46, .22, .07], LOOK.matte, { seg: 20, n: 8 }); const rnd = random(3);
      for (let i = 0; i < 9; i++) { const a = i / 8 * TAU, r = i === 8 ? 0 : .19, x = sin(a) * r, z = cos(a) * r; s.in([x, .40, z], [cos(a) * .5 * (r > 0), 0, -sin(a) * .5 * (r > 0)], 1, () => { s.tube([[0, -.22, 0, .02], [0, -.05, 0, .055], [0, .13, 0, .075], [0, .18, 0, .04]], [.92, .27, .02], LOOK.matte, { seg: 8, n: 10 }); for (let k = 0; k < 4; k++) { const q = k * 1.6 + rnd(); s.tube([[0, .16, 0, .016], [sin(q) * .05, .28, cos(q) * .05, .024], [sin(q) * .13, .38 + rnd() * .06, cos(q) * .13, .005]], [.10, .36, .07], LOOK.matte, { seg: 5, n: 5 }); } }); } bow(s, [0, .26, .35], .8);
    },
    5: s => { s.box([0, .40, .02], [.42, .07, .05], .03, WOOD, LOOK.wood); for (const x of [-.3, 0, .3]) s.ball([x, .37, .12], .035, GOLD, LOOK.gold, { n: 10 }); s.tube(Array.from({ length: 29 }, (_, i) => { const a = (i / 28 - .5) * 5.4; return [sin(a) * .30, -.10 - cos(a) * .42, .10, .045]; }), RED, LOOK.felt, { n: 10, flat: .5 }); for (let i = 0; i < 7; i++) { const a = (i / 6 - .5) * 3.6; s.ball([sin(a) * .31, -.12 - cos(a) * .43, .16], .058, GOLD, LOOK.gold, { n: 14 }); } bow(s, [0, .34, .15], .7); },
    7: s => s.in([0, .24, 0], [], 1, () => { // 끄는 타이어
      const tread = Array.from({ length: 61 }, (_, i) => { const a = i / 60 * TAU; return [.40 * sin(a), 0, .40 * cos(a), .19 + (i % 3 ? .012 : 0)]; }); s.tube(tread, [.028, .026, .030], LOOK.matte, { n: 14 }); s.tube(ringOf(.40, .05, 40, .20), [.85, .82, .78], LOOK.matte, { n: 8, flat: .3 }); s.tube([[.30, .16, .30, .035], [.55, .06, .55, .035], [.62, -.18, .85, .035], [.30, -.20, 1.05, .035], [.05, -.20, .92, .035]], RED, LOOK.felt, { seg: 30, n: 8, paint: twist(12) }); bow(s, [.28, .22, .30], .9); }),
    12: s => { // 눈밭 트랙
      s.sheet(14, 34, (u, v) => { const x = (u - .5) * 1.25, z = (v - .5) * 5.2, lane = Math.min(Math.abs(u - .1), Math.abs(u - .5), Math.abs(u - .9)); return [[x + .22 * sin(v * 3), .035 + .008 * noise(x * 6, z * 6, 1), z], lane < .025 ? WHITE : mix3([.42, .015, .02], [.50, .03, .03], v)]; }, RED, LOOK.matte, { flip: true }); for (const d of [-1, 1]) s.tube(Array.from({ length: 27 }, (_, i) => { const v = i / 26; return [d * .68 + .22 * sin(v * 3), .05, (v - .5) * 5.2, .085 + .035 * noise(i * .9, d, 3)]; }), [.88, .92, 1], LOOK.matte, { n: 10 });
    },
    17: s => { for (const d of [-1, 1]) { s.tube([[d * .72, 0, 0, .045], [d * .72, 1.02, 0, .045]], WHITE, LOOK.shine, { n: 12, seg: 16, paint: twist(5) }); s.ball([d * .72, 1.08, 0], .075, GOLD, LOOK.gold, { n: 14 }); s.box([d * .72, .04, 0], [.07, .04, .28], .03, GOLD, LOOK.gold); bow(s, [d * .72, .86, .07], .65); } const rnd = random(2); for (let i = 0; i < 11; i++) { const x = (i / 10 - .5) * 1.3; s.ball([x, .84 + .05 * sin(i * 2.4), .02 * cos(i * 3)], [.14 + .04 * rnd(), .13 + .05 * rnd(), .14], [.90, .93, 1], LOOK.matte, { n: 16 }); } },
    24: s => s.in([0, .66, 0], [-.10, -.25, 0], 1, () => { // 별 건초
      const straw = (u, v) => mix3([.72, .42, .09], [.95, .68, .22], .5 + .5 * noise(u * 90, v * 7, 2)), pt = (a, r) => { const k = ((a / TAU * 5) % 1 + 1) % 1, q = Math.abs(k - .5) * 2; return r * mix(.50, 1, q ** 1.3); };
      s.sheet(60, 14, (u, v) => { const a = -u * TAU, q = (v - .5) * Math.PI, r = pt(a, .66) * cos(q) ** .6; return [[r * sin(a), r * cos(a), sin(q) * .24], straw(u, v)]; }, GOLD, { rough: .9, fur: .045 }); s.tube(Array.from({ length: 41 }, (_, i) => { const a = i / 40 * TAU, r = pt(a, .66) * .80; return [r * sin(a), r * cos(a), .19, .018]; }), RED, LOOK.felt, { n: 6 }); bow(s, [0, 0, .28], 1.0); }),
    34: s => { s.lathe([[0, 0], [.22, 0], [.24, .05], [.10, .10], [0, .10]], GOLD, LOOK.gold, { n: 24 }); s.tube([[0, .05, 0, .035], [0, 2.7, 0, .032]], WOOD, LOOK.wood, { n: 10 }); s.ball([0, 2.76, 0], .08, GOLD, LOOK.gold); s.sheet(16, 8, (u, v) => { const cut = (1 - 2 * Math.abs(v - .5)) * .22 * u; const x = -.04 - u * 1.25 + cut, y = 2.58 - v * .78 - .10 * sin(u * 3); return [[x, y, .10 * sin(u * 6.5) * u], RED]; }, RED, LOOK.felt, { flip: true }).sheet(16, 8, (u, v) => { const cut = (1 - 2 * Math.abs(v - .5)) * .22 * u; const x = -.04 - u * 1.25 + cut, y = 2.58 - v * .78 - .10 * sin(u * 3); return [[x, y, .10 * sin(u * 6.5) * u - .004]]; }, RED, LOOK.felt); star5(s, [-.42, 2.14, .11], .15, .03, [1, .85, .45], { rough: .4, glow: .6 }); for (let i = 0; i < 3; i++) s.tube([[-.52 - i * .02, 2.18 - i * .06, .11, .016], [-.98, 2.24 - i * .09, .06, .003]], [1, .85, .45], { rough: .4, glow: .5 }, { n: 6 }); },
    44: s => mobile(s, .62, 6, 1), 47: s => mobile(s, 1.02, 11, 2),
    50: s => s.in([0, 0, 0], [], 1.15, () => trophy(s, "reindeer")),
  },
};
/** 별자리 천장 장식: hangs from y = 0 */
function mobile(s, size, count, rings) {
  s.lathe([[0, 0], [.12, 0], [.14, -.05], [.05, -.09], [0, -.09]].reverse(), GOLD, LOOK.gold, { n: 20 }); s.tube([[0, -.05, 0, .010], [0, -.45, 0, .010]], GOLD, LOOK.gold, { n: 6 }); const pts = [], rnd = random(count);
  for (let k = 0; k < rings; k++) s.in([0, -.55 - k * .28, 0], [.18 - k * .3, 0, .12], 1, () => s.tube(ringOf(size * (1 - k * .38), .018, 40), GOLD, LOOK.gold, { n: 8 }));
  for (let i = 0; i < count; i++) { const a = i / count * TAU * (rings === 2 ? 2 : 1), r = size * (i % 2 && rings === 2 ? .62 : 1), y = -.95 - rnd() * .55 * size - (i % 2) * .2, p = [sin(a) * r, y, cos(a) * r]; pts.push(p); s.tube([[p[0], -.55, p[2], .005], [...p, .005]], GOLD, LOOK.gold, { n: 5 }); star5(s, p, .10 + .05 * rnd(), .035, [1, .86, .45], { rough: .3, glow: .7 }, rnd()); }
  for (let i = 0; i + 1 < pts.length; i++) s.tube([[...pts[i], .006], [...pts[i + 1], .006]], [.65, .80, 1], { rough: .4, glow: .6 }, { n: 5 });
}

/** where each prize stands: [x, y, z, turn, scale]; the reindeer's side mirrors unless it has its own row */
export const PLACE = {
  santa: { 2: [-2.75, 0, 1.75, .1, .95], 5: [-3.0, 0, .85, .2, 1], 7: [-3.0, 3.42, -3.12, 0, .95], 10: [-3.42, 5.55, -3.1, 0, .95], 12: [-2.80, 0, -1.75, .30, 1.2], 17: [-2.35, 0, -2.75, .05, 1], 20: [-2.62, 5.55, -3.1, 0, .95], 24: [-1.55, 0, 2.45, .2, .8], 27: [-3.35, 0, -.55, .95, .95], 30: [-3.42, 4.45, -3.1, 0, .95], 34: [-.85, 0, -2.55, 0, .95], 40: [-2.62, 4.45, -3.1, 0, .95], 44: [-3.50, 0, -2.6, .25, 1.0], 47: [-.42, 0, -1.55, .25, .95], 50: [-.62, 1.62, -3.05, 0, .8] },
  reindeer: { 2: [2.75, 0, 1.80, -.2, 1.0], 5: [3.0, 3.42, -3.12, 0, 1.05], 7: [3.02, 0, .35, -.4, .85], 10: [2.62, 5.55, -3.1, 0, .95], 12: [1.55, 0, .15, .05, 1], 17: [2.35, 0, -2.45, -.08, 1.05], 20: [3.42, 5.55, -3.1, 0, .95], 24: [3.25, 0, -1.10, -.35, .95], 30: [2.62, 4.45, -3.1, 0, .95], 34: [3.72, 0, -2.45, 0, 1.15], 40: [3.42, 4.45, -3.1, 0, .95], 44: [1.65, 8.0, -.8, 0, 1], 47: [1.45, 8.0, -.8, 0, 1], 50: [.62, 1.62, -3.05, 0, .8] },
};
export function buildItem(level, who, fine = 1) {
  const s = new Shape(fine < .8 ? .75 : 1);
  if (METAL[level]) medal(s, level, who); else ITEMS[who][level]?.(s);
  return s.pack();
}

// ── the room itself ──
export const WINDOW = { x: 1.45, y0: 1.75, y1: 4.7 };
export function buildRoom(gold = false) {
  const s = new Shape(1), trim = gold ? GOLD : [.42, .19, .065], trimLook = gold ? LOOK.gold : LOOK.wood, Zb = -3.4, W = 4.35, H = 8.5, wood = (axis, look = trimLook) => ({ kind: gold ? 0 : 4, tag: axis });
  const plane = (a, b, c, color, kind, tag = 0, look = LOOK.matte) => s.sheet(1, 1, (u, v) => [add(add(a, b, u), c, v)], color, look, { kind, tag });
  plane([-9, 0, 9], [18, 0, 0], [0, 0, -12.5], WOOD, 1, 0, { rough: .35 });
  plane([-W, 1.55, Zb], [W * 2, 0, 0], [0, H - 1.55, 0], [.66, .44, .27], 2); plane([-W, 0, Zb], [W * 2, 0, 0], [0, 1.6, 0], [.34, .018, .022], 3, 1);
  for (const d of [-1, 1]) { const at = d < 0 ? [-W, 0, 8] : [W, 0, Zb], run = d < 0 ? [0, 0, Zb - 8] : [0, 0, 8 - Zb]; plane(add(at, [0, 1.55, 0]), run, [0, H - 1.55, 0], [.58, .37, .22], 2); plane(at, run, [0, 1.6, 0], [.32, .016, .020], 3, 1); }
  plane([-W, H, Zb], [W * 2, 0, 0], [0, 0, 11.4], [.16, .055, .020], 4, 0);
  // wainscot: rail, skirting, raised panels
  s.box([0, 1.60, Zb + .06], [W, .06, .08], .03, trim, trimLook, wood(0)); s.box([0, .11, Zb + .05], [W, .11, .06], .03, trim, trimLook, wood(0));
  for (const x of [-3.72, -2.78, 2.78, 3.72, -.95, 0, .95]) { const w = Math.abs(x) > 2 ? .38 : .40; for (const [cx, cy, hx, hy] of [[x, 1.38, w, .022], [x, .36, w, .022], [x - w, .87, .022, .51], [x + w, .87, .022, .51]]) s.box([cx, cy, Zb + .02], [hx, hy, .025], .012, GOLD, LOOK.gold); }
  for (const d of [-1, 1]) { s.box([d * (W - .05), 1.60, 2.2], [.08, .06, 5.6], .03, trim, trimLook, wood(2)); s.box([d * (W - .04), .11, 2.2], [.06, .11, 5.6], .03, trim, trimLook, wood(2)); }
  // posts, brackets and ceiling beams
  for (const d of [-1, 1]) for (const [x, z, w] of [[1.98, Zb + .14, .17], [W - .12, Zb + .14, .18], [W - .12, .9, .18]]) { s.box([d * x, H / 2, z], [w, H / 2, w], .04, WOOD, LOOK.wood, { kind: 4, tag: 1 }); s.box([d * x, .16, z], [w + .06, .16, w + .06], .04, trim, trimLook, wood(1)); s.box([d * x, 6.35, z], [w + .05, .07, w + .05], .03, trim, trimLook, wood(0)); }
  for (const z of [Zb + .2, -1.4, .9]) { s.box([0, H - .20, z], [W, .19, .17], .05, WOOD, LOOK.wood, { kind: 4, tag: 0 }); for (const d of [-1, 1]) s.tube([[d * (W - .1), 6.5, z, .14], [d * (W - .75), 7.35, z, .13], [d * (W - 1.75), H - .32, z, .13]], WOOD, LOOK.wood, { seg: 12, n: 12, kind: 4, tag: 1 }); }
  // the arched window
  const { x: wx, y0, y1 } = WINDOW, arch = (k, z, r) => { const rows = [[-wx * k, y0, z, r]]; for (let i = 0; i <= 24; i++) { const a = Math.PI * (1 - i / 24); rows.push([cos(a) * wx * k, y1 + sin(a) * wx * k, z, r]); } rows.push([wx * k, y0, z, r]); return rows; };
  const edge = arch(1, Zb + .05, 0); edge.push(edge[0]); s.sheet(edge.length - 1, 1, (u, v) => { const p = edge[Math.round(u * (edge.length - 1))]; return [v < .5 ? [p[0], p[1], p[2]] : [0, y0 + 1.6, p[2]]]; }, [.1, .1, .3], LOOK.shine, { kind: 5, flip: true });
  s.tube(arch(1.02, Zb + .12, .115), trim, trimLook, { n: 10, ...wood(1) }); s.tube(arch(.60, Zb + .10, .045).slice(0, -1).slice(1), trim, trimLook, { n: 8, ...wood(1) });
  for (const x of [-.52, .52]) s.box([x, (y0 + y1) / 2, Zb + .10], [.040, (y1 - y0) / 2, .045], .02, trim, trimLook, wood(1)); for (const y of [y0 + 1.0, y0 + 2.0, y1]) s.box([0, y, Zb + .10], [wx, .040, .045], .02, trim, trimLook, wood(0));
  for (const a of [.30, .70]) s.tube([[cos(a * Math.PI) * wx * .6, y1 + sin(a * Math.PI) * wx * .6, Zb + .10, .035], [cos(a * Math.PI) * wx, y1 + sin(a * Math.PI) * wx, Zb + .10, .035]], trim, trimLook, { n: 8 });
  s.box([0, y0 - .06, Zb + .24], [wx + .28, .07, .28], .04, trim, trimLook, wood(0));
  // snow resting in the panes
  const rnd = random(12), snow = [.80, .87, 1]; for (const [cx, w, y] of [[-.98, .42, y0], [0, .46, y0], [.98, .42, y0], [-.98, .42, y0 + 1.04], [.98, .42, y0 + 1.04], [0, .46, y0 + 1.04], [0, .46, y0 + 2.04], [-.98, .42, y0 + 2.04], [.98, .42, y0 + 2.04]]) s.ball([cx, y + .02, Zb + .10], [w, .06 + .07 * rnd(), .05], snow, LOOK.matte, { n: 16 });
  // lanterns, hanging lamp, rug
  for (const d of [-1, 1]) s.in([d * 1.98, 4.5, Zb + .42], [], 1, () => { s.tube([[0, .55, -.1, .022], [0, .64, .05, .022], [0, .50, .12, .02], [0, .40, .12, .015]], GOLD, LOOK.gold, { seg: 12, n: 8 }); s.lathe([[0, .42], [.05, .38], [.17, .28], [.19, .25], [.15, .25]].reverse(), DARK, LOOK.shine, { n: 6 }); s.lathe([[.10, -.22], [.14, .25]], [1, .62, .22], LOOK.glow, { n: 16, kind: 6 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; s.tube([[sin(a) * .11, -.22, cos(a) * .11, .012], [sin(a) * .155, .25, cos(a) * .155, .012]], DARK, LOOK.shine, { n: 5 }); } s.lathe([[0, -.30], [.06, -.28], [.13, -.24], [.12, -.21], [0, -.21]], DARK, LOOK.shine, { n: 12 }); });
  s.in([0, 6.95, .2], [], 1, () => { s.tube([[0, .4, 0, .018], [0, 1.6, 0, .018]], GOLD, LOOK.gold, { n: 6 }); s.lathe([[.62, -.10], [.63, -.07], [.55, .06], [.32, .24], [.12, .34], [.08, .46], [0, .48]], trim, LOOK.gold, { n: 36 }); s.lathe([[.60, -.09], [.50, .04], [.10, .28]], [1, .75, .4], LOOK.matte, { n: 30, flip: true }); s.ball([0, -.02, 0], .15, [1, .78, .40], LOOK.glow, { n: 18, kind: 6 }); });
  s.sheet(48, 1, (u, v) => { const a = u * TAU, r = v; return [[cos(a) * 3.05 * r, .022, 1.05 - sin(a) * 1.55 * r]]; }, RED, LOOK.matte, { kind: 8, flip: true });
  // fairy lights on the garland path
  let n = 0; for (const path of GARLANDS) { const pts = spline(path, 60); for (let i = 2; i < 60; i += 4) { const p = pts[i], a = i * 2.4, tint = [[1, .28, .16], [1, .75, .22], [.35, 1, .45], [.40, .62, 1]][n % 4]; s.ball([p[0] + cos(a) * p[3] * 1.5, p[1] + sin(a) * p[3] * 1.4, p[2] + p[3] * 1.5], .038, tint, LOOK.shine, { n: 8, kind: 7, tag: n++ % 250 }); } }
  return s.pack();
}
const GARLANDS = [
  Array.from({ length: 15 }, (_, i) => { const a = Math.PI * (1.12 - i / 14 * 1.24); return [cos(a) * 1.72, 4.7 + sin(a) * 1.72, -3.18, .085]; }),
  [[-4.2, 7.3, -3.0, .09], [-3.6, 6.72, -3.0, .10], [-2.9, 6.62, -3.0, .10], [-2.0, 7.2, -3.0, .09]], [[2.0, 7.2, -3.0, .09], [2.9, 6.62, -3.0, .10], [3.6, 6.72, -3.0, .10], [4.2, 7.3, -3.0, .09]],
  [[-4.1, 8.1, 1.1, .11], [-2.6, 7.35, 1.1, .13], [-1.0, 7.75, 1.1, .11], [0, 8.2, 1.1, .10], [1.0, 7.75, 1.1, .11], [2.6, 7.35, 1.1, .13], [4.1, 8.1, 1.1, .11]],
];
/** pine garlands are fur coloured green; berries, a bow and cones sit in them */
export function buildGarland(gold = false) {
  const s = new Shape(1), rnd = random(8);
  GARLANDS.forEach((path, k) => { s.tube(path, GREEN, { rough: .9, sheen: .2, fur: .17 }, { seg: 46, n: 9, paint: (u, v) => mix3([.018, .085, .030], [.07, .20, .06], .5 + .5 * noise(v * 40, u * 6, k)) }); const pts = spline(path, 60); for (let i = 5; i < 58; i += 7) { const p = pts[i]; for (let b = 0; b < 3; b++) s.ball([p[0] + (rnd() - .5) * .16, p[1] + (rnd() - .5) * .16, p[2] + .19], .040, [.62, .012, .02], LOOK.shine, { n: 10 }); } if (gold) s.tube(spline(path, 46).map((p, i) => [p[0], p[1] - .16 - .05 * sin(i * .8), p[2] + .16, .022]), GOLD, LOOK.gold, { n: 6 }); });
  bow(s, [0, 6.42, -2.92], 1.9); for (const d of [-1, 1]) bow(s, [d * 2.05, 7.12, -2.8], 1.1);
  return s.pack();
}
