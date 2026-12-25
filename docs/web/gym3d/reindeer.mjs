// 순록 모델: 왼쪽(-x)을 보고 서 있는 네발 동물. 체형 1~8은 GROW 표의 값만 다르다 (planning/santa-gym.md 3절).
import { add, Bag, clamp, cross, mix, mix3, noise, Part, random, smooth, spline, unit } from "./shape.mjs";

export const GROW = {
  leg: [.92, 1.02, 1.18, 1.31, 1.42, 1.50, 1.56, 1.61], length: [.50, .60, .78, .92, 1.03, 1.12, 1.19, 1.25],
  chest: [.30, .355, .40, .465, .54, .605, .665, .72], girth: [.27, .32, .345, .395, .455, .51, .555, .60],
  belly: [.27, .33, .345, .38, .42, .45, .475, .50], hipr: [.26, .31, .335, .38, .425, .465, .50, .53],
  hump: [0, 0, .05, .12, .20, .26, .31, .35], neck: [.155, .175, .20, .245, .295, .34, .38, .415], neckl: [.42, .46, .56, .63, .68, .72, .76, .79],
  legr: [.078, .090, .104, .124, .143, .160, .176, .190], head: [1.22, 1.23, 1.22, 1.26, 1.31, 1.36, 1.41, 1.46],
  muzzle: [.42, .54, .72, .86, .96, 1.02, 1.06, 1.10], eye: [1.62, 1.50, 1.32, 1.20, 1.13, 1.09, 1.06, 1.05], ear: [1.25, 1.16, 1.02, .95, .90, .87, .85, .84],
  mane: [.02, .035, .06, .10, .17, .24, .30, .35], antler: [.13, .34, .56, .80, 1.04, 1.30, 1.56, 1.80],
};
export const B = { ROOT: 0, BODY: 1, CHEST: 2, NECK: 3, NAPE: 4, HEAD: 5, EAR: 6, UP: 8, LOW: 10, EYE: 12, TAIL: 14, MANE: 15, MOUTH: 16, LEG: 17, COUNT: 29 };
// LEG + 3·i + (0 upper, 1 shank, 2 hoof); i: 0 front far, 1 front near, 2 back far, 3 back near
const COAT = [.44, .185, .060], DARK = [.20, .072, .024], WHITE = [.95, .84, .66];
const LOOK = {
  hide: { color: COAT, rough: .85, sheen: .55 }, hoof: { color: [.045, .022, .013], rough: .32 }, antler: { color: [.34, .17, .07], rough: .6 }, nose: { color: [.055, .022, .014], rough: .22 },
  eye: { color: [.92, .88, .82], rough: 13 / 255 }, line: { color: [.045, .018, .010], rough: .6 }, strap: { color: [.46, .010, .018], rough: .48, sheen: .3 }, gold: { color: [1., .60, .17], rough: .2, metal: 1 },
  slot: { color: [.05, .02, .01], rough: .6 }, glint: { color: [1, 1, 1], glow: 1 }, star: { color: [1., .84, .48], glow: .9 },
};

export function rigOf(tier) {
  const g = Object.fromEntries(Object.entries(GROW).map(([k, v]) => [k, v[tier - 1]])), hl = g.length, c = g.chest, ty = g.leg + c * .55, r = g.legr;
  const ang = (56 + (tier >= 6 ? 6 : 0) + (tier < 3 ? 6 : 0)) * Math.PI / 180, nd = [-Math.cos(ang), Math.sin(ang), 0], nk = [-hl * .92, ty + c * .30, 0], hd = add(nk, nd, g.neckl + c * .22);
  const legs = [[-1, true], [1, true], [-1, false], [1, false]].map(([s, front]) => {
    const wide = tier >= 5 ? .05 : 0, top = front ? [-hl * .80, ty - .1, s * g.girth * .60] : [hl * .84, ty - .04, s * g.hipr * .58];
    const foot = front ? [top[0] - .02 - wide - .05 * s, r * 1.04, top[2] * .98] : [top[0] + .06 + .07 * s + wide * .8, r * 1.04, top[2] * 1.03];
    const knee = add(foot, add(top, foot, -1), .46); knee[0] += front ? -.045 : .11;
    return { s, front, top, knee, foot };
  });
  const skull = add(add(hd, nd, .10), [-.05, .03, 0]), H = g.head, at = (x, y, z) => [skull[0] + x * H, skull[1] + y * H, skull[2] + z * H];
  const adult = (tier - 1) / 7, tipx = -.22 - .30 * g.muzzle;
  return { tier, g, ty, nd, nk, hd, skull, adult, tipx, legs, at, chest: [-hl * .55, ty, 0], nape: add(nk, nd, g.neckl * .5), eyes: [-1, 1].map(s => at(-.175, .092, s * .185)), ears: [-1, 1].map(s => at(.10, .17, s * .20)),
    tail: [hl * .72 + g.hipr * .85, ty + g.hipr * .45, 0], mouth: at(tipx - .10, -.20 - .03 * adult, 0), top: skull[1] + (.27 * H) + g.antler * 1.02 };
}

export function buildReindeer(tier, fine = 1) {
  const rig = rigOf(tier), { g, ty, nd, nk, hd, legs } = rig, bag = new Bag(), R = v => v / fine, adult = rig.adult;
  const { length: hl, chest: c, girth: w, belly: bl, hipr: hp, legr: r, mane } = g;

  // ── trunk, neck and legs are one skin ──
  const T = new Part(R(.034), LOOK.hide, B.BODY); T.soft = .085;
  T.ell([-hl * .72, ty, 0], [c * 1.02, c, w], { bone: B.CHEST }).ell([-hl * .98, ty - .02, 0], [c * .72, c * .80, w * .82], { k: .15, bone: B.CHEST })
    .ell([0, ty - .02, 0], [hl * .85 + .06, bl, bl * .98], { k: .20 }).ell([hl * .72, ty + .02, 0], [hp * 1.02, hp, hp * .92], { k: .20 });
  if (g.hump) T.ell([-hl * .62, ty + c * .72, 0], [c * .75, g.hump + .12, w * .55], { k: .22, bone: B.CHEST });
  legs.forEach(({ front, top, knee, foot, s }, i) => {
    const up = B.LEG + i * 3, low = up + 1, h = top[1] - foot[1];
    const cone = (rows, bone, k) => rows.slice(1).forEach((b, j) => T.cone(rows[j], b, rows[j][3], b[3], { bone, k: j ? .04 : k }));
    if (front) {
      cone([[...top, r * 2.15], [...mix3(top, knee, .5), r * 1.55], [...knee, r * 1.10]], up, .12); T.ell(knee, r * 1.16, { k: .05, bone: low });
      cone([[...knee, r * 1.02], [...add(mix3(knee, foot, .55), [.01, 0, 0]), r * .82], [...foot, r * .90]], low, .05);
    } else {
      cone([[...top, r * 3.0], [...add(mix3(top, knee, .45), [-.09 * h, 0, 0]), r * 2.1], [...knee, r * 1.05]], up, .14); T.ell(add(knee, [.02, .02, 0]), r * 1.08, { k: .05, bone: low });
      cone([[...knee, r * 1.0], [...mix3(knee, foot, .55), r * .84], [...foot, r * .90]], low, .05);
    }
  });
  T.cone(nk, mix3(nk, hd, .55), g.neck * 1.45, g.neck * 1.18, { k: .20, bone: B.NECK }).cone(mix3(nk, hd, .5), hd, g.neck * 1.20, g.neck * .98, { k: .08, bone: B.NAPE });
  T.ell(rig.tail, [.13 + .02 * adult, .18, .09], { k: .08, bone: B.TAIL, turn: [0, 0, -.6] });
  // the mane: hanging locks from throat to breast, longer with every body
  if (tier >= 3) {
    const rnd = random(77), n = 5 + tier;
    T.ell(add(mix3(nk, hd, .30), [-g.neck * .55, -.10, 0]), [g.neck * .85 + mane * .35, g.neck * 1.15 + mane * .5, g.neck * .92 + mane * .20], { k: .14, bone: B.MANE });
    for (let rowI = 0; rowI < 3; rowI++) for (let j = 0; j < n; j++) {
      const a = ((j + (rowI % 2) * .5) / (n - 1) * 2 - 1) * 1.25, b = mix3(nk, hd, .62 - rowI * .30), out = g.neck * (1.0 + rowI * .16) + mane * .18, L = mane * (1.25 + .4 * rnd()) + .10, x = b[0] - Math.cos(a) * out, z = Math.sin(a) * out * .95;
      T.tube([[x + .05, b[1] + .03, z * .95, .060 + mane * .10], [x - .03, b[1] - L * .5, z * 1.04, .050 + mane * .085], [x + .03, b[1] - L, z * .96, .012]], { k: .035, join: .02, bone: B.MANE });
    }
  }
  const paint = p => {
    const [x, y, z] = p, n = noise(x * 2.2, y * 2.2, z * 2.2) * .05, d = (x - nk[0]) * nd[0] + (y - nk[1]) * nd[1], bx = x - nk[0] - d * nd[0], byy = y - nk[1] - d * nd[1];
    const belly = smooth(ty - c * .35, ty - c * .85, y + n * 2) * smooth(hl * .62, hl * .30, x + n) * smooth(ty - c * 1.5, ty - c * 1.15, y) * .9;
    const front = smooth(-hl * .78, -hl * 1.12, x + n - (y - ty) * .25) * smooth(g.leg * .55, g.leg * .8, y);
    const throat = smooth(.35, -.45, (bx * .8 - byy * .2) / g.neck + n * 4 + (tier < 3 ? .25 : -.25)) * smooth(-.15, .1, d), rump = smooth(hl * .72 + hp * .70, hl * .72 + hp, x + n) * smooth(ty - hp * .8, ty - hp * .1, y);
    const light = clamp(Math.max(belly, front, throat, rump)), dark = smooth(ty - c * .5, g.leg * .42, y) * .55, sock = smooth(.44, .30, y + n) * .62;
    let col = mix3(COAT, [COAT[0] * .72, COAT[1] * .66, COAT[2] * .62], smooth(ty + c * .2, ty + c, y));
    // a fawn wears pale spots; they fade as it grows
    if (tier <= 2 && y > ty - c * .3 && x > -hl * .7) { const q = [x * 5.2, y * 5.2, Math.abs(z) * 5.2], f = q.map(Math.floor); const spot = Math.hypot(...q.map((v, i) => v - f[i] - .5)); col = mix3(col, WHITE, smooth(.36, .24, spot) * (tier === 1 ? .75 : .4)); }
    return mix3(mix3(mix3(col, DARK, dark), WHITE, light), WHITE, sock * (1 - light)).map(v => clamp(v + n * .25));
  };
  T.paint = paint;
  const ax = unit(add([nd[0] * .75, nd[1] * .75, 0], [-.55, .12, 0])), o = add(nk, [nd[0] * .02 - .02, nd[1] * .02, 0]), bw = .068 + .004 * tier, along = (x, y, z) => (x - o[0]) * ax[0] + (y - o[1]) * ax[1] + (z - o[2]) * ax[2];
  T.furAt = p => {
    const [x, y] = p, d = (x - nk[0]) * nd[0] + (y - nk[1]) * nd[1], bx = x - nk[0] - d * nd[0];
    const throat = smooth(.5, -.6, bx / g.neck) * smooth(-.35 - c * .4, .05, d), breast = smooth(-hl * .75, -hl * 1.15, x) * smooth(ty - c * 1.1, ty - c * .5, y) * (d < .2 ? 1 : 0);
    const full = (tier < 3 ? .062 : .046) * (y < ty - c * .95 ? .55 : 1) + (x > hl * .72 + hp * .85 && y > ty ? .07 : 0) + (.03 + mane * .22) * clamp(Math.max(throat, breast * .75)), h = Math.abs(along(...p));
    return h < bw + .03 ? .006 : full;
  };
  bag.part(T);

  const weights = p => { const list = T.prims.map(q => [q.bone, q.f(...p)]), near = Math.min(...list.map(q => q[1])), m = new Map(); for (const [b, d] of list) m.set(b, Math.max(m.get(b) ?? 0, Math.exp((near - d) / T.soft))); return [...m]; };
  // ── hooves ──
  legs.forEach(({ foot }, i) => {
    const F = new Part(R(.018), tier >= 7 ? { ...LOOK.hoof, color: [.10, .06, .045], rough: .22 } : LOOK.hoof, B.LEG + i * 3 + 2), q = r * 1.06;
    for (const s of [-1, 1]) F.cone(add(foot, [0, q * .5, s * q * .46]), add(foot, [-q * .14, -q * .3, s * q * .46]), q * .58, q * .68, { k: .01 }).cone(add(foot, [-q * .14, -q * .3, s * q * .46]), add(foot, [-q * .36, -q * .7, s * q * .46]), q * .68, q * .70);
    F.where((d, x, y) => Math.max(d, .008 - y)); bag.part(F);
    if (tier >= 7) bag.part(new Part(R(.016), LOOK.gold, B.LEG + i * 3 + 2).tube(Array.from({ length: 17 }, (_, k) => { const a = k / 16 * Math.PI * 2; return [foot[0] + Math.cos(a) * r * 1.12, foot[1] + r * .55, foot[2] + Math.sin(a) * r * 1.12, .018]; })), { solid: false });
  });

  // ── red harness with gold bells ──
  const off = .035 + mane * .05, S = T.copy(R(.022), LOOK.strap).within([-hl - c - .5, ty - c * 1.3, -w - .35], [-hl * .1, hd[1] + .1, w + .35]);
  S.weigh = weights; S.mods.push((d, x, y, z) => { const q = Math.max(Math.abs(d - off) - .026, Math.abs(along(x, y, z)) - bw); return q; }); bag.part(S, { solid: false });
  if (tier === 8) for (const e of [-1, 1]) { const G = S.copy(R(.017), LOOK.gold); G.weigh = weights; G.mods[G.mods.length - 1] = (d, x, y, z) => Math.hypot(Math.max(Math.abs(d - off) - .022, 0), along(x, y, z) - e * bw) - .017; bag.part(G, { solid: false }); }
  const u = unit(cross(ax, [0, 0, 1]));
  for (let deg = -130; deg <= 130; deg += 26) {
    const a = deg * Math.PI / 180, dir = [-u[0] * Math.cos(a) * Math.sign(u[1]), -u[1] * Math.cos(a) * Math.sign(u[1]), Math.sin(a)]; let t = .05; while (t < 1.8 && T.at(...add(o, dir, t)) < off + .03) t += .01;
    const at = add(o, dir, t + .03), q = .056 + .0045 * tier, W = weights(add(o, dir, t - .02)), Bell = new Part(R(.015), LOOK.gold, B.CHEST).ell(at, q); Bell.weigh = () => W;
    Bell.where((d, x, y) => Math.min(d, Math.max(d - q * .12, Math.abs(y - at[1]) - q * .12))); bag.part(Bell, { solid: false });
    const cut = new Part(R(.014), LOOK.slot, B.CHEST).cone(add(at, [dir[0] * q * .72, -q * .52, dir[2] * q * .72 - q * .3]), add(at, [dir[0] * q * .72, -q * .52, dir[2] * q * .72 + q * .3]), q * .24, q * .24); cut.weigh = () => W; bag.part(cut, { solid: false });
  }
  buildHead(bag, rig, R);
  return { ...bag.build(), rig: { tier } };
}

function buildHead(bag, rig, R) {
  const { g, adult, tipx, at, tier, skull } = rig, H = g.head, ey = g.eye, r = (...v) => v.length === 1 ? v[0] * H : v.map(q => q * H), row = (x, y, z, w) => [...at(x, y, z), w * H];
  const F = new Part(R(.022), LOOK.hide, B.HEAD);
  F.ell(at(0, .06, 0), r(.310, .29 - .02 * adult, .272)).ell(at(-.06, .17, 0), r(.21, .17, .21), { k: .1 })
    .cone(at(-.12, -.03, 0), at(tipx, -.135 - .03 * adult, 0), .218 * H, (.150 + .012 * adult) * H, { k: .13 }).ell(at(tipx - .015, -.125 - .03 * adult, 0), r(.130, .122, .156), { k: .06 });
  for (const s of [-1, 1]) F.ell(at(-.10, -.09, s * .165), r(.17, .13, .115), { k: .09 }).ell(at(tipx + .02, -.165 - .03 * adult, s * .078), r(.10, .082, .088), { k: .04 })
    .ell(at(-.19, .092, s * .205), r(.080 * ey, .084 * ey, .065), { k: .05, cut: true }).ell(at(-.16, .205 + .012 * adult, s * .172), r(.09, .034, .06), { k: .05 });
  F.ell(at(tipx + .10, -.225 - .03 * adult, 0), r(.16, .065, .10), { k: .06 });
  const local = p => p.map((v, i) => (v - skull[i]) / H);
  F.paint = p => {
    const [x, y, z] = local(p), n = noise(x * 3, y * 3, z * 3) * .04; let ring = 0, pink = 0;
    for (const s of [-1, 1]) { ring += Math.exp(-(Math.hypot((x + .20) / (.112 * ey), (y - .082) / (.115 * ey), (z - s * .24) / .09) ** 4)) * .6; pink += Math.exp(-(Math.hypot((x + .20) / .10, (y + .065) / .07, (z - s * .24) / .09) ** 2)); }
    const cream = Math.max(smooth(tipx + .13, tipx - .02, x + n + (y + .13) * .55), ring, smooth(-.17, -.27, y + n) * .85), blaze = Math.exp(-((z / .06) ** 2)) * smooth(.05, .22, y) * (x < 0 ? .35 : 0);
    return mix3(mix3(mix3(COAT, DARK, blaze), WHITE, clamp(cream)), [.90, .30, .20], clamp(pink * (.55 - .28 * adult)));
  };
  F.furAt = p => { const [x, y, z] = local(p); if (x < tipx + .02) return .004; for (const s of [-1, 1]) if (Math.hypot((x + .195) / (.105 * ey), (y - .09) / (.108 * ey), (z - s * .225) / .11) < 1) return 0; return .030 + .022 * smooth(-.15, .15, x); };
  bag.part(F);
  const ny = -.070 - .03 * adult, N = new Part(R(.015), LOOK.nose, B.HEAD).ell(at(tipx - .108, ny + .004, 0), r(.072, .080, .118)).ell(at(tipx - .10, ny - .040, 0), r(.055, .052, .064), { k: .04 });
  for (const s of [-1, 1]) N.ell(at(tipx - .150, ny - .012, s * .062), r(.036, .020, .024), { k: .012, cut: true }); bag.part(N, { solid: false });
  // the smile lies on the muzzle; the MOUTH bone lifts its corners
  const y0 = -.190 - .03 * adult, on = (x, y, z) => { const p = F.hit(at(x - .25, y, z * 1.6), unit([.25, 0, -z * .6]), 1.2 * H); return [...p, .0135 * H]; }, Li = new Part(R(.010), LOOK.line, B.MOUTH);
  for (const s of [-1, 1]) Li.tube([on(tipx, y0 + .012, s * .004), on(tipx, y0 - .010, s * .055), on(tipx + .02, y0 - .004, s * .115), on(tipx + .07, y0 + .036, s * .165), on(tipx + .11, y0 + .082, s * .185)], { n: 14 }); bag.part(Li, { solid: false });

  rig.eyes.forEach((c, i) => {
    const s = i ? 1 : -1, er = .092 * ey * H, look = unit([-.80, .02, s * .60]), side = unit(cross([0, 1, 0], look));
    const E = new Part(R(.013), LOOK.eye, B.EYE + i).ell(c, er); E.paint = (p, n) => [Math.acos(clamp(n[0] * look[0] + n[1] * look[1] + n[2] * look[2], -1, 1)) * 57.3 / 90, clamp(.5 - n[1] * .9), 1]; bag.part(E, { solid: false });
    const dot = (x, y, q) => bag.part(new Part(R(.009), LOOK.glint, B.HEAD).ell(add(c, unit(add(add(look, side, x), [0, y, 0])), er * .82), r(q * ey * 1.22)), { solid: false }); dot(-.40, .46, .021); dot(.30, -.32, .010);
    for (const [bone, sd] of [[B.UP + i, 1], [B.LOW + i, -1]]) {
      const L = new Part(R(.014), LOOK.hide, bone).ell(c, er * 1.10).where((d, x, y) => Math.max(Math.abs(d + .008) - .010, (c[1] - y) * sd)); L.paint = () => sd > 0 ? mix3(COAT, DARK, .2) : mix3(COAT, WHITE, .5); bag.part(L, { solid: false });
      bag.part(new Part(R(.010), LOOK.line, bone).tube(Array.from({ length: 13 }, (_, k) => { const a = (k / 12 - .5) * 2.6, d = add([look[0] * Math.cos(a), 0, look[2] * Math.cos(a)], side, Math.sin(a)); return [c[0] + d[0] * er * 1.11, c[1], c[2] + d[2] * er * 1.11, (sd > 0 ? .017 : .008) * H * (1 - .45 * Math.abs(k / 6 - 1))]; })), { solid: false });
    }
    const e = g.ear, a = [.10, .17, s * .20], b = [.17, .24 + .05 * e, s * (.20 + .40 * e)], p = t => mix3(a, b, t), Ear = new Part(R(.022), LOOK.hide, B.EAR + i);
    Ear.tube([row(...a, .065), row(...add(p(.45), [0, .03, 0]), .115 * e), row(...add(p(.8), [0, .02, 0]), .088 * e), row(...b, .02)], { n: 9, join: .02 }).ell(at(...add(p(.5), [-.11, .02, 0])), r(.085, .075 * e, .17 * e), { cut: true, k: .03, turn: [0, 0, 0] });
    Ear.paint = (q, n) => mix3(COAT, [.92, .60, .48], smooth(.35, .75, -n[0]) * smooth(.24, .32, Math.abs(local(q)[2]))); Ear.furAt = (q, n) => n[0] < -.4 ? .012 : .04; bag.part(Ear);
  });
  const rnd = random(5), Fo = new Part(R(.018), { ...LOOK.hide, color: mix3(COAT, WHITE, .5), fur: .03 }, B.HEAD);
  for (let j = 0; j < 7; j++) { const q = j / 3 - 1, ln = .15 + .07 * rnd(); Fo.tube([row(.02, .315, q * .085, .030), row(-ln * .55, .345 - .02 * Math.abs(q), q * .115, .024), row(-ln * 1.05, .26 - .03 * rnd(), q * .14, .006)], { n: 6, k: .02 }); } bag.part(Fo, { solid: false });
  antlers(bag, rig, R);
}

function antlers(bag, rig, R) {
  const { tier, g, at } = rig, H = g.head, size = g.antler / H, thick = [.040, .046, .052, .060, .068, .075, .082, .088][tier - 1], tips = [];
  for (const s of [-1, 1]) {
    const row = a => [...at(.02 + a[0], .27 + a[1], s * (.115 + a[2])), a[3] * H], A = new Part(R(tier < 3 ? .018 : .024), LOOK.antler, B.HEAD);
    if (tier === 1) { A.tube([[0, 0, 0, .048], [0, .07, .03, .046], [0, .13, .05, .038]].map(row)); } else {
      const rr = [1.25, 1., .88, .72, .34], beam = [[0, 0, 0], [.13, .17, .20], [.24, .36, .44], [.20, .64, .64], [.0, .92, .68]].map((p, i) => [...p.map(v => v * size), thick * rr[i]]), B2 = spline(beam, 60);
      A.tube(B2.filter((_, i) => i % 2 === 0 || i === 59).map(row), { join: .01 }); tips.push(row(beam[4]));
      const plan = [[.62, [-.45, .75, -.55], .30], [.30, [-.75, .55, -.10], .26], [.80, [-.25, .60, .75], .30], [.14, [-.95, .42, -.12], .34], [.48, [.65, .60, .35], .26], [.90, [-.75, .60, -.25], .24], [.70, [.55, .45, .75], .26], [.38, [-.55, .45, .65], .22]];
      for (const [t, d, l] of plan.slice(0, [0, 1, 2, 3, 4, 6, 7, 8][tier - 1])) {
        const q = B2[Math.floor(t * 59)], D = unit(d), L = l * size, tine = [[...q.slice(0, 3), q[3] * .74], [...add(add(q, D, L * .5), [-.03 * size, -.03 * size, .02 * size]), q[3] * .58], [...add(add(q, D, L), [-.02 * size, .12 * size, 0]), q[3] * .30]];
        A.tube(tine.map(row), { n: 8, k: .03, join: .008 }); tips.push(row(tine[2]));
      }
    }
    A.ell(at(.02, .28, s * .115), [thick * 1.8 * H, thick * H, thick * 1.8 * H], { k: .03 });
    const lo = at(0, .27, 0)[1], hi = lo + g.antler; A.paint = p => mix3([.25, .11, .042], [.72, .47, .24], smooth(lo, hi, p[1]) * .85 + .1 * noise(p[0] * 9, p[1] * 3, p[2] * 9)); bag.part(A, { solid: false });
  }
  rig.tips = tips.map(t => t.slice(0, 3));
  if (tier === 8) for (const t of tips) bag.part(new Part(R(.016), LOOK.star, B.HEAD).ell(t.slice(0, 3), .042), { solid: false });
}
/** where the antlers end, for the starlight */
export function antlerTips(tier) {
  const rig = rigOf(tier); antlers({ part() {} }, rig, v => v); return rig.tips;
}
