// 산타 모델: 체형 1~8은 GROW 표의 값만 다르다 (planning/santa-gym.md 3절). 얼굴 크기는 모든 단계에서 같다.
import { add, Bag, clamp, mix, mix3, noise, Part, random, smooth, spline, unit } from "./shape.mjs";

export const GROW = {
  stance: [.29, .33, .40, .47, .55, .62, .70, .75], hip: [1.00, 1.02, 1.07, 1.13, 1.19, 1.24, 1.29, 1.33],
  belt: [1.40, 1.43, 1.49, 1.56, 1.63, 1.69, 1.75, 1.79], sh: [2.08, 2.15, 2.28, 2.40, 2.52, 2.62, 2.72, 2.80],
  shx: [.54, .62, .71, .81, .92, 1.02, 1.12, 1.20], arm: [.195, .225, .258, .292, .328, .364, .402, .436],
  fore: [.17, .185, .212, .24, .272, .305, .345, .38], waist: [.70, .77, .70, .67, .65, .65, .67, .69],
  waisty: [.64, .74, .58, .51, .48, .49, .51, .53], chest: [.57, .66, .76, .86, .97, 1.07, 1.17, 1.25],
  chesty: [.44, .49, .52, .56, .61, .67, .73, .78], pec: [0, 0, .15, .45, .72, .88, 1.0, 1.08],
  thigh: [.24, .26, .285, .315, .35, .39, .43, .465], boot: [1.0, 1.02, 1.06, 1.11, 1.17, 1.23, 1.30, 1.35],
  hand: [1.10, 1.14, 1.20, 1.27, 1.35, 1.43, 1.52, 1.60], neck: [.12, .10, .08, .08, .10, .13, .17, .19],
  abd: [24, 27, 30, 32, 34, 36, 39, 41],
};
export const B = { ROOT: 0, HIPS: 1, BELLY: 2, CHEST: 3, HEAD: 4, JAW: 5, BEARD: 6, HAT: 7, TIP: 8, EYE: 9, UP: 11, LOW: 13, BROW: 15, MOUTH: 17, ARM: 18, BICEP: 20, FORE: 22, HAND: 24, THIGH: 26, SHIN: 28, COUNT: 30 };
export const HEAD_SIZE = 1.2;

const CREAM = [.88, .80, .69], RED = [.50, .008, .016], SKIN = [.78, .36, .22], BLUSH = [.80, .10, .065];
const LOOK = {
  velvet: { color: RED, rough: .78, sheen: .5 }, pants: { color: [.44, .008, .016], rough: .8, sheen: .6 }, mitten: { color: [.30, .006, .014], rough: .75, sheen: .7 },
  leather: { color: [.060, .024, .013], rough: .34 }, sole: { color: [.02, .010, .008], rough: .7 }, gold: { color: [1., .60, .17], rough: .24, metal: 1 },
  skin: { color: SKIN, rough: .46, skin: 1 }, white: { color: CREAM, rough: .95, sheen: .4 }, beard: { color: [.94, .89, .81], rough: .9, sheen: .4 },
  eye: { color: [.93, .90, .86], rough: 13 / 255 }, line: { color: [.085, .028, .015], rough: .6 }, crease: { color: [.42, .13, .075], rough: .6 }, dark: { color: [.13, .012, .014], rough: .6 }, tongue: { color: [.78, .17, .15], rough: .4, skin: .8 },
  teeth: { color: [.96, .92, .85], rough: .3 }, glint: { color: [1, 1, 1], glow: 1 },
};

/** Everything the animation needs to know about one body. */
export function rigOf(tier) {
  const g = Object.fromEntries(Object.entries(GROW).map(([k, v]) => [k, v[tier - 1]]));
  const arms = [-1, 1].map(s => {
    const a1 = g.abd * Math.PI / 180, a2 = a1 * .42, d1 = unit([s * Math.sin(a1), -Math.cos(a1), .10 + .03 * Math.max(0, 4 - tier)]), d2 = unit([s * Math.sin(a2) * .5, -Math.cos(a2), .34]);
    const sh = [s * g.shx, g.sh - .06, -.02], ul = .50 + .014 * tier, fl = .48 + .010 * tier, el = add(sh, d1, ul), wr = add(el, d2, fl), hand = add(wr, d2, .175 * g.hand);
    return { s, sh, el, wr, hand, d1, d2, ul, fl };
  });
  const head = [0, g.sh + .60 + .035 * Math.min(3, Math.max(0, tier - 3)), g.neck], eye = s => add(head, [s * .178, .098, .368], HEAD_SIZE);
  return { tier, g, arms, head, eyes: [eye(-1), eye(1)], legs: [-1, 1].map(s => ({ hip: [s * g.stance * .72, g.hip, 0], knee: [s * g.stance * .93, .74, .02], foot: [s * g.stance, .1, .05] })),
    chest: [0, g.belt + .12, -.05], waist: [0, g.belt, 0], hat: add(head, [-.03, .62, -.03], HEAD_SIZE), tip: add(head, [-.42, .92, 0], HEAD_SIZE), pom: add(head, [-.74, .56, .06], HEAD_SIZE), beard: add(head, [0, -.42, .16], HEAD_SIZE), mouth: add(head, [0, -.27, .56], HEAD_SIZE), top: head[1] + 1.2 * HEAD_SIZE };
}

export function buildSanta(tier, fine = 1) {
  const rig = rigOf(tier), { g } = rig, bag = new Bag(), R = v => v / fine;
  const { belt: by, sh: sy, shx: sx, chest: cx, chesty: cz, waist: wx, waisty: wz } = g;
  const cream = { ...LOOK.white, fur: .075 };

  // ── torso ──
  const T = new Part(R(.036), LOOK.velvet, B.CHEST);
  T.ell([0, by + .10, .05 + (tier === 2 ? .05 : 0)], [wx, .50, wz], {}).ell([0, sy - .30, 0], [cx * .93, .50, cz], { k: .30 })
    .cone([-sx * .84, sy - .10, -.02], [sx * .84, sy - .10, -.02], .20 + g.arm * .25, .20 + g.arm * .25, { k: .22 });
  if (tier >= 5) for (const s of [-1, 1]) T.cone([s * sx * .58, sy + .02, -.06], [0, sy + .26, -.04], .20 + .012 * tier, .24, { k: .2 });
  if (g.pec) for (const s of [-1, 1]) T.ell([s * cx * .40, sy - .25, cz * .50], [cx * .52, .34, .13 * g.pec + cz * .38], { k: .24 });
  T.cone([0, sy, 0], [0, sy + .35, g.neck], .3, .26, { k: .15 });
  // soft cloth: pleats held in by the belt, slow folds across the chest
  T.where((d, x, y, z) => Math.abs(d) > .16 ? d : d + .013 * Math.exp(-Math.max(y - by - .08, 0) / .16) * Math.sin(Math.atan2(x, z) * 17) + .013 * noise(x * 2.4, y * 2 + Math.abs(x) * 1.4, z * 1.6));
  T.weigh = p => {
    const c = smooth(by - .02, by + .5, p[1]), b = .85 * Math.exp(-(((p[1] - by - .06) / .36) ** 2)) * smooth(-.15, .30, p[2]) * (1 - smooth(4, 8, tier) * .5);
    return [[B.CHEST, c * (1 - b)], [B.HIPS, (1 - c) * (1 - b)], [B.BELLY, b]];
  };
  T.bounds();
  const hem = g.hip - .20, rx0 = wx * .985, rz0 = wz * .985 + .01, flare = .13 + .02 * tier;
  const skirtAt = (d, x, y, z) => {
    const t = clamp((by - y) / (by - hem), 0, 1.25), th = Math.atan2(x, z), f = flare * t ** .8 + .04;
    const wave = 1 + .04 * t * Math.sin(th * 9 + .8) + .018 * Math.exp(-t * 5) * Math.sin(th * 17), rx = (rx0 + f) * wave, rz = (rz0 + f) * wave;
    return Math.max((Math.hypot(x / rx, z / rz) - 1) * Math.min(rx, rz), y - by - .02, hem - y);
  };
  const S = new Part(R(.036), LOOK.velvet, B.HIPS).ell([0, hem, 0], .1).within([-(rx0 + flare + .16), hem - .1, -(rz0 + flare + .16)], [rx0 + flare + .16, by + .12, rz0 + flare + .16]);
  S.mods = [(d, x, y, z) => { const o = skirtAt(0, x, y, z); return Math.max(o, -Math.max(o + .06, y - hem - .16)); }];
  bag.part(T); bag.part(S);
  const coat = (x, y, z) => Math.min(T.at(x, y, z), S.at(x, y, z)), frontZ = (y, x = 0) => { let z = 1.6; for (let i = 0; i < 60; i++) { const d = coat(x, y, z); if (d < .003) break; z -= Math.max(d * .7, .004); } return z; };

  // ── belt, buckle, buttons, fur trims ──
  const Belt = T.copy(R(.026), LOOK.leather).within([-wx - .3, by - .22, -wz - .3], [wx + .3, by + .22, wz + .35]);
  Belt.weigh = T.weigh; Belt.mods.push((d, x, y, z) => { const c = Math.min(d, skirtAt(0, x, y, z) + .03), q = [Math.max(c - .055, 0), Math.max(Math.abs(y - by) - .095, 0)]; return Math.max(Math.hypot(...q) - .018, -(c + .03)); });
  bag.part(Belt, { solid: false });
  const fz = frontZ(by) + .075, bs = 1 + .045 * tier;
  const K = new Part(R(.016), LOOK.gold, B.BELLY).box([0, by, fz], [.20 * bs, .165 * bs, .045], .04).box([0, by, fz], [.122 * bs, .092 * bs, .2], .03, { cut: true }).cone([0, by, fz + .035], [.17 * bs, by, fz + .045], .024, .018);
  K.weigh = () => T.weigh([0, by, fz]); bag.part(K, { solid: false });
  if (tier === 8) {
    const star = new Part(.014, { ...LOOK.gold, glow: .55, color: [1, .78, .35] }, B.BELLY).ell([0, by, fz + .02], [.075, .075, .05]);
    star.where((d, x, y, z) => { const a = Math.atan2(x, y - by), r = Math.hypot(x, y - by); return Math.max(r * Math.cos(((a + Math.PI * 6 / 5) % (Math.PI * 2 / 5)) - Math.PI / 5) * -1 + (r - .085) * 1.0 - .0 + r * .72, Math.abs(z - fz - .02) - .04) * .6; }); star.weigh = K.weigh; bag.part(star, { solid: false });
  }
  for (const y of [by + .29, by + .49, by + .69]) if (y < sy - .12) {
    const at = [0, y, frontZ(y) + .055]; const btn = new Part(R(.016), LOOK.gold, B.CHEST).ell(at, [.062, .062, .036]); btn.weigh = () => T.weigh(at); bag.part(btn, { solid: false });
  }
  const Strip = T.copy(R(.03), cream).within([-.2, hem - .02, 0], [.2, sy + .12, 1.5]);
  Strip.weigh = p => p[1] < by ? [[B.HIPS, 1]] : T.weigh(p);
  Strip.mods.push((d, x, y, z) => { const c = Math.min(d, skirtAt(0, x, y, z)); return Math.max(c - .035, -(c + .05), Math.abs(x) - .105, Math.abs(y - by) < .13 ? .02 : -1); });
  Strip.furAt = () => .055; bag.part(Strip, { solid: false });
  const Hem = new Part(R(.034), { ...cream, fur: .085 }, B.HIPS), ring = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n * Math.PI * 2));
  Hem.tube(ring(44, a => { const w = 1 + .04 * Math.sin(a * 9 + .8); return [(rx0 + flare + .03) * w * Math.sin(a), hem + .015, (rz0 + flare + .03) * w * Math.cos(a), .088]; }), { join: .03 }); bag.part(Hem);
  const Collar = new Part(R(.034), { ...cream, fur: .10 }, B.CHEST), cw = .37 + cx * .30, cd = .22 + cz * .40;
  Collar.tube(ring(36, a => [cw * Math.sin(a), sy + .13 - .20 * Math.cos(a) - .05 * Math.abs(Math.sin(a)) * tier / 4, g.neck * .6 + cd * Math.cos(a), .12 + .02 * Math.cos(a)]), { join: .03 }); bag.part(Collar);

  // ── legs ──
  rig.legs.forEach(({ hip, knee, foot }, i) => {
    const s = i ? 1 : -1, bt = g.boot, th = B.THIGH + i, sn = B.SHIN + i;
    const L = new Part(R(.036), LOOK.pants, th); L.soft = .12;
    L.cone(hip, knee, g.thigh, g.thigh * .90).cone(knee, [foot[0], .44, .02], g.thigh * .92, .21 * bt, { k: .1, bone: sn });
    L.where((d, x, y, z) => d + .011 * Math.sin(y * 40 + Math.sin(Math.atan2(z, x - foot[0]) * 2) * 1.6) * smooth(.98, .55, y)); bag.part(L);
    const x0 = foot[0] + s * .02, F = new Part(R(.028), LOOK.leather, sn);
    F.cone([x0, .52, 0], [x0, .2, 0], .215 * bt, .205 * bt).ell([x0 + s * .045, .15, .17 * bt], [.19 * bt, .175, .35 * bt], { k: .10, turn: [0, s * .24, 0] }).ell([x0, .13, -.06], [.19 * bt, .15, .2 * bt], { k: .06 });
    F.where((d, x, y) => Math.max(d + .007 * Math.sin(y * 55) * smooth(.22, .32, y), .055 - y)); bag.part(F);
    const O = new Part(R(.03), LOOK.sole, sn).ell([x0 + s * .045, .06, .17 * bt], [.21 * bt, .2, .37 * bt], { turn: [0, s * .24, 0] }).ell([x0, .06, -.06], [.205 * bt, .2, .22 * bt], { k: .05 }).where((d, x, y) => Math.max(d, Math.abs(y - .035) - .034)); bag.part(O, { solid: false });
    const r = .205 * bt + .02; bag.part(new Part(R(.034), { ...cream, fur: .08 }, sn).tube(ring(18, a => [x0 + r * Math.sin(a), .56, r * Math.cos(a), .105]), { join: .02 }));
  });

  // ── arms ──
  rig.arms.forEach((a, i) => {
    const { s, sh, el, wr, d1, d2, ul, fl } = a, ar = g.arm, fr = g.fore, hs = g.hand, up = B.ARM + i, fo = B.FORE + i, bi = B.BICEP + i, q = clamp((tier - 2) / 6);
    const A = new Part(R(.034), LOOK.velvet, up); A.soft = .09;
    A.ell(add(sh, d1, .04), [ar * 1.12, ar * 1.10, ar * 1.10]).cone(sh, el, ar, ar * .86, { k: .10 });
    A.ell(add(add(sh, d1, ul * .56), [s * .0, .02, ar * .34]), [ar * .78, ar * .98, ar * .70], { k: .09, bone: bi });
    if (tier >= 3) A.ell(add(add(sh, d1, ul * .56), [s * ar * .22 * q, 0, -ar * .32]), [ar * .8, ar * .95, ar * .68], { k: .10 });
    A.cone(el, wr, fr * 1.05, fr * .84, { k: .08, bone: fo }).ell(add(el, d2, fl * .32), [fr * 1.14, fr * 1.3, fr * 1.14], { k: .10, bone: fo });
    A.where((d, x, y, z) => { if (Math.abs(d) > .12) return d; const e = Math.hypot(x - el[0], y - el[1], z - el[2]), l = (x - el[0]) * d1[0] + (y - el[1]) * d1[1] + (z - el[2]) * d1[2]; return d + .012 * Math.exp(-((e / .22) ** 2)) * Math.sin(l * 56 + 2 * Math.sin(y * 9)) + .010 * noise(x * 3, y * 3 + i * 9, z * 2.4); });
    bag.part(A);
    const side = unit([d2[1], -d2[0], 0]), fw = [d2[1] * side[2] - d2[2] * side[1], d2[2] * side[0] - d2[0] * side[2], d2[0] * side[1] - d2[1] * side[0]], rc = fr * .82 + .045;
    bag.part(new Part(R(.034), { ...cream, fur: .085 }, fo).tube(ring(18, t => [...[0, 1, 2].map(c => wr[c] - d2[c] * .02 + rc * (Math.sin(t) * side[c] + Math.cos(t) * fw[c])), .088 + .005 * tier]), { join: .02 }));
    const hc = add(wr, d2, .175 * hs), inn = unit([-s * .55, 0, .83]), H = new Part(R(.026), LOOK.mitten, B.HAND + i);
    H.cone(wr, hc, fr * .66, .15 * hs, { bone: B.HAND + i }).ell(add(hc, d2, .03), [.172 * hs, .185 * hs, .172 * hs], { k: .06 });
    for (const o of [-.085, -.02, .045]) H.ell(add(add(hc, d2, (.105 - Math.abs(o) * .4) * hs), add([inn[0] * .06 * hs, 0, inn[2] * .06 * hs], [inn[2], 0, -inn[0]], o * 1.5 * hs)), .080 * hs, { k: .025 });
    const tb = add(hc, inn, .13 * hs); H.tube([[...add(tb, d2, -.07 * hs), .056 * hs], [...add(add(tb, inn, .05 * hs), d2, .02 * hs), .064 * hs], [...add(add(tb, inn, .03 * hs), d2, .12 * hs), .050 * hs]], { k: .03 });
    bag.part(H);
  });

  if (tier === 8) embroider(bag, rig, frontZ, hem, by, R, S);
  buildHead(bag, rig, fine);
  return { ...bag.build(), rig: { tier } };
}

function embroider(bag, rig, frontZ, hem, by, R, S) {
  const line = S.copy(R(.024), LOOK.gold).within([-1.4, hem + .1, -1.2], [1.4, hem + .24, 1.3]);
  line.mods.push((d, x, y) => Math.max(d - .016, Math.abs(y - hem - .165) - .015)); bag.part(line, { solid: false });
  for (const s of [-1, 1]) {
    const P = new Part(R(.016), LOOK.gold, B.HIPS), lo = hem + .24, hi = by - .16, spot = t => { const x = s * (.24 + .44 * t), y = lo + (hi - lo) * (.25 + .55 * t ** 1.4); return [x, y, frontZ(y, x) + .008]; };
    P.tube(Array.from({ length: 8 }, (_, i) => [...spot(i / 7), .015 - .006 * i / 7]));
    for (let i = 0; i < 6; i++) for (const u of [-1, 1]) { const [x, y] = spot(.12 + .86 * i / 5), X = x + s * .035, Y = y + u * .055; P.ell([X, Y, frontZ(Y, X) + .008], [.054, .022, .020], { turn: [0, 0, s * (.42 + u * .66)] }); }
    bag.part(P, { solid: false });
  }
}

function buildHead(bag, rig, fine) {
  const o = rig.head, Z = HEAD_SIZE, R = v => v / fine * Z;
  const at = (x, y, z) => [o[0] + x * Z, o[1] + y * Z, o[2] + z * Z], r = (...v) => v.length === 1 ? v[0] * Z : v.map(q => q * Z), row = (x, y, z, w) => [...at(x, y, z), w * Z];
  const F = new Part(R(.024), LOOK.skin, B.HEAD);
  F.ell(at(0, .04, 0), r(.455, .55, .43)).ell(at(0, -.22, .10), r(.38, .30, .34), { k: .14 });
  for (const s of [-1, 1]) {
    F.ell(at(s * .245, -.085, .325), r(.170, .135, .145), { k: .08 }).ell(at(s * .47, -.02, -.03), r(.065, .125, .10), { k: .04 }).ell(at(s * .178, .105, .42), r(.108, .098, .09), { k: .05, cut: true });
  }
  F.cone(at(0, .12, .42), at(0, -.02, .47), .045 * Z, .08 * Z, { k: .07 }).ell(at(0, -.045, .535), r(.142, .122, .118), { k: .035 });
  for (const s of [-1, 1]) F.ell(at(s * .10, -.07, .485), r(.062, .055, .06), { k: .03 });
  F.paint = p => {
    const [x, y, z] = [(p[0] - o[0]) / Z, (p[1] - o[1]) / Z, (p[2] - o[2]) / Z]; let c = 0;
    for (const s of [-1, 1]) c += .85 * Math.exp(-(((x - s * .265) / .13) ** 2 + ((y + .095) / .095) ** 2 + ((z - .42) / .2) ** 2));
    c += .8 * Math.exp(-((x / .13) ** 2 + ((y + .05) / .10) ** 2 + ((z - .62) / .11) ** 2)); return mix3(SKIN, BLUSH, clamp(c, 0, .9));
  };
  bag.part(F);

  [-1, 1].forEach((s, i) => {
    const c = at(s * .178, .098, .368), er = .112 * Z;
    const E = new Part(R(.013), LOOK.eye, B.EYE + i).ell(c, er);
    E.paint = (p, n) => [Math.acos(clamp(n[2], -1, 1)) * 57.3 / 90, clamp(.5 - n[1] * .9), 0];
    bag.part(E, { solid: false });
    bag.part(new Part(R(.009), LOOK.glint, B.HEAD).ell(add(c, unit([-.36, .44, .86]), er * .955), r(.024, .026, .012)).ell(add(c, unit([.32, -.30, .9]), er * .955), r(.012, .012, .010)), { solid: false });
    // the lids are half shells that turn about the eye, so the eye really closes
    for (const [bone, side] of [[B.UP + i, 1], [B.LOW + i, -1]]) {
      const L = new Part(R(.014), LOOK.skin, bone).ell(c, er * 1.10).where((d, x, y, z) => Math.max(Math.abs(d + .008) - .010, (c[1] - y) * side)); L.paint = () => mix3(SKIN, BLUSH, .22); bag.part(L, { solid: false });
      bag.part(new Part(R(.010), side > 0 ? LOOK.line : LOOK.crease, bone).tube(Array.from({ length: 13 }, (_, k) => { const a = (k / 12 - .5) * 2.7; return [c[0] + Math.sin(a) * er * 1.10, c[1], c[2] + Math.cos(a) * er * 1.10, (side > 0 ? .0135 : .008) * Z * (1 - .5 * Math.abs(k / 6 - 1))]; })), { solid: false });
    }
    bag.part(new Part(R(.018), { ...LOOK.beard, fur: .05 }, B.BROW + i).tube([row(s * .060, .250, .462, .034), row(s * .15, .292, .452, .050), row(s * .25, .278, .400, .044), row(s * .335, .222, .325, .018)], { n: 9 }), { solid: false });
  });

  // mouth: a dark hollow with tongue and teeth; the MOUTH bone opens and closes it
  const m = [0, -.292, .555];
  bag.part(new Part(R(.013), LOOK.dark, B.MOUTH).ell(at(...m), r(.128, .085, .040)).where((d, x, y) => Math.max(d, y - (o[1] + (m[1] + .030) * Z) - ((x - o[0]) ** 2) * 1.6)), { solid: false });
  bag.part(new Part(R(.013), LOOK.tongue, B.MOUTH).ell(at(0, m[1] - .045, m[2] + .018), r(.075, .034, .028)), { solid: false });
  bag.part(new Part(R(.012), LOOK.teeth, B.MOUTH).box(at(0, m[1] + .018, m[2] + .024), r(.078, .017, .014), .012 * Z), { solid: false });

  // beard: a soft mass under rows of curling locks
  const rnd = random(1225), U = new Part(R(.026), { ...LOOK.beard, fur: .06 }, B.JAW);
  U.ell(at(0, -.46, .15), r(.44, .36, .30)).ell(at(0, -.72, .24), r(.31, .33, .22), { k: .15 }).ell(at(0, -.98, .29), r(.15, .20, .12), { k: .14 });
  for (const s of [-1, 1]) U.cone(at(s * .425, .06, .05), at(s * .37, -.40, .14), .075 * Z, .17 * Z, { k: .10 });
  for (const [y0, wide, z0, length, n] of [[-.80, .22, .40, .34, 6], [-.64, .33, .41, .38, 8], [-.48, .41, .41, .36, 9], [-.36, .45, .38, .28, 8]]) for (let j = 0; j < n; j++) {
    const u = (j + .5) / n * 2 - 1; if (y0 > -.4 && Math.abs(u) < .42) continue;
    const x = wide * Math.sin(u * 1.45), z = .06 + (z0 - .02) * Math.cos(u * 1.3), turn = u > 0 ? 1 : -1, ln = length * (.88 + .24 * rnd()) * (1 - .2 * Math.abs(u)), w = .058 + .016 * rnd();
    U.tube(Array.from({ length: 7 }, (_, k) => { const t = k / 6, ph = rnd() * .3 + j * 1.7; return row(x * (1 + .22 * t) + turn * .055 * Math.sin(t * 5 + ph) * t, y0 + .12 * u * u - ln * t, z + .06 * Math.sin(t * 2.6) + .02 * Math.cos(t * 6 + ph), w * (1 - .72 * t * t)); }), { k: .028, join: .02 });
  }
  U.ell(at(0, m[1] - .015, .60), r(.142, .095, .13), { k: .05, cut: true });
  U.weigh = p => { const w = smooth(-.42, -.95, (p[1] - o[1]) / Z), j = smooth(.05, -.35, (p[1] - o[1]) / Z); return [[B.BEARD, w], [B.JAW, (1 - w) * j], [B.HEAD, (1 - w) * (1 - j)]]; };
  U.paint = (p, n, c) => mix3(c, [.70, .60, .50], .35 * smooth(.2, -.8, n[1])); bag.part(U);
  const Mo = new Part(R(.020), { ...LOOK.beard, color: [.98, .94, .87], fur: .045 }, B.HEAD);
  for (const s of [-1, 1]) for (const [q, w] of [[.022, .050], [-.018, .058]]) Mo.tube([row(s * .02, -.150 + q, .600, w * .8), row(s * .13, -.180 + q * 1.6, .625, w * 1.1), row(s * .26, -.225 + q * 1.8, .560, w * .95), row(s * .37, -.215 + q * 2, .465, w * .62), row(s * .425, -.140 + q, .425, w * .30)], { n: 12, k: .02, join: .012 });
  bag.part(Mo, { solid: false });
  // hair behind the ears
  const Ha = new Part(R(.030), { ...LOOK.beard, fur: .06 }, B.HEAD).ell(at(0, -.10, -.14), r(.47, .44, .36));
  for (const s of [-1, 1]) for (let j = 0; j < 4; j++) Ha.tube([row(s * .42, .10, .02 - j * .10, .07), row(s * .50, -.14, .0 - j * .10, .075), row(s * .47, -.36 - .03 * j, -.02 - j * .09, .035)], { n: 6, k: .04 });
  bag.part(Ha);

  // hat: felt cone that flops to one side, fur brim, pom
  const H = new Part(R(.030), LOOK.velvet, B.HEAD); H.soft = .1;
  H.tube([row(0, .42, -.03, .478), row(-.02, .64, -.04, .445), row(-.10, .84, -.04, .335), row(-.31, .98, -.02, .235), row(-.54, .90, .02, .165), row(-.70, .68, .06, .105)], { n: 14, join: .03, bones: t => t < .34 ? B.HEAD : t < .68 ? B.HAT : B.TIP });
  H.where((d, x, y, z) => { const Y = (y - o[1]) / Z; return Math.max(d + .015 * Math.sin(((x - o[0]) * .7 + y) * 19 + 2 * Math.sin(z * 5)) * smooth(.45, .75, Y), .40 * Z - (y - o[1])); }); bag.part(H);
  bag.part(new Part(R(.030), { ...LOOK.white, fur: .10 }, B.HEAD).tube(Array.from({ length: 37 }, (_, i) => { const a = i / 36 * Math.PI * 2; return row(.478 * Math.sin(a),   .475 - .030 * Math.cos(a), -.03 + .452 * Math.cos(a), .098); }), { join: .03 }));
  bag.part(new Part(R(.026), { ...LOOK.white, fur: .11 }, B.TIP).ell(at(-.74, .56, .06), .135 * Z));
}
