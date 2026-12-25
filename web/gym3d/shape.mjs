// 산타 체육관의 입체 모양 만들기: 수식(부호 거리장)으로 빚은 덩어리를 삼각형으로 바꾼다. 그림 파일은 쓰지 않는다.
// 좌표: x 오른쪽, y 위, z 보는 사람 쪽. A Part is one closed surface; a Bag collects parts into one vertex buffer.

export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let u = x - i, v = y - j, w = z - k;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const a = mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v);
  const b = mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v);
  return mix(a, b, w) * 2 - 1;
}

// A smooth curve through control rows [x, y, z, r].
export function spline(rows, n) {
  const out = [];
  for (let s = 0; s < n; s++) {
    const f = s / (n - 1) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(f)), t = f - i;
    const p0 = rows[Math.max(0, i - 1)], p1 = rows[i], p2 = rows[i + 1], p3 = rows[Math.min(rows.length - 1, i + 2)];
    out.push(p1.map((_, c) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t)));
  }
  return out;
}

const PLAIN = { rough: 0.7, metal: 0, sheen: 0, skin: 0, glow: 0, fur: 0 };

export class Part {
  /** res: 격자 한 칸, look: 재질, bone: 이 덩어리가 따라갈 뼈, paint(p, n) → 색 */
  constructor(res, look = {}, bone = 0) {
    Object.assign(this, { res, look: { ...PLAIN, ...look }, bone, prims: [], mods: [], paint: null, furAt: null, soft: 0.06, colorSoft: 0.02 });
  }
  push(f, c, r, { k = 0, cut = false, bone = this.bone, color = this.look.color ?? [1, 1, 1] } = {}) {
    this.prims.push({ f, x: c[0], y: c[1], z: c[2], r, k, cut, bone, color });
    return this;
  }
  /** ellipsoid; turn = [axis x, y, z rotations] in radians */
  ell(c, r, opt = {}) {
    const [a, b, d] = typeof r === "number" ? [r, r, r] : r;
    const [cx, cy, cz] = c, small = Math.min(a, b, d), m = opt.turn && inverse(opt.turn);
    const f = (x, y, z) => {
      x -= cx; y -= cy; z -= cz;
      if (m) { const X = m[0] * x + m[1] * y + m[2] * z, Y = m[3] * x + m[4] * y + m[5] * z; z = m[6] * x + m[7] * y + m[8] * z; x = X; y = Y; }
      const p = x / a, q = y / b, s = z / d, k0 = Math.sqrt(p * p + q * q + s * s);
      if (k0 < 1e-4) return -small;
      const u = p / a, v = q / b, w = s / d;
      return k0 * (k0 - 1) / Math.sqrt(u * u + v * v + w * w);
    };
    return this.push(f, c, Math.max(a, b, d), opt);
  }
  /** round cone between two points */
  cone(a, b, ra, rb, opt = {}) {
    const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, l2 = dx * dx + dy * dy + dz * dz || 1e-9;
    const f = (x, y, z) => {
      const px = x - ax, py = y - ay, pz = z - az;
      let t = (px * dx + py * dy + pz * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - dx * t, ey = py - dy * t, ez = pz - dz * t;
      return Math.sqrt(ex * ex + ey * ey + ez * ez) - ra - (rb - ra) * t;
    };
    return this.push(f, [ax + dx / 2, ay + dy / 2, az + dz / 2], Math.sqrt(l2) / 2 + Math.max(ra, rb), opt);
  }
  /** a tube along [x, y, z, r] rows; bones(t) may name a bone along the way */
  tube(rows, opt = {}) {
    const pts = opt.n ? spline(rows, opt.n) : rows;
    for (let i = 0; i + 1 < pts.length; i++) {
      const t = (i + 0.5) / (pts.length - 1);
      this.cone(pts[i], pts[i + 1], pts[i][3], pts[i + 1][3], { ...opt, k: i ? opt.join ?? 0.004 : opt.k ?? 0, bone: opt.bones ? opt.bones(t) : opt.bone ?? this.bone });
    }
    return this;
  }
  box(c, h, r, opt = {}) {
    const [cx, cy, cz] = c, m = opt.turn && inverse(opt.turn);
    const f = (x, y, z) => {
      x -= cx; y -= cy; z -= cz;
      if (m) { const X = m[0] * x + m[1] * y + m[2] * z, Y = m[3] * x + m[4] * y + m[5] * z; z = m[6] * x + m[7] * y + m[8] * z; x = X; y = Y; }
      const a = Math.abs(x) - h[0] + r, b = Math.abs(y) - h[1] + r, d = Math.abs(z) - h[2] + r;
      const A = a > 0 ? a : 0, B = b > 0 ? b : 0, D = d > 0 ? d : 0;
      return Math.sqrt(A * A + B * B + D * D) + Math.min(0, Math.max(a, b, d)) - r;
    };
    return this.push(f, c, Math.hypot(...h), opt);
  }
  where(f) { this.mods.push(f); return this; }
  /** the same shape, ready for more changes (belts and trims grow from the coat) */
  copy(res = this.res, look = this.look, bone = this.bone) {
    const p = new Part(res, look, bone);
    p.prims = [...this.prims]; p.mods = [...this.mods]; p.soft = this.soft; p.frame = this.frame;
    if (look !== this.look) p.paint = () => look.color; // the borrowed shape keeps its own bones, not its colours
    return p;
  }
  /** limit the volume that is searched: [min, max] */
  within(lo, hi) { this.frame = [lo, hi]; return this; }

  at(x, y, z) {
    let d = 1e9;
    for (const p of this.prims) {
      const ux = x - p.x, uy = y - p.y, uz = z - p.z, far = Math.sqrt(ux * ux + uy * uy + uz * uz) - p.r;
      if (p.cut) {
        if (far > p.k && d > -far) continue;
        const e = -p.f(x, y, z);
        if (p.k) { const h = Math.max(p.k - Math.abs(d - e), 0) / p.k; d = Math.max(d, e) + h * h * p.k / 4; } else if (e > d) d = e;
        continue;
      }
      if (far > d + p.k) continue;
      const e = p.f(x, y, z);
      if (p.k) { const h = Math.max(p.k - Math.abs(d - e), 0) / p.k; d = Math.min(d, e) - h * h * p.k / 4; } else if (e < d) d = e;
    }
    for (const f of this.mods) d = f(d, x, y, z);
    return d;
  }
  bounds() {
    if (this.frame) return this.frame;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of this.prims) if (!p.cut) for (const [i, v] of [p.x, p.y, p.z].entries()) { lo[i] = Math.min(lo[i], v - p.r); hi[i] = Math.max(hi[i], v + p.r); }
    const m = this.pad ?? this.res * 2.5;
    return this.frame = [lo.map(v => v - m), hi.map(v => v + m)];
  }
  /** where a ray from `from` along `dir` meets the surface */
  hit(from, dir, far = 4) {
    let t = 0;
    for (let i = 0; i < 90 && t < far; i++) {
      const d = this.at(from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t);
      if (d < 0.002) break;
      t += Math.max(d * 0.7, 0.002);
    }
    return add(from, dir, t);
  }
}

export function inverse([ax = 0, ay = 0, az = 0]) {
  const a = Math.cos(ax), b = Math.sin(ax), c = Math.cos(ay), d = Math.sin(ay), e = Math.cos(az), f = Math.sin(az);
  // rows of the transpose of Rz·Ry·Rx
  return [e * c, f * c, -d, e * d * b - f * a, f * d * b + e * a, c * b, e * d * a + f * b, f * d * a - e * b, c * a];
}

const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** Surface nets: one vertex per grid cell the surface crosses, then pulled onto the exact surface. */
function polygonize(part) {
  const h = part.res, [lo, hi] = part.bounds(), B = 6;
  const nb = lo.map((v, i) => Math.max(1, Math.ceil((hi[i] - v) / h / B)));
  const [nx, ny, nz] = nb.map(n => n * B + 1), field = new Float32Array(nx * ny * nz).fill(9);
  const blocks = [], reach = h * B * 0.87 * 1.7;
  // Only blocks near the surface are measured in full.
  for (let k = 0; k < nb[2]; k++) for (let j = 0; j < nb[1]; j++) for (let i = 0; i < nb[0]; i++) {
    const d = part.at(lo[0] + (i + 0.5) * B * h, lo[1] + (j + 0.5) * B * h, lo[2] + (k + 0.5) * B * h);
    if (Math.abs(d) < reach) blocks.push(i, j, k);
  }
  for (let q = 0; q < blocks.length; q += 3) {
    const I = blocks[q] * B, J = blocks[q + 1] * B, K = blocks[q + 2] * B;
    for (let k = K; k <= K + B; k++) for (let j = J; j <= J + B; j++) for (let i = I; i <= I + B; i++) {
      const at = i + nx * (j + ny * k);
      if (field[at] === 9) field[at] = part.at(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
    }
  }
  const pos = [], index = [], cell = new Map(), v = new Float32Array(8);
  for (let q = 0; q < blocks.length; q += 3) {
    const I = blocks[q] * B, J = blocks[q + 1] * B, K = blocks[q + 2] * B;
    for (let k = K; k < K + B; k++) for (let j = J; j < J + B; j++) for (let i = I; i < I + B; i++) {
      let inside = 0;
      for (let c = 0; c < 8; c++) { v[c] = field[i + CORNER[c][0] + nx * (j + CORNER[c][1] + ny * (k + CORNER[c][2]))]; if (v[c] < 0) inside++; }
      if (!inside || inside === 8) continue;
      let x = 0, y = 0, z = 0, n = 0;
      for (const [a, b] of EDGE) {
        if ((v[a] < 0) === (v[b] < 0)) continue;
        const t = v[a] / (v[a] - v[b]), A = CORNER[a], C = CORNER[b];
        x += mix(A[0], C[0], t); y += mix(A[1], C[1], t); z += mix(A[2], C[2], t); n++;
      }
      cell.set(i + nx * (j + ny * k), pos.length / 3);
      pos.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h);
    }
  }
  const step = [1, nx, nx * ny];
  for (const at of cell.keys()) for (let a = 0; a < 3; a++) {
    // the grid edge leaving this cell's low corner along axis a is shared by four cells
    const s = field[at] < 0, e = field[at + step[a]] < 0;
    if (s === e) continue;
    const u = step[(a + 1) % 3], w = step[(a + 2) % 3];
    const A = cell.get(at), C = cell.get(at - u), D = cell.get(at - u - w), E = cell.get(at - w);
    if (C === undefined || D === undefined || E === undefined) continue;
    if (s) index.push(A, C, D, A, D, E); else index.push(A, D, C, A, E, D);
  }
  return { pos: new Float32Array(pos), index };
}

export function meshPart(part) {
  const { pos, index } = polygonize(part), n = pos.length / 3, normal = new Float32Array(n * 3), e = part.res * 0.6;
  for (let i = 0; i < n; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gx, gy, gz;
    for (let pass = 0; pass < 2; pass++) {
      const d = part.at(x, y, z);
      gx = part.at(x + e, y, z) - part.at(x - e, y, z); gy = part.at(x, y + e, z) - part.at(x, y - e, z); gz = part.at(x, y, z + e) - part.at(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1, slope = l / (2 * e);
      gx /= l; gy /= l; gz /= l;
      if (pass) break;
      const move = clamp(d / Math.max(slope, 0.5), -part.res * 0.5, part.res * 0.5);
      x -= gx * move; y -= gy * move; z -= gz * move;
    }
    pos.set([x, y, z], i * 3); normal.set([gx, gy, gz], i * 3);
  }
  return { pos, normal, index };
}

/** Packs vertices for the GPU: position (12 bytes), then normal, colour + shade, look, bones, weights (4 bytes each). */
export class Bag {
  constructor() { this.parts = []; }
  /** solid: 그늘 계산에 끼는 덩어리(작은 장식은 빼서 빠르게) */
  part(part, { solid = true, shell = false } = {}) { this.parts.push({ part, solid, shell }); return part; }
  build(shadeScale = 1) {
    const solids = this.parts.filter(p => p.solid).map(({ part }) => ({ part, box: part.bounds() }));
    const chunks = this.parts.map(({ part, shell }) => ({ part, shell, ...meshPart(part) }));
    const count = chunks.reduce((n, c) => n + c.pos.length / 3, 0);
    const data = new ArrayBuffer(count * 32), f32 = new Float32Array(data), u8 = new Uint8Array(data), i8 = new Int8Array(data);
    const plain = [], furry = [];
    let base = 0;
    for (const { part, pos, normal, index } of chunks) {
      const n = pos.length / 3, { look } = part, prims = part.prims.filter(p => !p.cut);
      const rigid = !part.weigh && prims.every(p => p.bone === prims[0].bone), furOf = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], q = [normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]], at = (base + i) * 32;
        f32.set(p, at / 4);
        for (let c = 0; c < 3; c++) i8[at + 12 + c] = Math.round(q[c] * 127);
        // shade: how much of the way out is blocked by the body itself
        let dark = 0;
        for (let s = 1; s <= 4; s++) {
          const r = 0.05 * s * s * 0.62 * shadeScale, x = p[0] + q[0] * r, y = p[1] + q[1] * r, z = p[2] + q[2] * r;
          let d = r;
          for (const { part: other, box: [a, b] } of solids) {
            if (x < a[0] - d || y < a[1] - d || z < a[2] - d || x > b[0] + d || y > b[1] + d || z > b[2] + d) continue;
            d = Math.min(d, other.at(x, y, z));
          }
          dark += (r - Math.max(d, -r * 0.2)) / r * [0, 0.34, 0.30, 0.24, 0.18][s];
        }
        let color = look.color ?? [1, 1, 1];
        const weight = new Map();
        if (!rigid || prims.some(o => o.color !== prims[0].color)) {
          let near = 1e9;
          const ds = prims.map(o => { const d = o.f(p[0], p[1], p[2]); if (d < near) near = d; return d; });
          let total = 0; const c = [0, 0, 0];
          prims.forEach((o, k) => {
            const w = Math.exp((near - ds[k]) / part.colorSoft), b = Math.exp((near - ds[k]) / part.soft);
            total += w; for (let m = 0; m < 3; m++) c[m] += o.color[m] * w;
            weight.set(o.bone, Math.max(weight.get(o.bone) ?? 0, b));
          });
          color = c.map(v => v / total);
        } else { weight.set(prims[0]?.bone ?? part.bone, 1); color = prims[0]?.color ?? color; }
        if (part.weigh) { weight.clear(); for (const [b, w] of part.weigh(p)) weight.set(b, (weight.get(b) ?? 0) + w); }
        if (part.paint) color = part.paint(p, q, color);
        for (let c = 0; c < 3; c++) u8[at + 16 + c] = Math.round(clamp(color[c]) ** (1 / 2.2) * 255);
        u8[at + 19] = Math.round(clamp(1 - dark * 0.95, 0.12, 1) * 255);
        const fur = furOf[i] = part.furAt ? part.furAt(p, q) : look.fur;
        u8[at + 20] = Math.round(look.rough * 255); u8[at + 21] = Math.round(look.metal * 255);
        u8[at + 22] = Math.round(clamp(fur / 0.5) * 255);
        u8[at + 23] = look.glow ? 170 + Math.round(look.glow * 85) : look.skin ? 85 + Math.round(look.skin * 80) : Math.round(look.sheen * 80);
        const top = [...weight].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, [, w]) => s + w, 0) || 1;
        let left = 255;
        top.forEach(([bone, w], k) => { const v = k === top.length - 1 ? left : Math.min(left, Math.round(w / sum * 255)); u8[at + 24 + k] = bone; u8[at + 28 + k] = v; left -= v; });
      }
      for (let i = 0; i < index.length; i += 3) {
        plain.push(base + index[i], base + index[i + 1], base + index[i + 2]);
        if (furOf[index[i]] + furOf[index[i + 1]] + furOf[index[i + 2]] > 0.012) furry.push(base + index[i], base + index[i + 1], base + index[i + 2]);
      }
      base += n;
    }
    const all = new Uint32Array(plain.length + furry.length);
    all.set(plain); all.set(furry, plain.length);
    return { data, index: all, solid: plain.length, fur: furry.length, count };
  }
}
