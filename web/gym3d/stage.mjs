// 체육관 무대: 방, 기구, 산타, 순록, 빛가루를 한 화면에 세우고 손가락을 받는다.
import { Reindeer, Santa } from "./actor.mjs";
import { BONES, createRenderer, M, Q } from "./render.mjs";
import { PLACE } from "./room.mjs";
import { signature } from "../gym-touch.mjs";

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const HOME = { santa: { x: -1.45, z: .35, yaw: .12, scale: .94 }, reindeer: { x: 1.62, z: -.35, yaw: .74, scale: .92 } };
const still = m => { const b = new Float32Array(BONES * 16); b.set(m); return b; };

/** Shapes are made beside the page; two helpers so both characters come up together. */
function maker() {
  const waiting = new Map(), workers = []; let next = 0, here = null;
  try {
    for (let i = 0; i < 2; i++) {
      const w = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
      w.onmessage = ({ data: { id, made, error } }) => { const job = waiting.get(id); waiting.delete(id); if (error) job?.fail(new Error(error)); else job?.done(made); };
      w.onerror = event => { event.preventDefault?.(); for (const { retry } of waiting.values()) retry(); waiting.clear(); workers.length = 0; };
      workers.push(w);
    }
  } catch { workers.length = 0; }
  const local = async job => { here ??= import("./worker.mjs"); return (await here).build(job); };
  return {
    make(job, lane = next) { if (!workers.length) return local(job); const id = ++next; return new Promise((done, fail) => { waiting.set(id, { done, fail, retry: () => local(job).then(done, fail) }); workers[lane % workers.length].postMessage({ id, job }); }); },
    close() { workers.forEach(w => w.terminate()); },
  };
}

export async function createStage(canvas, { states, items = [], gold = false, high = false, calm = false, onTouch, onFrame, onLost } = {}) {
  const renderer = createRenderer(canvas, { high });
  if (!renderer) return null;
  const work = maker(), fine = high ? .85 : .62, meshes = new Map();
  const load = async (job, lane) => { const key = JSON.stringify(job); if (!meshes.has(key)) meshes.set(key, work.make(job, lane).then(made => renderer.mesh(made))); return meshes.get(key); };
  const actors = { santa: new Santa(states.santa.tier, { ...HOME.santa }), reindeer: new Reindeer(states.reindeer.tier, { ...HOME.reindeer }) };
  let dead = false, frame = 0;
  const [santaMesh, deerMesh, room, garland, ...props] = await Promise.all([
    load({ kind: "santa", tier: states.santa.tier, fine }, 0), load({ kind: "reindeer", tier: states.reindeer.tier, fine }, 1), load({ kind: "room", gold }, 1), load({ kind: "garland", gold }, 1),
    ...[1, 2, 3].map(level => load({ kind: "prop", level, tier: states.santa.tier }, 1)),
  ]);
  const furniture = items.filter(({ level, who }) => !(level === 27 && who === "reindeer")).map(({ level, who }) => ({ level, who, place: PLACE[who][level], mesh: null, spring: 0, speed: 0, born: 0 }));
  const aurora = items.some(({ level, who }) => level === 27 && who === "reindeer") ? 1 : 0;
  Promise.all(furniture.map(async f => { f.mesh = await load({ kind: "item", level: f.level, who: f.who, fine: high ? 1 : .7 }, 0); })).catch(error => console.error(error));

  // ── light dust, sparkles, sweat, hearts ──
  const bits = [];
  const emit = (n, make) => { if (calm) n = Math.min(n, 0); for (let i = 0; i < n && bits.length < 300; i++) bits.push({ age: 0, life: 1, vx: 0, vy: 0, vz: 0, fall: 0, drag: 0, size: .1, r: 1, g: 1, b: 1, a: 1, shape: 0, spin: 0, turn: Math.random() * TAU, ...make(i) }); };
  const spread = v => (Math.random() - .5) * 2 * v;
  const effects = {
    dust: ([x, y, z], k = 1) => emit(Math.round(12 * k), i => { const a = i / (12 * k) * TAU; return { x, y: y + .06, z, vx: Math.cos(a) * 1.7 * k, vy: .35 + Math.random() * .5, vz: Math.sin(a) * .8 * k, drag: 3, life: .75, size: .16 + .12 * k, r: .80, g: .62, b: .46, a: .42, shape: 2, grow: 1.2 }; }),
    stars: ([x, y, z], n = 14, k = 1) => emit(n, () => ({ x: x + spread(.3), y: y + spread(.3), z: z + spread(.2), vx: spread(2.2) * k, vy: 1 + Math.random() * 2.2 * k, vz: spread(1), fall: 2.6, drag: 1.2, life: 1 + Math.random() * .7, size: .16 + Math.random() * .16, r: 1.7, g: 1.25, b: .55, shape: 1, spin: spread(3) })),
    glitter: ([x, y, z], k = .5) => emit(1, () => ({ x: x + spread(k), y: y + spread(k), z: z + spread(k * .5), vy: -.18, life: 1.3, size: .08 + Math.random() * .12, r: 1.6, g: 1.35, b: .8, shape: 1, turn: 0 })),
    sweat: ([x, y, z], n = 2) => emit(n, i => ({ x: x + (i % 2 ? .45 : -.45), y, z, vx: (i % 2 ? 1 : -1) * (.8 + Math.random() * .5), vy: 1.1, fall: 4, life: .7, size: .10, r: .55, g: .85, b: 1.1, a: .9, shape: 6, spin: 0, turn: 0 })),
    hearts: ([x, y, z], n = 6) => emit(n, () => ({ x: x + spread(.5), y: y + spread(.2), z: z + .2, vx: spread(.4), vy: .8 + Math.random() * .6, drag: .6, life: 1.4, size: .13 + Math.random() * .08, r: 1.0, g: .25, b: .32, shape: 7, turn: spread(.3) })),
    ring: ([x, y, z], k = 1, c = [1.4, 1, .5]) => emit(1, () => ({ x, y, z, life: .55, size: .3 * k, grow: 6 * k, r: c[0], g: c[1], b: c[2], a: .8, shape: 3 })),
    puff: ([x, y, z]) => emit(12, () => ({ x, y, z, vx: spread(.6) - .2, vy: spread(.4) + .1, vz: 1.5 + Math.random(), drag: 2.4, life: .8, size: .10, grow: 1.6, r: .95, g: .97, b: 1, a: .35, shape: 2 })),
    confetti: ([x, y, z], n = 60) => emit(n, i => { const c = [[1, .25, .3], [1, .75, .25], [.35, .85, .5], [.4, .6, 1], [1, .95, .85]][i % 5]; return { x: x + spread(1.4), y: y + 1.4 + spread(.4), z: z + spread(.6), vx: spread(2.4), vy: 2 + Math.random() * 3, vz: spread(1), fall: 5, drag: 1.4, life: 2.4, size: .075, thin: .55, r: c[0], g: c[1], b: c[2], shape: 4, spin: spread(9) }; }),
    crumbs: ([x, y, z], c = [.75, .40, .14]) => emit(10, () => ({ x: x + spread(.2), y: y + .5, z: z + .4, vx: spread(1.4), vy: 1.6 + Math.random() * 1.6, vz: .6, fall: 5.5, life: 1.3, size: .07 + Math.random() * .06, r: c[0], g: c[1], b: c[2], shape: 2 })),
    snow: () => emit(3, () => ({ x: spread(3.8), y: 8, z: spread(2) + .6, vx: spread(.3), vy: -1.3 - Math.random() * .7, life: 6, size: .05 + Math.random() * .05, r: 1, g: 1, b: 1.1, a: .9, shape: 2 })),
    comet: () => emit(1, () => ({ x: -4.6, y: 6.6, z: 1.2, vx: 4.4, vy: .5, fall: .5, life: 2.4, size: .34, r: 1.9, g: 1.5, b: .8, shape: 1, trail: true })),
  };
  const sprite = bit => { const k = bit.age / bit.life, fade = Math.min(1, k * 8) * (1 - k) ** .7; return { ...bit, size: bit.size + (bit.grow ?? 0) * bit.age * .5, a: bit.a * fade * (bit.shape === 1 ? .55 + .45 * Math.sin(bit.age * 14 + bit.x * 9) : 1) }; };

  // ── camera: a finger or the pointer leans the whole room, which makes the depth visible ──
  const cam = { yaw: 0, lift: 0, toYaw: 0, toLift: 0, shake: 0, zoom: 1, toZoom: 1, at: [0, 3.36, 0], to: [0, 3.36, 0] };
  let view, projection, eye, vp, mode = null, snowing = 0;
  function aim(t) {
    const aspect = canvas.width / canvas.height, half = 3.62 / Math.min(1, aspect / .75) * .75 / .75, d = 17;
    cam.yaw += (cam.toYaw - cam.yaw) * .09; cam.lift += (cam.toLift - cam.lift) * .09; cam.zoom += (cam.toZoom - cam.zoom) * .09; cam.at = cam.at.map((v, i) => v + (cam.to[i] - v) * .09);
    const breathe = calm ? 0 : Math.sin(t * .35) * .012, yaw = cam.yaw + breathe, jolt = cam.shake * .11; cam.shake *= .88;
    if (mode) { const m = mode; eye = [Math.sin(yaw) * 13, m.eye, Math.cos(yaw) * 13]; view = M.look(eye, [0, m.cy, 0]); projection = M.perspective(2 * Math.atan(m.tall / 2 / 13), aspect, 1, 60); }
    else { const c = cam.at; eye = [c[0] + Math.sin(yaw) * d, 4.5 + cam.lift * 3, Math.cos(yaw) * d]; view = M.look(eye, [c[0] + jolt * Math.sin(t * 90), c[1] + jolt * Math.cos(t * 77), 0]); projection = M.perspective(2 * Math.atan(half / cam.zoom / aspect / d), aspect, 1, 60); }
    vp = M.mul(projection, view);
  }
  /** a point in the room → 0..1 across and down the canvas */
  function project([x, y, z]) { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return [(vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w * .5 + .5, .5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w * .5]; }

  // ── hands ──
  function pick(px, py) {
    const box = canvas.width / canvas.height, away = point => { const [x, y] = project(point); return Math.hypot((x - px) * box, y - py); };
    // the moon and the lamp are small: a finger right on them means them, even with an antler in front
    const moon = away([1.2 + cam.yaw * -5, 5.65, -3.4]), lamp = away([0, 6.9, .2]);
    if (moon < .036) return { who: "moon", zone: "moon" };
    if (lamp < .055) return { who: "lamp", zone: "lamp" };
    let best = null;
    for (const who of ["santa", "reindeer"]) for (const [zone, p] of Object.entries(actors[who].at ?? {})) { if (zone === "top" || zone === "mouth") continue; const wide = { chest: .8, back: .7, belly: .8, mane: .85, armL: .9, armR: .9, antler: .75, hat: .9, boots: .85, hooves: .75 }[zone] ?? 1.15, d = away(p) * wide - (who === "santa" ? .004 : 0); if (d < (best?.d ?? .125)) best = { who, zone, d }; }
    let thing = null;
    for (const f of furniture) { if (!f.mesh) continue; const [x, y, z, , s] = f.place, d = away([x, y + (y > 7 ? -1 : y > 2 ? 0 : f.level === 17 ? 2.4 : .55 * s), z]); if (d < (thing?.d ?? .085)) thing = { who: "item", zone: f.level, owner: f.who, item: f, d }; }
    // something standing behind a body is only meant when the finger is clear of that body
    const hidden = best && best.d < .085 && thing?.item.place[2] < actors[best.who].place.z - .8;
    if (thing && !hidden && (!best || thing.d < Math.min(.05, best.d * .85))) return thing;
    return best ?? (moon < .07 ? { who: "moon", zone: "moon" } : { who: "room", zone: "room" });
  }
  let press = null;
  const where = event => { const b = canvas.getBoundingClientRect(); return [(event.clientX - b.left) / b.width, (event.clientY - b.top) / b.height]; };
  const gaze = ([x, y]) => { for (const who of ["santa", "reindeer"]) { const p = actors[who].at?.nose; if (!p) continue; const [a, b] = project(p); actors[who].aim = [clamp((x - a) * 3, -1, 1), clamp((b - y) * 3, -1, 1)]; } };
  const down = event => { press = { id: event.pointerId, at: where(event), x: event.clientX, yaw: cam.toYaw, moved: false, start: performance.now() }; gaze(press.at); press.hold = setTimeout(() => { if (press && !press.moved) { const hit = pick(...press.at); press.held = true; onTouch?.({ ...hit, at: press.at, hold: true }); } }, 750); };
  const move = event => {
    const at = where(event); if (press?.id !== event.pointerId) { if (event.pointerType === "mouse") { gaze(at); if (!calm && !mode) cam.toYaw = (at[0] - .5) * -.10; } return; }
    gaze(at); const dx = event.clientX - press.x; if (Math.abs(dx) > 9) { press.moved = true; clearTimeout(press.hold); canvas.setPointerCapture?.(event.pointerId); }
    if (press.moved) cam.toYaw = clamp(press.yaw - dx * .0032, mode ? -4 : -.30, mode ? 4 : .30);
  };
  const up = event => {
    if (press?.id !== event.pointerId) return; const p = press; press = null; clearTimeout(p.hold);
    if (event.type === "pointerup" && !p.moved && !p.held) onTouch?.({ ...pick(...p.at), at: p.at });
    setTimeout(() => { if (!press) { if (!mode) cam.toYaw = 0; for (const a of Object.values(actors)) a.aim = [0, 0]; } }, 900);
  };
  const leave = () => { if (!press) { cam.toYaw = mode ? cam.toYaw : 0; for (const a of Object.values(actors)) a.aim = [0, 0]; } };
  for (const [name, f] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["pointerleave", leave]]) canvas.addEventListener(name, f);

  // ── size: never more pixels than the device draws comfortably ──
  let sharp = Math.min(globalThis.devicePixelRatio || 1, high ? 2 : 1.4), slow = 0, quick = 0;
  function fit() { const w = Math.max(2, Math.round(canvas.clientWidth * sharp)), h = Math.max(2, Math.round(canvas.clientHeight * sharp)); if (canvas.clientWidth && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; } }

  const one = still(M.id()), ownWork = { santa: 0, reindeer: 0 };
  let last = 0, clock = 0, wasFeet = [];
  function step(now) {
    if (dead) return; frame = requestAnimationFrame(step);
    if (document.hidden || !canvas.isConnected) { last = now; return; }
    const gap = now - last; if (gap < (calm ? 90 : 12)) return; last = now;
    const dt = Math.min(.05, gap / 1000);
    // a phone that cannot keep up gets fewer pixels, not fewer frames
    if (gap > 34 && gap < 400) slow++; else quick++;
    if (slow + quick > 90) { if (slow > 45 && sharp > .7) sharp = Math.max(.7, sharp * .8); slow = quick = 0; }
    draw(dt);
  }
  function draw(dt) {
    clock += dt; fit(); const objects = []; aim(clock);
    const cast = mode ? mode.cast : [["santa", actors.santa, santaMesh], ["reindeer", actors.reindeer, deerMesh]];
    for (const [kind, actor, mesh, look = {}] of cast) {
      if (look.off) continue;
      actor.update(clock, dt, { calm }); objects.push({ mesh, bones: actor.bones, wind: actor.wind ?? .10, ...look }); if (!calm) trail(kind, actor, dt);
      if (kind === "santa" && actor.hold) {
        const [a, b] = actor.hands, tier = actor.tier;
        if (actor.hold === 1) actor.hands.forEach((h, i) => objects.push({ mesh: props[0], bones: still(M.mul(M.about([0, 0, 0], Q.mul(Q.axis([0, 1, 0], actor.place.yaw + (i ? -.35 : .35)), Q.axis([0, 0, 1], 0)), 1, h), M.id())) }));
        else { const c = actor.hold === 2 ? a.map((v, i) => (v + b[i]) / 2) : [b[0] + .1, b[1] + .12, b[2] + .5], tilt = actor.hold === 2 ? Math.atan2(b[1] - a[1], b[0] - a[0]) : -.46 + Math.sin(clock * 3) * .05; // tipped clear of the hat
          objects.push({ mesh: props[actor.hold - 1], bones: still(M.about([0, 0, 0], Q.mul(Q.axis([0, 1, 0], actor.place.yaw), Q.axis([0, 0, 1], tilt)), actor.hold === 2 ? .80 + tier * .03 : .80, c)) }); }
      }
    }
    if (!mode) {
      for (const f of furniture) { if (!f.mesh) continue; f.born = Math.min(1, f.born + dt * 2.5); f.speed += (-f.spring * 190 - f.speed * 9) * dt; f.spring += f.speed * dt; const [x, y, z, turn, s] = f.place, hang = y > 2.5, pop = f.hop > 0 ? Math.sin(Math.min(1, f.hop) * Math.PI) : 0; f.hop = Math.max(0, (f.hop ?? 0) - dt * 3.2); const sway = hang && !calm ? Math.sin(clock * 1.1 + x) * .035 : 0;
        f.bones ??= new Float32Array(BONES * 16); f.bones.set(M.about([0, 0, 0], Q.mul(Q.axis([0, 1, 0], turn + (y > 7 && !calm ? clock * .10 : 0)), Q.axis([0, 0, 1], f.spring + sway)), s * mix(.6, 1, f.born), [x, y + pop * .26, z])); objects.push({ mesh: f.mesh, bones: f.bones }); }
      objects.push({ mesh: garland, bones: one, wind: .04, still: true }, { mesh: room, bones: one, room: true });
    }
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.age += dt; if (b.age > b.life) { bits.splice(i, 1); continue; } const k = Math.exp(-b.drag * dt); b.vx *= k; b.vz *= k; b.vy = b.vy * k - b.fall * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.turn += b.spin * dt; if (b.trail) effects.glitter([b.x, b.y, b.z], .1); if (b.y < .05 && b.fall) { b.y = .05; b.vy *= -.35; } }
    const list = bits.map(sprite);
    if (mode) {
      mode.lights(list, clock);
      renderer.render({ view, projection, eye, time: clock, objects, sprites: list.sort((a, b) => a.z - b.z), center: [0, 2.2, 0], reach: 4.4, clear: mode.clear, calm });
    } else {
      if (snowing > 0) { snowing -= dt; effects.snow(); }
      const glow = (x, y, z, size, a, c = [1.2, .62, .22]) => list.push({ x, y, z, size, r: c[0], g: c[1], b: c[2], a, shape: 0 });
      glow(0, 6.9, .5, 1.5, .34); for (const d of [-1, 1]) glow(d * 1.98, 4.5, -2.7, .95, .42 * (calm ? 1 : 1 + .06 * Math.sin(clock * 9 + d * 2)));
      if (!calm) for (let i = 0; i < 22; i++) { const a = i * 2.4, u = (clock * .035 + i * .137) % 1; list.push({ x: Math.sin(a * 3.1 + clock * .12) * 3, y: 6.6 - u * 6, z: 2.2 + Math.cos(a) * 1.2, size: .022 + .012 * (i % 3), r: 1.3, g: .95, b: .6, a: .5 * Math.sin(u * Math.PI), shape: 0 }); }
      renderer.render({ view, projection, eye, time: calm ? 1 : clock, objects, sprites: list, center: [0, 2.6, -.2], reach: 5, clear: [.05, .02, .02, 1], gold: gold ? 1 : 0, aurora, calm, spots: [[-1.98, 4.5, -2.85, 2.6 * (dim ? .4 : 1)], [1.98, 4.5, -2.85, 2.6 * (dim ? .4 : 1)]], exposure: dim ? .55 : 1 });
    }
    onFrame?.({ clock, project, actors });
  }
  let dim = false;
  /** what a body leaves in the air by itself: sweat for the first ones, starlight for the last */
  function trail(kind, actor, dt) {
    const chance = rate => Math.random() < rate * dt, { tier } = actor;
    if (kind === "santa") {
      if (tier === 1 && !actor.busy && chance(.5)) effects.sweat(actor.at.hat, 1); if (tier === 8 && chance(9)) effects.glitter(actor.at.chest, 1.3); if (tier === 7 && chance(2)) effects.glitter(actor.at.chest, 1.2);
    } else {
      if (tier >= 7) for (const f of actor.feet) if (chance(tier === 8 ? 5 : 3)) effects.glitter(f, .16);
      if (tier === 8) for (const p of actor.antlerTips) bits.length < 260 && chance(.9) && effects.glitter(p, .05);
      if (tier === 6 && !calm && chance(5)) emit(1, () => ({ x: 4.4, y: 1 + Math.random() * 3.4, z: 1 + spread(.8), vx: -5, life: 1.3, size: .30, thin: 1, r: .8, g: .9, b: 1.2, a: .10, shape: 0 }));
    }
  }

  await renderer.ready();
  canvas.addEventListener("webglcontextlost", event => { event.preventDefault(); if (!dead) { stop(); onLost?.(); } });
  function stop() { dead = true; cancelAnimationFrame(frame); work.close(); }
  fit(); aim(0); draw(.016); frame = requestAnimationFrame(step);

  /** 레벨업 무대: the canvas moves into the dialog and shows one body on a lit podium */
  async function show(kind, from, to, { reveal, reward } = {}) {
    const Body = kind === "santa" ? Santa : Reindeer, place = { x: 0, z: 0, yaw: kind === "santa" ? 0 : .62, scale: 1 }, make = async tier => [kind, new Body(tier, { ...place }), await load({ kind, tier, fine }, 0), {}];
    const before = reveal ? await make(from) : null, after = await make(to), top = Math.max(after[1].rig.top, 4.2); if (kind === "reindeer") for (const c of [before, after]) if (c) c[1].place.x = .1;
    if (before) { before[3].hide = 1; before[3].tint = [1.1, .75, .3]; after[3].off = true; }
    let rays = 0;
    mode = { cast: [before, after].filter(Boolean), eye: 3.0, cy: top / 2 - .05, tall: top * 1.17 + .5, clear: [.118, .098, .235, 1], lights(list, t) { rays += ((mode.lit ? 1 : .25) - rays) * .06; list.push({ x: 0, y: top * .52, z: -3, size: 4.6, r: 1.1, g: .72, b: .30, a: rays * .75, shape: 5, turn: calm ? 0 : t * .16 }, { x: 0, y: top * .5, z: -2.8, size: 3.6, r: .95, g: .55, b: .25, a: .55 * rays, shape: 0 }, { x: 0, y: .02, z: 0, size: 2.5, r: .8, g: .5, b: .25, a: .35, shape: 0 }); } };
    cam.toYaw = cam.yaw = 0; bits.length = 0;
    return {
      /** the silhouette swells and trembles */
      tremble() { before && (before[1].place.scale = 1.02); mode.quiver = true; if (before) before[1].play(kind === "santa" ? "strain" : "shake", 1.6); },
      burst() { if (before) { before[3].off = true; after[3].off = false; } mode.lit = true; after[3].flash = 1; const c = [0, top * .45, .4]; effects.ring(c, 2.2); effects.stars(c, 34, 1.7); effects.confetti(c, reward ? 90 : 46); const t0 = clock, grow = () => { const k = Math.min(1, (clock - t0) / .7); after[3].flash = Math.max(0, 1 - k * 1.6); after[1].place.scale = calm ? 1 : .55 + .45 * (1 + 1.6 * Math.pow(1 - k, 2) * Math.sin(k * 9)); after[1].place.yaw = place.yaw + (calm ? 0 : (1 - k) ** 2 * TAU); if (k < 1 && mode) requestAnimationFrame(grow); else after[1].place.scale = 1; }; grow(); setTimeout(() => after[1].play(...signature(kind, to)), 650); },
      plain() { mode.lit = true; after[1].play(...signature(kind, to)); effects.stars([0, top * .5, .4], 16, 1.2); if (reward) effects.confetti([0, top * .5, .4], 70); },
      end() { mode = null; bits.length = 0; cam.toYaw = cam.yaw = 0; },
    };
  }
  /** 출동식: both on one podium, taking turns to show off */
  function parade() {
    const cast = [["santa", new Santa(states.santa.tier, { x: -1.15, z: .35, yaw: .16, scale: .95 }), santaMesh, {}], ["reindeer", new Reindeer(states.reindeer.tier, { x: 1.35, z: -.35, yaw: .74, scale: .92 }), deerMesh, {}]];
    mode = { cast, eye: 3.4, cy: 2.75, tall: 6.1, clear: [.13, .075, .19, 1], lights(list, t) { list.push({ x: 0, y: 2.8, z: -3, size: 4.6, r: 1.1, g: .72, b: .30, a: .55, shape: 5, turn: calm ? 0 : t * .12 }, { x: 0, y: 2.6, z: -2.8, size: 4, r: .95, g: .55, b: .25, a: .5, shape: 0 }); } };
    cam.toYaw = cam.yaw = 0; bits.length = 0; let turn = 0;
    const next = () => { const [kind, actor] = cast[turn % 2]; actor.play(...(turn < 2 ? ["cheer", 2.4] : signature(kind, actor.tier))); if (turn === 0) { cast[1][1].play("cheer", 2.4); turn = 1; effects.confetti([0, 3, .5], 80); } else effects.stars([actor.place.x, 2.4, .6], 14); turn++; };
    next(); const timer = setInterval(next, 3400);
    return { end() { clearInterval(timer); mode = null; bits.length = 0; } };
  }
  /** they step toward each other for a shared pose, then back */
  function together(seconds) {
    if (calm) return; const from = clock, run = () => { const k = clamp((clock - from) / seconds, 0, 1), near = Math.sin(k * Math.PI) ** .5 * .22; for (const [who, side] of [["santa", 1], ["reindeer", -1]]) actors[who].place.x = HOME[who].x + side * near * (k < 1 ? 1 : 0); if (k < 1 && !dead) requestAnimationFrame(run); }; run();
  }
  return {
    parade, together, actors, effects, project, show, high, spot: { moon: [1.2, 5.65, -3], lamp: [0, 6.8, .5], both: [0, 2.6, 1.2] },
    place: f => { const [x, y, z, , k] = f.place; return [x, y > 7 ? y - 1.2 : y > 2 ? y : .7 * k, z + .4]; },
    shake(k = 1) { if (!calm) cam.shake = Math.max(cam.shake, k); }, jolt() { if (!calm) for (const f of furniture) { f.hop = 1; f.speed += spread(3); } },
    poke(item) { item.speed += (Math.random() < .5 ? -1 : 1) * 4.6; item.hop = calm ? 0 : .8; }, focus(at, zoom = 1) { cam.to = at ?? [0, 3.36, 0]; cam.toZoom = zoom; },
    snow(seconds) { snowing = calm ? 0 : seconds; }, dim(on) { dim = on; }, get dimmed() { return dim; }, get clock() { return clock; }, draw,
    destroy() { stop(); renderer.lose(); },
  };
}
