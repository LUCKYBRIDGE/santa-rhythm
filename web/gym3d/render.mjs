// 산타 체육관 WebGL2 렌더러: 그림자, 천·털·금속 재질, 창빛 역광, 바닥 반사, 빛가루. 그림 파일을 읽지 않는다.
export const BONES = 40;

// ── 4×4 matrices (column major) ──
export const M = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b, o = new Float32Array(16)) {
    for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) o[c + r] = a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3];
    return o;
  },
  /** turn (quaternion) and stretch about `pivot`, then move */
  about([px, py, pz], [x, y, z, w], s = 1, [tx, ty, tz] = [0, 0, 0]) {
    const [a, b, c] = typeof s === "number" ? [s, s, s] : s;
    const m = new Float32Array([(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0,
      2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
      2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, 0, 0, 0, 1]);
    m[12] = px + tx - (m[0] * px + m[4] * py + m[8] * pz);
    m[13] = py + ty - (m[1] * px + m[5] * py + m[9] * pz);
    m[14] = pz + tz - (m[2] * px + m[6] * py + m[10] * pz);
    return m;
  },
  point: (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]],
  perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1; m[14] = 2 * far * near / (near - far);
    return m;
  },
  ortho(w, h, near, far) { const m = M.id(); m[0] = 1 / w; m[5] = 1 / h; m[10] = -2 / (far - near); m[14] = -(far + near) / (far - near); return m; },
  look(eye, to) {
    const n = (v => { const l = Math.hypot(...v); return v.map(q => q / l); }), z = n([eye[0] - to[0], eye[1] - to[1], eye[2] - to[2]]);
    const x = n([z[2], 0, -z[0]]), y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const d = v => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
  },
};
export const Q = {
  axis([x, y, z], a) { const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; return [x * s, y * s, z * s, Math.cos(a / 2)]; },
  mul: ([a, b, c, d], [e, f, g, h]) => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g],
  euler: (x = 0, y = 0, z = 0) => Q.mul(Q.axis([0, 0, 1], z), Q.mul(Q.axis([0, 1, 0], y), Q.axis([1, 0, 0], x))),
  /** the shortest turn from unit vector a to unit vector b */
  arc(a, b) {
    const w = 1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (w < 1e-4) return [0, 0, 1, 0];
    const q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], w], l = Math.hypot(...q);
    return q.map(v => v / l);
  },
};

const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec4 aColor;
layout(location=3) in vec4 aLook; layout(location=4) in uvec4 aBone; layout(location=5) in vec4 aWeight;
uniform mat4 uBones[${BONES}]; uniform mat4 uView, uLight; uniform float uShell, uWind, uTime, uMirror;
out vec3 vWorld, vNormal, vRest; out vec4 vColor, vLook, vLightPos; flat out uvec2 vKind; out float vFur;
void main() {
  mat4 m = uBones[aBone.x] * aWeight.x;
  if (aWeight.y > 0.) m += uBones[aBone.y] * aWeight.y;
  if (aWeight.z > 0.) m += uBones[aBone.z] * aWeight.z;
  if (aWeight.w > 0.) m += uBones[aBone.w] * aWeight.w;
#ifdef ROOM
  m = uBones[0];
#endif
  vec3 w = (m * vec4(aPos, 1.)).xyz, n = normalize(mat3(m) * aNormal);
  float len = aLook.b * .5; vFur = len;
#ifdef SHELL
  float t = uShell;
  vec3 comb = vec3(sin(uTime * 2.1 + aPos.y * 2.) * uWind, -.85, cos(uTime * 1.7 + aPos.x * 2.) * uWind * .4);
  w += normalize(n + comb * t * .62) * len * t;
#endif
  w.y = mix(w.y, -w.y, uMirror); n.y = mix(n.y, -n.y, uMirror);
  vWorld = w; vNormal = n; vRest = aPos; vColor = vec4(pow(aColor.rgb, vec3(2.2)), aColor.a); vLook = aLook; vKind = aBone.xy;
  vLightPos = uLight * vec4(w + n * .025, 1.);
  gl_Position = uView * vec4(w, 1.);
}`;

const LIGHT = `
uniform vec3 uEye, uKey, uKeyColor, uFill, uGround, uRim; uniform float uGold, uTime, uExposure;
uniform highp sampler2DShadow uShadow; uniform float uSoft;
float hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float shadowAt(vec4 lp) {
  vec3 q = lp.xyz * .5 + .5; q.z -= .0016;
  if (any(greaterThan(abs(q - .5), vec3(.5)))) return 1.;
  float s = 0.; float turn = hash3(gl_FragCoord.xyx) * 6.28;
  for (int i = 0; i < TAPS; i++) { float a = turn + float(i) * 2.4, r = uSoft * sqrt((float(i) + .5) / float(TAPS)); s += texture(uShadow, vec3(q.xy + vec2(cos(a), sin(a)) * r, q.z)); }
  return s / float(TAPS);
}
vec3 around(vec3 r, float rough) {
  // the room as polished metal sees it: warm walls, two soft boxes in front, blue window behind
  float up = r.y * .5 + .5; vec3 c = mix(vec3(.30, .11, .04), vec3(.62, .40, .26), smoothstep(.2, .9, up));
  c += vec3(.55, .42, .28) * smoothstep(.1, 1., r.z); float soft = mix(.06, .45, rough);
  c += vec3(3.6, 2.9, 2.0) * smoothstep(soft, 0., length(r - normalize(vec3(-.55, .62, .56))) - .30);
  c += vec3(1.7, 1.5, 1.35) * smoothstep(soft, 0., abs(r.x - .72) - .07) * smoothstep(-.2, .5, r.y) * step(0., r.z);
  c += vec3(.35, .55, 1.3) * smoothstep(soft + .2, 0., length(r - normalize(vec3(.1, .35, -1.))) - .3);
  c *= mix(1., smoothstep(-.02 - rough, .10 + rough, abs(r.y - .04)), .55);
  return c;
}
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.1416 * d * d); }
vec3 tone(vec3 c) { c *= uExposure; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
vec3 lit(vec3 base, vec3 n, vec3 world, float rough, float metal, float sheen, float skin, float shade, float sun) {
  vec3 v = normalize(uEye - world); float nv = clamp(dot(n, v), 0., 1.), nl = dot(n, uKey);
  float wrap = mix(.22, .5, skin), d = clamp((nl + wrap) / (1. + wrap), 0., 1.); d *= d * .35 + .65;
  vec3 key = uKeyColor * d * mix(sun, 1., .12);
  // light bleeds red through skin near the shadow edge
  key += vec3(.50, .10, .05) * skin * smoothstep(.55, 0., abs(nl)) * .5;
  float up = n.y * .5 + .5; vec3 fill = mix(uGround, uFill, up) * shade;
  float lamp = clamp(dot(n, normalize(vec3(.75, .25, .55))), 0., 1.); fill += vec3(.50, .27, .13) * lamp * shade;
  vec3 c = base * (1. - metal) * (key + fill);
  vec3 h = normalize(uKey + v); float a = max(rough * rough, .012), nh = clamp(dot(n, h), 0., 1.);
  vec3 f0 = mix(vec3(.04), base, metal), f = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
  c += f0 * min(ggx(nh, a), 28.) * clamp(nl, 0., 1.) * sun * .55 * uKeyColor;
  c += around(reflect(-v, n), rough) * f * mix(.45, 1.15, metal) * mix(1. - rough * .75, 1., metal) * mix(shade, 1., .25);
  // cool window light from behind draws the outline; warm lantern light answers from the other side
  float edge = pow(1. - nv, 2.6) * (1. - .85 * max(n.y, 0.) * max(n.y, 0.)); // floors and table tops keep their own colour
  c += uRim * edge * smoothstep(-.35, .7, dot(n, normalize(vec3(.35, .45, -.8)))) * (.35 + .65 * shade) * (base * .75 + .25);
  c += vec3(1.5, .72, .28) * edge * smoothstep(.0, .9, dot(n, normalize(vec3(-.95, .2, -.25)))) * (.3 + .7 * shade) * (base * .8 + .12);
  c += base * sheen * pow(1. - nv, 2.2) * (key + fill) * 1.5;
  return c;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
#define TAPS 6
in vec3 vWorld, vNormal, vRest; in vec4 vColor, vLook, vLightPos; in float vFur; flat in uvec2 vKind;
uniform float uShell, uHide, uFlash, uMirror; uniform vec3 uTint; out vec4 frag;
${LIGHT}
void main() {
  if (uMirror > .5 && vWorld.y > 0.) discard;
  vec3 n = normalize(vNormal), base = vColor.rgb; float shade = vColor.a, code = vLook.a * 255.;
  float skin = code >= 85. && code < 170. ? (code - 85.) / 80. : 0., glow = code >= 170. ? (code - 170.) / 85. : 0., sheen = code < 85. ? code / 80. : 0.;
  float rough = vLook.r, metal = vLook.g, alpha = 1.;
#ifdef SHELL
  // every strand is one cell of a grid laid over the resting body, so fur never swims while the body moves
  float f = FURSCALE; vec3 p = vRest * f * vec3(1., .40, 1.); p += (vec3(vnoise(vRest * 7.), vnoise(vRest * 7. + 9.), vnoise(vRest * 7. + 21.)) - .5) * uShell * 3.4;
  vec3 cell = floor(p); float grow = hash3(cell), r = length(fract(p) - .5);
  float tall = .38 + .62 * grow;
  if (vFur < .004 || uShell > tall) discard;
  alpha = smoothstep(.70 * (1. - uShell / tall) + .10, .70 * (1. - uShell / tall) - .02, r * .92);
  if (alpha < .12) discard;
  base *= mix(.62, 1.10, uShell) * (.90 + .2 * grow); shade = mix(shade * .85, 1., uShell * .55); sheen = .55; skin = .55;
#endif
#ifndef SHELL
  if (abs(vLook.r * 255. - 13.) < .5) { // eyes: the vertex carries the angle from the gaze, the rings are drawn per pixel
    float a = vColor.r * 90., low = vColor.g; bool deer = vColor.b > .5; float fw = max(fwidth(a), .4);
    vec3 iris = deer ? mix(vec3(.050, .018, .007), vec3(.42, .17, .045), smoothstep(26., 60., a) * (.25 + .75 * low)) : mix(vec3(.060, .022, .008), vec3(.34, .145, .040), smoothstep(16., 46., a) * (.25 + .75 * low));
    float rim = deer ? 62. : 47., hole = deer ? 34. : 25.;
    iris = mix(vec3(.004), iris, smoothstep(hole - fw, hole + fw + 2., a)); iris *= 1. - .7 * smoothstep(rim - 7., rim, a);
    base = mix(iris, mix(vec3(.88, .86, .84), vec3(.62, .44, .40), smoothstep(62., 92., a)), smoothstep(rim - fw, rim + fw, a)); shade *= .62 + .38 * smoothstep(.95, .3, 1. - low);
  }
#endif
  if (uHide > .5) { float e = pow(1. - clamp(dot(n, normalize(uEye - vWorld)), 0., 1.), 2.5); frag = vec4(tone(vec3(.012, .010, .030) + uTint * e), 1.); return; }
#ifndef SHELL
  // cloth and hide keep a faint weave so close-ups are not plastic
  if (metal < .5 && skin < .01 && glow < .01) base *= .93 + .14 * vnoise(vRest * 46.);
#endif
  vec3 c = lit(base, n, vWorld, rough, metal, sheen, skin, shade, shadowAt(vLightPos));
  c = mix(c, base * 1.9, glow); c += uTint * pow(1. - clamp(dot(n, normalize(uEye - vWorld)), 0., 1.), 2.) ; c = mix(c, vec3(2.4, 2.1, 1.5), uFlash);
  frag = vec4(tone(c), alpha);
}`;

const ROOM = `#version 300 es
precision highp float;
#define TAPS 6
in vec3 vWorld, vNormal, vRest; in vec4 vColor, vLook, vLightPos; in float vFur; flat in uvec2 vKind;
uniform float uMirrorOn, uAurora, uCalm; uniform sampler2D uReflect; uniform vec2 uSize; uniform vec4 uSpots[2]; uniform float uMirror; out vec4 frag;
${LIGHT}
float ridge(float x, float s) { return .5 * vnoise(vec3(x * s, 3., 1.)) + .3 * vnoise(vec3(x * s * 2.3, 8., 2.)) + .2 * vnoise(vec3(x * s * 5.1, 1., 7.)); }
vec2 pines(vec2 p, float s, float seed) { // x: inside a pine, y: snow lying on its tiers
  float x = p.x * s + seed, i = floor(x), h = .62 + .38 * hash3(vec3(i, seed, 2.)), y = p.y * s / (h * 1.7), f = abs(fract(x) - .5) * 2.;
  if (y < 0. || y > 1.) return vec2(0.); float t = fract(y * 3.5), w = (1. - y) * .86 * (1. - t * .42);
  return vec2(smoothstep(w + .03, w - .03, f), smoothstep(.45, .05, t) * smoothstep(w * .15, w, f) * .8 + .35 * smoothstep(w - .22, w, f));
}
vec3 outside() {
  vec3 d = normalize(vWorld - uEye); vec2 p = vWorld.xy + d.xy / max(-d.z, .1) * 5.; p.y -= 3.2; // the view lies five steps behind the glass
  vec3 c = mix(vec3(.10, .10, .38), vec3(.012, .016, .10), smoothstep(-1., 4., p.y)); c += vec3(.35, .12, .30) * exp(-abs(p.y + .2) * 1.6) * .6;
  vec2 g = p * 5.; float st = hash3(vec3(floor(g), 5.)); float tw = .6 + .4 * sin(uTime * (1. + st * 3.) + st * 40.);
  c += step(.86, st) * smoothstep(.16, .0, length(fract(g) - .5)) * tw * vec3(1.2, 1.2, 1.5);
  vec2 m = p - vec2(1.35, 2.5); float md = length(m); c = mix(c, vec3(1.9, 1.7, 1.25) * (.86 + .14 * vnoise(vec3(m * 6., 1.))), smoothstep(.42, .39, md)); c += vec3(.55, .48, .42) * exp(-md * 1.7);
  float band = p.y - 1.7 - .5 * sin(p.x * .9 + uTime * .12) - .25 * sin(p.x * 2.3 - uTime * .19); float ray = .55 + .45 * vnoise(vec3(p.x * 6. + uTime * .3, p.y * .4, uTime * .15));
  c += uAurora * exp(-band * band * 1.8) * ray * mix(vec3(.10, 1.5, .75), vec3(.85, .25, 1.35), smoothstep(-.4, 1.2, band));
  float far = -.3 + ridge(p.x + 9., .8) * 1.1; c = mix(c, mix(vec3(.17, .19, .42), vec3(.42, .46, .78), smoothstep(far - .55, far, p.y)), smoothstep(far + .02, far - .02, p.y));
  float near = -.85 + ridge(p.x + 3., .6) * .6; vec3 snow = mix(vec3(.20, .24, .50), vec3(.62, .68, .98), smoothstep(near - 1.2, near, p.y));
  c = mix(c, snow, smoothstep(near + .02, near - .02, p.y));
  vec2 h = vec2(p.x * 2.2, (p.y + .62) * 3.4); float hi = floor(h.x); if (hash3(vec3(hi, 4., 4.)) > .35 && abs(p.x) < 2.2) { vec2 f = vec2(fract(h.x) - .5, h.y);
    float wall = step(abs(f.x), .30) * step(-.35, f.y) * step(f.y, .22), roof = step(abs(f.x), .42 * (1. - (f.y - .2) / .42)) * step(.2, f.y);
    c = mix(c, vec3(.16, .07, .06), wall); c = mix(c, vec3(.85, .9, 1.15), roof); c += wall * step(length(max(abs(f - vec2(0., -.06)) - vec2(.09, .08), 0.)), .01) * vec3(3.2, 1.7, .5) * (.85 + .15 * sin(uTime * 2. + hi * 7.)); }
  vec2 t1 = pines(vec2(p.x, p.y + 1.25), 1.7, 4.), t2 = pines(vec2(p.x, p.y + 2.1), .80, 11.6) * smoothstep(.75, 1.0, abs(p.x));
  c = mix(c, mix(vec3(.10, .17, .33), vec3(.55, .62, .95), t1.y), t1.x * .92); c = mix(c, mix(vec3(.035, .085, .15), vec3(.72, .80, 1.10), t2.y), t2.x);
  for (int i = 0; i < 4; i++) { float k = float(i), s = 3.2 + k * 1.7; vec2 q = p * s * .55; q.y += uTime * (.35 + .16 * k) * s * .32; q.x += sin(uTime * .4 + k * 2. + q.y * .7) * .35;
    vec2 id = floor(q); vec2 o = vec2(hash3(vec3(id, k)), hash3(vec3(id, k + 9.))) * .6 + .2; c += smoothstep(.13, .02, length(fract(q) - o)) * step(.45, hash3(vec3(id, k + 3.))) * vec3(.9, .95, 1.15) * .8; }
  return c * 1.05;
}
void main() {
  vec3 n = normalize(vNormal), base = vColor.rgb; int kind = int(vKind.x); float rough = vLook.r, metal = vLook.g, sheen = 0., shade = vColor.a, glow = 0.; vec3 w = vRest;
  if (kind == 5) { vec3 c = outside(); vec3 v = normalize(uEye - vWorld); c += around(reflect(-v, n), .1) * .05; frag = vec4(tone(c), 1.); return; }
  if (kind == 1) { // floor boards
    float row = floor(w.z / .62), z = fract(w.z / .62), x = w.x + hash3(vec3(row, 1., 1.)) * 6., board = floor(x / 3.1); float id = hash3(vec3(row, board, 7.));
    float grain = vnoise(vec3(x * 1.6, w.z * 26., id * 40.)) * .6 + vnoise(vec3(x * 5., w.z * 70., id * 9.)) * .4;
    base = mix(vec3(.17, .050, .013), vec3(.40, .135, .036), id * .55 + grain * .55); 
    float gap = min(min(z, 1. - z) * .62, min(fract(x / 3.1), 1. - fract(x / 3.1)) * 3.1); base *= smoothstep(.0, .022, gap) * .75 + .25; rough = .30 + grain * .22;
    n = normalize(n + vec3(0., 0., (z - .5) * .02 + (grain - .5) * .05)); shade *= smoothstep(-3.7, -1.6, w.z) * .55 + .45; shade *= .55 + .45 * smoothstep(4.6, 3.2, abs(w.x));
  } else if (kind == 2) { // plaster
    float p = vnoise(w * 2.1) * .6 + vnoise(w * 7.) * .4; base *= .86 + .26 * p; rough = .92; shade *= .5 + .5 * smoothstep(8.2, 5.5, w.y);
  } else if (kind == 3 || kind == 4) { // painted panels, beams
    vec3 q = abs(vNormal.y) > .6 ? w.xzy : w; float along = aLongGrain(q, int(vKind.y)); base *= .72 + .5 * along; rough = mix(.38, .62, along);
  } else if (kind == 6) glow = .75;
  else if (kind == 7) { float ph = float(vKind.y); float on = .55 + .45 * sin(uTime * 2.2 + ph * 1.3) ; glow = mix(on, .8, uCalm); base *= .5 + on; }
  else if (kind == 8) { // rug
    vec2 q = (w.xz - vec2(0., 1.05)) / vec2(3.05, 1.55); float r = length(q); float ring = smoothstep(.02, .0, abs(r - .80) - .025) + smoothstep(.02, .0, abs(r - .69) - .008);
    float a = atan(q.y, q.x); float flake = smoothstep(.05, .0, abs(r * cos(mod(a, 1.0472) - .5236) - .28)) * step(r, .55) + step(abs(sin(a * 3.)) * r, .025) * step(r, .52);
    base = mix(vec3(.30, .006, .012), vec3(.80, .46, .16), clamp(ring, 0., 1.)); base = mix(base, vec3(.72, .52, .34), clamp(flake, 0., 1.) * .8); base *= .75 + .5 * vnoise(vec3(w.xz * 60., 1.)); rough = .95; sheen = .12;
  }
  float sun = shadowAt(vLightPos);
  // two lanterns throw pools of light on the walls and floor
  vec3 pools = vec3(0.); for (int i = 0; i < 2; i++) { vec3 to = uSpots[i].xyz - vWorld; float r2 = dot(to, to); float flick = 1. + .05 * sin(uTime * 9. + float(i) * 4.) * sin(uTime * 5.3) * (1. - uCalm); pools += vec3(1., .50, .17) * uSpots[i].w * flick * (.25 + .75 * max(0., dot(n, normalize(to)))) / (1. + r2 * 1.4); }
  // the room sits a step darker than the two stars of the show
  float far = smoothstep(2.5, -3.2, vWorld.z), high = smoothstep(4.5, 8.4, vWorld.y); shade *= mix(1., .62, far) * mix(1., .45, high);
  vec3 c = lit(base, n, vWorld, rough, metal, sheen, 0., shade, sun) * mix(.62, .40, max(far * .6, high)) + base * pools;
  if (kind == 1) { // window light lying on the boards, and the room mirrored in the varnish
    vec2 q = vec2(vWorld.x + .0 * vWorld.z, vWorld.z); float pane = smoothstep(1.5, 1.2, abs(q.x)) * smoothstep(-3.3, -2.6, q.y) * smoothstep(1.4, -1.5, q.y); c += base * vec3(.25, .45, 1.5) * pane * .55;
    if (uMirrorOn > .5) { vec4 m = texture(uReflect, gl_FragCoord.xy / uSize + n.xz * .02 + vec2((rough - .4) * .012, 0.)); vec3 v = normalize(uEye - vWorld); float fr = .13 + .5 * pow(1. - max(dot(n, v), 0.), 3.); c = mix(c, pow(m.rgb, vec3(2.2)) * .9, m.a * fr * (1.15 - rough)); }
  }
  c = mix(c, c * vec3(1.28, 1.06, .62) + vec3(.045, .024, .0), uGold); c = mix(c, base * (kind == 6 ? 3.0 : 2.0), glow);
  frag = vec4(tone(c), 1.);
}`;
const GRAIN = `
float aLongGrain(vec3 q, int axis) { vec3 s = axis == 0 ? vec3(1.2, 16., 16.) : axis == 1 ? vec3(16., 1.2, 16.) : vec3(16., 16., 1.2); return vnoise(q * s) * .65 + vnoise(q * s * 2.7) * .35; }
void main()`;

const DEPTH = `#version 300 es
precision mediump float; void main() {}`;
const SPRITE_V = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner; layout(location=1) in vec4 aPlace; layout(location=2) in vec4 aInk; layout(location=3) in vec4 aForm;
uniform mat4 uView; uniform vec2 uUp; out vec2 vAt; out vec4 vInk; flat out float vShape;
void main() { vAt = aCorner; vInk = aInk; vShape = aForm.x; float c = cos(aForm.y), s = sin(aForm.y); vec2 q = vec2(aCorner.x * aForm.z, aCorner.y); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aPlace.w;
  vec4 p = uView * vec4(aPlace.xyz, 1.); p.xy += q * uUp; gl_Position = p; }`;
// 0 soft glow, 1 four-point star, 2 solid dust, 3 ring, 4 ribbon, 5 light rays, 6 sweat drop, 7 heart
const SPRITE_F = `#version 300 es
precision highp float; in vec2 vAt; in vec4 vInk; flat in float vShape; out vec4 frag;
void main() { float r = length(vAt), a = 0.; int s = int(vShape + .5); vec3 c = vInk.rgb;
  if (s == 0) a = pow(max(0., 1. - r), 2.2);
  else if (s == 1) { vec2 q = abs(vAt); float k = max(0., 1. - r); a = clamp(.028 / (q.x * q.y * 9. + .012) * k * k, 0., 1.) + pow(k, 7.); }
  else if (s == 2) a = smoothstep(1., .25, r) * .8;
  else if (s == 3) a = smoothstep(.22, 0., abs(r - .76)) * step(r, 1.);
  else if (s == 4) { a = step(abs(vAt.x), 1.) * step(abs(vAt.y), 1.); c *= .7 + .3 * vAt.y; }
  else if (s == 5) { float t = atan(vAt.y, vAt.x); a = smoothstep(.0, .6, sin(t * 9.) ) * smoothstep(1., .1, r) * smoothstep(.02, .2, r) * .55; }
  else if (s == 6) { vec2 q = vAt * vec2(1.7, 1.); q.x *= 1. + max(0., q.y) * 1.3; a = smoothstep(.75, .62, length(q + vec2(0., .2))); c += .6 * smoothstep(.25, 0., length(vAt - vec2(-.14, -.3))); }
  else if (s == 7) { vec2 q = vec2(abs(vAt.x), -vAt.y + .1) * 1.15; q.y = -q.y; float d = q.x + q.y > 1. ? length(q - vec2(.25, .75)) - .3535 : min(length(q - vec2(0., 1.)), length(q - .5 * max(q.x + q.y, 0.))) * sign(q.x - q.y); a = smoothstep(.06, -.02, d - .18); c += .35 * smoothstep(.3, 0., length(vAt - vec2(-.3, .32))); }
  a *= vInk.a; frag = vec4(c * a, s == 4 || s == 6 || s == 7 || s == 2 ? a : a * .15); }`;

export function createRenderer(canvas, { high = false } = {}) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "low-power", preserveDrawingBuffer: false });
  if (!gl) return null;
  const programs = {};
  function program(name, vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p); programs[name] = { p, u: null };
  }
  function finish(name) {
    const { p } = programs[name], u = {};
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join("")}`);
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name: id } = gl.getActiveUniform(p, i); u[id.replace("[0]", "")] = gl.getUniformLocation(p, id); }
    programs[name] = { p, u };
  }
  /** The graphics driver prepares the programs beside the page; asking too early would freeze it, so wait until they are done. */
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  async function ready() {
    for (const name of Object.keys(programs)) {
      while (parallel && !gl.isContextLost() && !gl.getProgramParameter(programs[name].p, parallel.COMPLETION_STATUS_KHR)) await new Promise(done => setTimeout(done, 16));
      finish(name);
    }
  }
  const define = (src, text) => src.replace("#version 300 es", "#version 300 es\n" + text);
  const taps = src => src.replace("#define TAPS 6", `#define TAPS ${high ? 10 : 5}`);
  program("body", VERTEX, taps(FRAGMENT));
  program("shell", define(VERTEX, "#define SHELL"), taps(define(FRAGMENT, `#define SHELL\n#define FURSCALE ${high ? "44." : "36."}`)).replace("#define TAPS 10", "#define TAPS 4"));
  program("room", define(VERTEX, "#define ROOM"), taps(ROOM).replace("void main()", GRAIN));
  program("depth", VERTEX, DEPTH);
  program("sprite", SPRITE_V, SPRITE_F);

  const shadowSize = high ? 2048 : 1024, shadowTex = gl.createTexture(), shadowFbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
  for (const [k, v] of [["TEXTURE_MIN_FILTER", gl.LINEAR], ["TEXTURE_MAG_FILTER", gl.LINEAR], ["TEXTURE_WRAP_S", gl.CLAMP_TO_EDGE], ["TEXTURE_WRAP_T", gl.CLAMP_TO_EDGE], ["TEXTURE_COMPARE_MODE", gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, gl[k], v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);

  // the mirrored characters, small and soft, for the varnished floor
  const mirror = { tex: gl.createTexture(), fbo: gl.createFramebuffer(), depth: gl.createRenderbuffer(), w: 0, h: 0 };
  function sizeMirror(w, h) {
    if (mirror.w === w && mirror.h === h) return;
    Object.assign(mirror, { w, h });
    gl.bindTexture(gl.TEXTURE_2D, mirror.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [["TEXTURE_MIN_FILTER", gl.LINEAR], ["TEXTURE_MAG_FILTER", gl.LINEAR], ["TEXTURE_WRAP_S", gl.CLAMP_TO_EDGE], ["TEXTURE_WRAP_T", gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, gl[k], v);
    gl.bindRenderbuffer(gl.RENDERBUFFER, mirror.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mirror.depth);
  }

  function mesh({ data, index, solid, fur }) {
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    const at = (i, n, type, norm, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 32, off); };
    at(0, 3, gl.FLOAT, false, 0); at(1, 3, gl.BYTE, true, 12); at(2, 4, gl.UNSIGNED_BYTE, true, 16); at(3, 4, gl.UNSIGNED_BYTE, true, 20);
    gl.enableVertexAttribArray(4); gl.vertexAttribIPointer(4, 4, gl.UNSIGNED_BYTE, 32, 24); at(5, 4, gl.UNSIGNED_BYTE, true, 28);
    gl.bindVertexArray(null);
    return { vao, solid, fur, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(vb); gl.deleteBuffer(ib); } };
  }

  const SPRITES = 420, sprites = new Float32Array(SPRITES * 12), spriteVao = gl.createVertexArray(), spriteVb = gl.createBuffer();
  gl.bindVertexArray(spriteVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteVb); gl.bufferData(gl.ARRAY_BUFFER, sprites.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 1; i <= 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, (i - 1) * 16); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(null);

  const unitKey = (([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; })([-.52, .86, .72]);

  /** objects: [{ mesh, bones, room, hide, flash, tint, wind, still }]; back = the window colours behind the show stage */
  function render({ view, projection, eye, objects, time = 0, gold = 0, aurora = 0, calm = false, sprites: list = [], center = [0, 1.8, 0], reach = 5, exposure = 1, soft = true, clear = [0, 0, 0, 0], spots = [[0, 0, 0, 0], [0, 0, 0, 0]] }) {
    if (gl.isContextLost()) return;
    const width = canvas.width, height = canvas.height, vp = M.mul(projection, view);
    const from = unitKey.map((v, i) => center[i] + v * 12), light = M.mul(M.ortho(reach, reach, 2, 24), M.look(from, center));
    const common = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uLight, false, light); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uKey, unitKey);
      gl.uniform3fv(u.uKeyColor, gold ? [2.9, 2.15, 1.25] : [2.65, 2.05, 1.52]); gl.uniform3fv(u.uFill, [.52, .43, .50]); gl.uniform3fv(u.uGround, [.42, .17, .075]); gl.uniform3fv(u.uRim, [.75, 1.05, 2.1]);
      gl.uniform1f(u.uGold, gold); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uExposure, exposure * .66); gl.uniform1f(u.uSoft, high ? .0042 : .0036); gl.uniform1i(u.uShadow, 0); gl.uniform1f(u.uMirror, 0);
    };
    const draw = (o, u) => {
      gl.uniformMatrix4fv(u.uBones, false, o.bones); gl.bindVertexArray(o.mesh.vao); gl.drawElements(gl.TRIANGLES, o.mesh.solid, gl.UNSIGNED_INT, 0);
    };
    const paint = (o, u) => { gl.uniform1f(u.uHide, o.hide ?? 0); gl.uniform1f(u.uFlash, o.flash ?? 0); gl.uniform3fv(u.uTint, o.tint ?? [0, 0, 0]); };
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    // 1. shadows
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.viewport(0, 0, shadowSize, shadowSize); gl.clear(gl.DEPTH_BUFFER_BIT);
    { const { p, u } = programs.depth; gl.useProgram(p); gl.uniformMatrix4fv(u.uView, false, light); gl.uniform1f(u.uMirror, 0);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); for (const o of objects) if (!o.room && !o.still) draw(o, u); gl.disable(gl.POLYGON_OFFSET_FILL); }
    const hasRoom = objects.some(o => o.room);
    gl.activeTexture(gl.TEXTURE0); if (high && hasRoom) sizeMirror(Math.max(2, width >> 1), Math.max(2, height >> 1));
    gl.bindTexture(gl.TEXTURE_2D, shadowTex); // after sizeMirror, which borrows the same slot
    // 2. the upside-down room for the floor
    if (high && hasRoom) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.fbo); gl.viewport(0, 0, mirror.w, mirror.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const b = programs.body; common(b); gl.uniformMatrix4fv(b.u.uView, false, vp); gl.uniform1f(b.u.uMirror, 1); gl.frontFace(gl.CW);
      for (const o of objects) if (!o.room) { paint(o, b.u); draw(o, b.u); }
      gl.frontFace(gl.CCW);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.clearColor(...clear); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // 3. bodies first, so the costly room behind them is skipped
    const b = programs.body; common(b); gl.uniformMatrix4fv(b.u.uView, false, vp);
    for (const o of objects) if (!o.room) { paint(o, b.u); draw(o, b.u); }
    const s = programs.shell, layers = high ? 18 : 9; common(s); gl.uniformMatrix4fv(s.u.uView, false, vp);
    if (soft) { gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, false); }
    for (const o of objects) {
      if (o.room || !o.mesh.fur) continue;
      paint(o, s.u); gl.uniformMatrix4fv(s.u.uBones, false, o.bones); gl.uniform1f(s.u.uWind, o.wind ?? .12); gl.bindVertexArray(o.mesh.vao);
      for (let i = 1; i <= layers; i++) { gl.uniform1f(s.u.uShell, i / layers); gl.drawElements(gl.TRIANGLES, o.mesh.fur, gl.UNSIGNED_INT, o.mesh.solid * 4); }
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, true);
    if (hasRoom) {
      const r = programs.room; common(r); gl.uniform3fv(r.u.uRim, [.05, .06, .10]); gl.uniformMatrix4fv(r.u.uView, false, vp); gl.uniform1f(r.u.uMirrorOn, high ? 1 : 0); gl.uniform1f(r.u.uAurora, aurora); gl.uniform1f(r.u.uCalm, calm ? 1 : 0);
      gl.uniform2f(r.u.uSize, width, height); gl.uniform4fv(r.u.uSpots, spots.flat()); gl.uniform1i(r.u.uReflect, 1);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, high ? mirror.tex : null); gl.activeTexture(gl.TEXTURE0);
      for (const o of objects) if (o.room) draw(o, r.u);
    }
    // 4. light, sparkles, dust
    const n = Math.min(SPRITES, list.length);
    if (n) {
      for (let i = 0; i < n; i++) { const q = list[i]; sprites.set([q.x, q.y, q.z, q.size, q.r, q.g, q.b, q.a, q.shape, q.turn ?? 0, q.thin ?? 1, 0], i * 12); }
      const { p, u } = programs.sprite; gl.useProgram(p); gl.uniformMatrix4fv(u.uView, false, vp); gl.uniform2f(u.uUp, projection[0], projection[5]);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.bindBuffer(gl.ARRAY_BUFFER, spriteVb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sprites, 0, n * 12);
      gl.bindVertexArray(spriteVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }
  return { gl, ready, mesh, render, lose: () => gl.getExtension("WEBGL_lose_context")?.loseContext() };
}
