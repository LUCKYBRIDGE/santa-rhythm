import { deliveryStyle } from './dispatch-rules.mjs';

export const COLORS = {
  ocean: '#0d2036',
  landTop: '#385763',
  landBottom: '#1a354a',
  landLine: '#abcac57a',
  grid: '#e1c99825',
  gold: '#ffd385',
  ivory: '#fff5d9',
  teal: '#94e1c3',
};

export const TIMING = { launch: 260, approach: 720, drop: 1560, receive: 3090, arrival: 4170, finish: 5650 };

export function dispatchPhase(elapsed) {
  if (elapsed >= TIMING.arrival) return 'arrival';
  if (elapsed >= TIMING.receive) return 'receive';
  if (elapsed >= TIMING.drop) return 'drop';
  if (elapsed >= TIMING.approach) return 'approach';
  return elapsed >= TIMING.launch ? 'flight' : 'launch';
}

export const cap = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (from, to, progress) => from + (to - from) * progress;
const fullCircle = Math.PI * 2;
const giftPalettes = [
  ['#f46c78', '#bc3151', '#701936', '#ffe197'],
  ['#84dfbc', '#3b9a84', '#205553', '#fff3bd'],
  ['#ffdf8e', '#d59045', '#a25635', '#fff5d5'],
  ['#a6c9ff', '#577eb6', '#343979', '#e4f1ff'],
];
const FALL_LAYERS = [
  { size: .63, alpha: .66, height: .24 },
  { size: .83, alpha: .88, height: .37 },
  { size: 1, alpha: 1, height: .49 },
];

const showers = {
  small: { ribbon: '#ffb371', edge: '#ffe8b7', trail: .23 },
  medium: { ribbon: '#ec8ca1', edge: '#ffdd9b', trail: .34 },
  large: { ribbon: '#92e8c2', edge: '#fff0b3', trail: .51 },
};

const fireworks = {
  ten: { bursts: 1, palette: ['#ffd98a', '#fff3c4', '#f6a56c'] },
  half: { bursts: 4, palette: ['#f2f6ff', '#a6ead4', '#c7d2e6', '#fff3c4'] },
  complete: { bursts: 6, palette: ['#ffe08a', '#ff9a9a', '#a6ead4', '#fff3c4', '#9ec5ff'], confetti: 42 },
};

const celebrations = {
  first: { color: COLORS.gold, rings: 1, sparks: 3, radius: 31, village: 1 },
  ten: { color: '#ffe69b', rings: 2, sparks: 7, radius: 43, village: 3 },
  half: { color: '#a4f0ce', rings: 1, sparks: 10, radius: 55, village: 3, aurora: true },
  complete: { color: '#fff0ba', contrast: '#e78a8e', rings: 3, sparks: 16, radius: 70, village: 5, aurora: true },
};

export function drawGlow(context, x, y, size, color, strength) {
  const glow = context.createRadialGradient(x, y, 1, x, y, size);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'transparent');
  context.save();
  context.globalAlpha *= strength;
  context.fillStyle = glow;
  context.fillRect(x - size, y - size, size * 2, size * 2);
  context.restore();
}

export function circle(context, { x, y }, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, fullCircle);
}

export function drawSpark(context, x, y, size) {
  context.beginPath();
  for (let index = 0; index < 8; index += 1) {
    const angle = index * Math.PI / 4;
    const length = index % 2 ? size * 0.29 : size;
    const nextX = x + Math.cos(angle) * length;
    const nextY = y + Math.sin(angle) * length;
    if (index === 0) context.moveTo(nextX, nextY);
    else context.lineTo(nextX, nextY);
  }
  context.closePath();
  context.fill();
}

export function drawHouse(context, x, y, size, lit, complete = false) {
  context.save();
  context.translate(x, y);
  context.scale(size, size);
  context.fillStyle = lit ? '#763b48' : '#414960';
  context.fillRect(-.34, -.05, .68, .53);
  context.beginPath();
  context.moveTo(-.51, .01);
  context.lineTo(0, -.47);
  context.lineTo(.51, .01);
  context.closePath();
  context.fillStyle = lit ? '#bc6661' : '#78889c';
  context.fill();
  context.strokeStyle = complete ? '#e5f5dd' : '#fff0cc';
  context.lineWidth = .10;
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(-.48, -.03);
  context.lineTo(0, -.46);
  context.lineTo(.48, -.03);
  context.stroke();
  context.fillStyle = lit ? '#ffe8a9' : '#99b0c5';
  context.fillRect(-.21, .10, .16, .18);
  context.fillRect(.06, .10, .16, .18);
  context.restore();
}

// Visible gifts grow with the amount sent: single gifts stay countable, huge deliveries become a barrage.
const SHOWER_SCALE = [[0, 1], [1, 8], [2, 14], [3, 22], [4, 40], [5, 90], [5.7, 180], [6.5, 220]];

export function showerSize(amount) {
  if (!(amount > 0)) return 0;
  if (amount <= 6) return Math.floor(amount);
  const level = Math.log10(amount);
  const upper = SHOWER_SCALE.findIndex(([at]) => at >= level);
  if (upper < 0) return SHOWER_SCALE.at(-1)[1];
  const [fromLevel, fromCount] = SHOWER_SCALE[upper - 1];
  const [toLevel, toCount] = SHOWER_SCALE[upper];
  return Math.round(mix(fromCount, toCount, (level - fromLevel) / (toLevel - fromLevel)));
}

// 0 for a single gift, 1 for half a million or more. Drives the barrage, the shake and the flashes.
export function showerIntensity(amount) {
  return cap(Math.log10(Math.max(1, amount)) / 5.7, 0, 1);
}

export function deliveryShower(amount) {
  const style = deliveryStyle(amount);
  const count = showerSize(amount);
  const intensity = showerIntensity(amount);
  const tier = { ...showers[style.id], id: style.id, streams: style.streams, cadence: style.cadence, count, intensity };
  const drops = Array.from({ length: count }, (_, index) => {
    const depth = index % 5 === 3 ? 2 : index % 2;
    const seed = scatter(index + 7);
    return {
      depth, seed,
      delay: count <= 2 ? index * 210 : (index % 3) * 217 + seed * 180,
      angle: index * 2.39996323,
      duration: 720 + depth * 70 + scatter(index + 91) * 150,
      variant: index % giftPalettes.length,
      stream: scatter(index + 63),
      wrapColor: giftPalettes[index % giftPalettes.length][1],
    };
  });
  return { tier, drops };
}

function scatter(seed) {
  const value = Math.sin(seed * 43.7971) * 9187.313;
  return value - Math.floor(value);
}

function trajectory(start, end, viewport) {
  const { width, height } = viewport;
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  const lift = cap(distance * .38, 30, 120);
  const turn = cap(width * .13, 28, 102) * (end.x >= start.x ? 1 : -1);
  const takeoff = { x: cap(start.x - turn, 24, width - 24), y: cap(start.y - lift, 30, height - 26) };
  const bank = { x: cap(end.x + turn, 30, width - 30), y: cap(end.y - lift * .62, 24, height - 26) };
  // Pull away from the destination first, swing wide, then turn toward the release path.
  return progress => {
    const inverse = 1 - progress;
    const course = Math.sin(progress * Math.PI * 2) * Math.sin(progress * Math.PI);
    return {
      x: inverse ** 3 * start.x + 3 * inverse ** 2 * progress * takeoff.x
        + 3 * inverse * progress ** 2 * bank.x + progress ** 3 * end.x,
      y: inverse ** 3 * start.y + 3 * inverse ** 2 * progress * takeoff.y
        + 3 * inverse * progress ** 2 * bank.y + progress ** 3 * end.y + course * cap(height * .057, 12, 34),
    };
  };
}

function sleighPose(path, time, look, { lift = 0, recoil = 0, align = 0 } = {}) {
  const position = path(time);
  const before = path(Math.max(0, time - look));
  const beforeTurn = path(Math.max(0, time - look * 2));
  const dx = position.x - before.x;
  const dy = position.y - before.y;
  const turn = dx - (before.x - beforeTurn.x);
  const axis = cap(dx / 25, -1, 1) * (1 - align) + align * .35;
  return {
    position, yaw: axis,
    roll: cap(axis * .66 + turn * .028 - lift * .18 + recoil * .11, -.92, .92),
    pitch: cap(dy / 28 - lift * .42 + recoil * .33, -.72, .72),
    recoil, lift,
  };
}

function drawRibbon(context, curve, from, to, { id, ribbon, edge }) {
  const wide = id === 'large';
  const head = curve(to);
  const tail = curve(from);
  const ink = context.createLinearGradient(tail.x, tail.y, head.x, head.y);
  ink.addColorStop(0, 'transparent');
  ink.addColorStop(.56, ribbon);
  ink.addColorStop(1, edge);
  context.save();
  context.beginPath();
  context.moveTo(tail.x, tail.y);
  for (let index = 1; index <= 28; index += 1) {
    const point = curve(mix(from, to, index / 28));
    context.lineTo(point.x, point.y);
  }
  context.lineCap = 'round';
  context.strokeStyle = ink;
  context.globalAlpha = .24;
  context.lineWidth = wide ? 22 : 13;
  context.stroke();
  context.globalAlpha = .93;
  context.lineWidth = wide ? 4.6 : 3.1;
  context.stroke();
  context.globalAlpha = 1;
  context.fillStyle = edge;
  for (let index = 1; index <= (wide ? 12 : 5); index += 1) {
    const clock = Math.max(0, to - index * .027);
    const point = curve(clock);
    drawSpark(context, point.x, point.y + Math.sin(index * 2.17) * (index + 1), 2.6 - index * .13);
  }
  context.restore();
}

function sackMouth(pose, viewport, scale) {
  const size = cap(Math.min(viewport.width, viewport.height * 1.9) * .23, 58, 168) * scale;
  const angle = pose.roll;
  const offset = size * .085;
  return {
    x: pose.position.x - pose.recoil * 4 - Math.sin(angle) * offset,
    y: pose.position.y - 3 - pose.lift * 10 - pose.recoil * 8 + Math.cos(angle) * offset,
    angle, radius: size * .117,
  };
}

function drawSackOpening(ctx, mouth, opening, time, intensity) {
  if (opening <= 0) return;
  const r = mouth.radius;
  ctx.save();
  ctx.translate(mouth.x, mouth.y);
  ctx.rotate(mouth.angle);
  ctx.scale(1, .22 + .45 * opening);
  drawGlow(ctx, 0, 0, r * (2.1 + intensity), '#ffbe5a', opening * .80);
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r, 0, 0, fullCircle);
  ctx.fillStyle = '#6f2733';
  ctx.fill();
  ctx.strokeStyle = '#ffcb83';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff1ba';
  for (let i = 0; i < 5; i++) {
    const theta = i * fullCircle / 5 + time * .004;
    drawSpark(ctx, Math.cos(theta) * r * 1.18, Math.sin(theta) * r, 1 + opening * 1.3);
  }
  ctx.restore();
}

function drawSleigh(context, sprite, pose, viewport, opacity, scale) {
  const { position, yaw, roll, pitch, recoil, lift } = pose;
  const size = cap(Math.min(viewport.width, viewport.height * 1.9) * .23, 58, 168) * scale;
  context.save();
  context.translate(position.x - recoil * 4, position.y - 3 - lift * 10 - recoil * 8);
  context.rotate(roll);
  context.globalAlpha = opacity;
  if (sprite.complete && sprite.naturalWidth) {
    drawGlow(context, 0, 0, size * .49, '#da9244', .45);
    // Foreshorten the runners on the turn and pitch the body independently of the route.
    context.transform(1 - Math.abs(yaw) * .29, pitch * .12, -yaw * .24, 1 - Math.abs(pitch) * .27, 0, 0);
    context.shadowColor = '#ffc367b0';
    context.shadowBlur = 12;
    context.drawImage(sprite, -size / 2, -size * (sprite.anchorY ?? .69), size, size);
  } else {
    context.fillStyle = COLORS.gold;
    drawSpark(context, 0, -5, 9);
  }
  context.restore();
}

let giftSprites;

function polygon(context, fillStyle, points) {
  context.fillStyle = fillStyle;
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.closePath();
  context.fill();
}

function makeGiftSprite([lid, face, side, ribbon]) {
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 128;
  const ctx = stamp.getContext('2d', { willReadFrequently: true });
  ctx.translate(64, 64);
  ctx.scale(78, 78);
  ctx.shadowColor = lid;
  ctx.shadowBlur = 13;
  polygon(ctx, face, [[-.48, -.25], [.22, -.25], [.22, .42], [-.48, .34]]);
  ctx.shadowBlur = 0;
  polygon(ctx, side, [[.22, -.25], [.52, -.38], [.52, .25], [.22, .42]]);
  polygon(ctx, lid, [[-.55, -.30], [-.20, -.48], [.57, -.43], [.24, -.24]]);
  polygon(ctx, lid, [[-.55, -.30], [.24, -.24], [.24, -.12], [-.55, -.18]]);
  polygon(ctx, face, [[.24, -.24], [.57, -.43], [.57, -.32], [.24, -.12]]);
  polygon(ctx, ribbon, [[-.21, -.29], [.10, -.47], [.23, -.46], [-.07, -.28], [-.07, .39], [-.21, .37]]);
  polygon(ctx, ribbon, [[-.48, .035], [.22, .107], [.52, -.063], [.52, .040], [.22, .21], [-.48, .137]]);
  ctx.strokeStyle = ribbon;
  ctx.lineWidth = .074;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-.02, -.39);
  ctx.bezierCurveTo(-.07, -.62, -.43, -.72, -.36, -.52);
  ctx.bezierCurveTo(-.32, -.46, -.18, -.41, -.02, -.39);
  ctx.bezierCurveTo(.09, -.65, .39, -.64, .32, -.49);
  ctx.bezierCurveTo(.29, -.43, .16, -.40, -.02, -.39);
  ctx.lineTo(.28, -.29);
  ctx.moveTo(-.02, -.39);
  ctx.lineTo(-.35, -.34);
  ctx.stroke();
  return stamp;
}

function drawGift(context, x, y, size, spin, variant) {
  giftSprites ??= giftPalettes.map(makeGiftSprite);
  context.save();
  context.translate(x, y);
  context.rotate(spin);
  context.drawImage(giftSprites[variant], -size * .8, -size * .8, size * 1.6, size * 1.6);
  context.restore();
}

// Bake a turn of each wrapped box once. The visible faces and ribbon follow
// the same three-dimensional rotation, including when the underside turns up.
const tumbleFrames = new Map();
const TURN_FRAMES = 24;
function tumblingParcel(variant, frame) {
  const key = variant * TURN_FRAMES + frame;
  if (tumbleFrames.has(key)) return tumbleFrames.get(key);
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 80;
  const ctx = stamp.getContext('2d', { willReadFrequently: true });
  ctx.translate(40, 40);
  ctx.scale(39, 39);
  const [lid, front, side, ribbon] = giftPalettes[variant];
  const turn = frame * fullCircle / TURN_FRAMES;
  const yaw = turn + .51;
  const pitch = -.39 + Math.sin(turn) * .95;
  function project([x, y, z]) {
    const horizontal = x * Math.cos(yaw) + z * Math.sin(yaw);
    const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
    return [horizontal, y * Math.cos(pitch) - depth * Math.sin(pitch), y * Math.sin(pitch) + depth * Math.cos(pitch)];
  }
  const faces = [
    { at: (u,v) => [u,v,.43], color: front }, { at: (u,v) => [-u,v,-.43], color: side },
    { at: (u,v) => [.48,v,-u*.9], color: side }, { at: (u,v) => [-.48,v,u*.9], color: front },
    { at: (u,v) => [u,-.40,v*1.075], color: lid }, { at: (u,v) => [u,.40,-v*1.075], color: side },
  ];
  for (const face of faces) face.depth = project(face.at(0,0))[2];
  for (const { at, color } of faces.filter(face => face.depth > 0).sort((a,b) => a.depth - b.depth)) {
    const quad = (x0,y0,x1,y1,fill) => polygon(ctx, fill, [[x0,y0],[x1,y0],[x1,y1],[x0,y1]]
      .map(([u,v]) => project(at(u,v)).slice(0,2)));
    quad(-.48,-.40,.48,.40,color);
    quad(-.068,-.40,.068,.40,ribbon);
    quad(-.48,-.055,.48,.055,ribbon);
  }
  if (project([0,-.40,0])[2] > 0) {
    ctx.strokeStyle = ribbon;
    ctx.lineWidth = .045;
    for (const sign of [-1,1]) {
      const bow = [[0,-.42,0],[sign*.23,-.68,.03],[sign*.40,-.55,.02],[0,-.42,0]].map(project);
      ctx.beginPath(); ctx.moveTo(bow[0][0],bow[0][1]);
      ctx.bezierCurveTo(bow[1][0],bow[1][1],bow[2][0],bow[2][1],bow[3][0],bow[3][1]); ctx.stroke();
    }
  }
  tumbleFrames.set(key, stamp);
  return stamp;
}

function drawDropImpact(context, x, y, elapsed, color, intensity = 0) {
  const life = 350 + intensity * 250;
  const progress = cap(elapsed / life, 0, 1);
  if (progress >= 1) return;
  const radius = 2 + progress * (16 + intensity * 22);
  context.save();
  if (progress < .3) drawGlow(context, x, y, 10 + intensity * 26, '#fff1c2', (1 - progress / .3) * (.5 + intensity * .5));
  context.globalAlpha = (1 - progress) * (.85 - intensity * .3);
  context.strokeStyle = color;
  context.lineWidth = 1 + intensity * .8;
  context.beginPath();
  context.ellipse(x, y, radius, radius * .55, 0, 0, fullCircle);
  context.stroke();
  context.fillStyle = COLORS.ivory;
  const bits = 2 + Math.round(intensity * 4);
  for (let index = 0; index < bits; index += 1) {
    const angle = -Math.PI * (.15 + .7 * index / Math.max(1, bits - 1));
    drawSpark(context, x + Math.cos(angle) * radius * .9, y + Math.sin(angle) * radius * .9 - progress * 6, 2.6 * (1 - progress));
  }
  context.restore();
}

function drawLandingLight(context, x, y, elapsed, seed) {
  // Each landed gift leaves a warm window light until the scene ends.
  const rise = cap(elapsed / 260, 0, 1);
  const flicker = .82 + .18 * Math.sin(elapsed * .011 + seed * 9);
  context.save();
  context.globalAlpha *= rise * flicker;
  drawGlow(context, x, y, 9, '#ffd98f', .85);
  context.fillStyle = '#fff4cf';
  circle(context, { x, y }, 1.6);
  context.fill();
  context.restore();
}

function drawGiftTail(context, x, y, tailX, tailY, color, alpha, width) {
  const ink = context.createLinearGradient(tailX, tailY, x, y);
  ink.addColorStop(0, 'transparent');
  ink.addColorStop(.52, color);
  ink.addColorStop(1, '#fff0c5');
  context.save();
  context.globalAlpha *= alpha;
  context.strokeStyle = ink;
  context.lineWidth = width;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(tailX, tailY);
  context.lineTo(x, y);
  context.stroke();
  context.restore();
}

const SWEEP = TIMING.receive - TIMING.drop;
const RELEASE_BEAT = 165;

// The sleigh crosses the destination from west to east during the drop phase.
function sweepPath(span, viewport) {
  const pad = Math.max(span.width * .12, 26);
  const y = cap(span.top - Math.max(viewport.height * .1, 34), 30, viewport.height * .42);
  const left = span.left - pad;
  const width = span.width + pad * 2;
  return {
    left, width, pad,
    at: time => {
      const t = time / SWEEP;
      return {
        x: left + width * t,
        y: y + Math.sin(Math.min(t, 1) * Math.PI * 2) * 9 - Math.max(0, t - .86) ** 1.35 * viewport.height,
      };
    },
    releaseFor: x => cap((x - left) / width, 0, 1) * SWEEP,
  };
}

function drawGroundShadow(context, x, y, size, strength) {
  context.save();
  context.globalAlpha *= strength * .55;
  context.fillStyle = '#05060f';
  context.beginPath();
  context.ellipse(x, y + size * .25, size * .75, size * .26, 0, 0, fullCircle);
  context.fill();
  context.restore();
}

function spillPoint(drop, endX, endY, t) {
  const rim = drop.mouth.radius;
  const arc = t * (1 - t);
  const startX = drop.mouth.x + (drop.seed - .5) * rim;
  return {
    x: mix(startX, endX, t * t) + arc * (drop.mouth.drift + drop.fan + (drop.stream - .5) * rim * 9),
    y: mix(drop.mouth.y, endY, t * t) + arc * rim * (drop.stream * 2.4 - 1.8),
  };
}

// Each ribbon follows boxes travelling to the same side of the destination.
function drawEnchantedStream(ctx, flight, time, projectLanding, path, viewport) {
  const streams = flight.tier.streams;
  if (!streams || time < 0) return;
  const rows = Array.from({ length: streams }, () =>
    Array.from({ length: 8 }, () => ({ x: 0, y: 0, count: 0 })));
  for (const drop of flight.drops) {
    const t = (time - drop.release) / drop.duration;
    if (t < 0 || t >= 1 || drop.receiver?.hand) continue;
    const landing = projectLanding(drop.landing);
    const point = spillPoint(drop, landing.x, landing.y, t);
    const bin = rows[drop.lane][Math.floor(t * 8)];
    bin.x += point.x;
    bin.y += point.y;
    bin.count++;
  }
  const pose = sweepPose(path, flight, time);
  const mouth = sackMouth(pose, viewport, 1 - pose.lift * .22);
  const colors = streams === 3 ? ['#9ef6d4', '#ffdf96', '#c8b9ff'] : ['#ffe7a1', '#ffbd75'];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [lane, bins] of rows.entries()) {
    const points = bins.filter(bin => bin.count).map(bin => ({ x: bin.x / bin.count, y: bin.y / bin.count }));
    if (points.length < 2) continue;
    // Once the last parcel leaves, the ribbon detaches and follows its tail.
    const start = time <= flight.lastRelease ? mouth : points.shift();
    const trail = new Path2D();
    trail.moveTo(start.x, start.y);
    for (let i = 0; i < points.length; i++) {
      const point = points[i], next = points[i + 1] ?? point;
      trail.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
    }
    ctx.strokeStyle = colors[lane];
    const strength = points.length / bins.length;
    if (streams > 1) {
      ctx.globalAlpha = strength * .18;
      ctx.lineWidth = mouth.radius * (1.2 + .4 * streams);
      ctx.stroke(trail);
    }
    ctx.globalAlpha = strength * .83;
    ctx.lineWidth = 1.2 + .7 * streams;
    ctx.stroke(trail);
    if (streams === 3) {
      ctx.fillStyle = colors[lane];
      for (const [i, point] of points.entries()) {
        const phase = time * .005 + lane * 2 + i;
        drawSpark(ctx, point.x + Math.sin(phase) * mouth.radius, point.y + Math.cos(phase) * 4, 1.5 + Math.sin(phase) ** 2 * 2);
      }
    }
  }
  ctx.restore();
}

function drawTossedGift(context, drop, age, landing, release, viewport, flight) {
  const { angle, duration, depth, seed, variant } = drop;
  const layer = FALL_LAYERS[depth];
  const leadGift = flight.drops.length < 12 || (depth === 2 && seed > .8);
  const size = cap(Math.min(viewport.width, viewport.height) * .045, 12, 24)
    * layer.size * (.85 + seed * .25) * (leadGift ? 1.32 : 1);
  if (drop.receiver?.hand && age >= duration) return;
  if (age >= duration) {
    const after = age - duration;
    drawDropImpact(context, landing.x, landing.y, after, flight.tier.edge, flight.tier.intensity);
    // Only some landings keep a window light, so a barrage does not leave a regular grid of dots.
    if (seed < .36 || flight.drops.length < 30) drawLandingLight(context, landing.x, landing.y, after, seed);
    if (after < 520) {
      // Land with a small squash and hop, then settle into the light.
      const hop = after < 260 ? Math.sin(after / 260 * Math.PI) * size * .55 : 0;
      const squash = after < 90 ? 1 - .3 * Math.sin(after / 90 * Math.PI) : 1;
      context.save();
      context.globalAlpha *= cap((520 - after) / 200, 0, 1);
      drawGroundShadow(context, landing.x, landing.y, size, 1);
      context.translate(landing.x, landing.y - size * .35 - hop);
      context.scale(1 + (1 - squash) * .6, squash);
      drawGift(context, 0, 0, size, Math.sin(angle) * .12, variant);
      context.restore();
    }
    return;
  }
  const progress = age / duration;
  const rim = release.radius;
  const { x, y } = spillPoint(drop, landing.x, landing.y - (drop.receiver?.hand ? 0 : size * .35), progress);
  const tail = spillPoint(drop, landing.x, landing.y - (drop.receiver?.hand ? 0 : size * .35), Math.max(0, progress - .095));
  const emerge = cap(age / 120, 0, 1);
  const boxSize = mix(Math.min(rim * .68, size), size, emerge)
    * (drop.receiver?.hand ? 1 - .58 * progress ** 4 : 1);
  const spin = (seed - .5) * .7 + (drop.stream - .5) * (5 + depth * 2) * progress;
  drawGroundShadow(context, landing.x, landing.y, size, progress ** 3);
  context.save();
  context.globalAlpha *= layer.alpha;
  drawGiftTail(context, x, y, tail.x, tail.y, giftPalettes[variant][3],
    .32 + progress * .50, 1 + layer.size * 1.5);
  if (flight.tier.intensity > .65 && seed > .67) {
    context.fillStyle = '#fff1b3';
    drawSpark(context, tail.x + Math.sin(progress * 8 + angle) * 4, tail.y, 1 + 2 * Math.sin(progress * Math.PI));
  }
  const turns = seed + progress * (.55 + drop.stream * 1.3);
  const stamp = tumblingParcel(variant, Math.floor(turns * TURN_FRAMES) % TURN_FRAMES);
  context.translate(x, y);
  context.rotate(spin);
  context.drawImage(stamp, -boxSize, -boxSize, boxSize * 2, boxSize * 2);
  context.restore();
}

function drawDrops(context, flight, elapsed, viewport, projectLanding, path) {
  if (elapsed < TIMING.drop) return;
  context.save();
  context.globalAlpha *= cap((TIMING.finish - elapsed) / 700, 0, 1);
  drawEnchantedStream(context, flight, elapsed - TIMING.drop, projectLanding, path, viewport);
  for (let depth = 0; depth < FALL_LAYERS.length; depth++) {
    for (const drop of flight.drops) {
      const age = elapsed - TIMING.drop - drop.release;
      if (drop.depth !== depth || age < 0) continue;
      const landing = drop.receiver?.hand ?? projectLanding(drop.landing);
      drawTossedGift(context, drop, age, landing, drop.mouth, viewport, flight);
    }
  }
  context.restore();
}

export function planGiftSweep(flight, span, viewport, projectLanding, schedule = true) {
  const bounds = span ?? { left: viewport.width * .22, width: viewport.width * .56, top: viewport.height * .34 };
  const path = sweepPath(bounds, viewport);
  if (!schedule) return path;
  const key = [bounds.left, bounds.width, bounds.top, viewport.width, viewport.height].join(',');
  if (flight.sweepKey === key) return path;
  flight.sweepKey = key;
  flight.lastRelease = 0;
  const { streams, cadence } = flight.tier;
  const destinations = flight.drops.map(drop => drop.receiver?.hand ?? projectLanding(drop.landing));
  // Split the visible landing footprint rather than the whole world or a fixed country rectangle.
  const ordered = destinations.map((point, index) => ({ x: point.x, index })).sort((a, b) => a.x - b.x);
  const footprint = ordered.length ? ordered.at(-1).x - ordered[0].x : 0;
  const fanWidth = cap(footprint * .78, viewport.width * .17, viewport.width * .53);
  for (const [rank, { index }] of ordered.entries()) {
    const drop = flight.drops[index];
    drop.lane = Math.floor(rank * Math.max(1, streams) / ordered.length);
    drop.fan = streams > 1 ? (drop.lane / (streams - 1) - .5) * fanWidth * 2.8 : 0;
    const sweepTime = path.releaseFor(destinations[index].x);
    const orderTime = (index + drop.seed) / ordered.length * (SWEEP - 90);
    const time = streams > 1 ? sweepTime * .35 + orderTime * .65 : sweepTime * .68 + drop.stream * SWEEP * .32;
    const release = flight.tier.count < 4 ? sweepTime
      : cadence ? Math.round(time / cadence) * cadence + (drop.seed - .5) * cadence * .4 : time;
    const catches = Boolean(drop.receiver?.hand);
    drop.fallDuration ??= drop.duration;
    const deadline = catches ? drop.receiver.catchAt : TIMING.arrival - TIMING.drop - 70;
    drop.release = cap(release, 45, Math.min(SWEEP - 50, deadline - drop.fallDuration));
    flight.lastRelease = Math.max(flight.lastRelease, drop.release);
    drop.duration = catches ? deadline - drop.release : drop.fallDuration;
    drop.landedAt = drop.release + drop.duration;
  }
  for (const drop of flight.drops) {
    const pose = sweepPose(path, flight, drop.release);
    drop.mouth = sackMouth(pose, viewport, 1 - pose.lift * .22);
    drop.mouth.drift = (path.at(drop.release + 16).x - pose.position.x) * Math.min(drop.duration, 950) / 16 * .54;
  }
  return path;
}

function sweepPose(path, flight, time) {
  const beat = time / RELEASE_BEAT;
  const bounce = Math.sin((beat % 1) * Math.PI) ** 2;
  const flow = cap(time / 200, 0, 1) * cap((SWEEP - time) / 200, 0, 1);
  const brake = Math.sin(cap(time / 260, 0, 1) * Math.PI) * .42;
  const lift = cap((time - SWEEP * .84) / 490, 0, 1);
  return sleighPose(path.at, time, 46, { lift, recoil: brake + bounce * flow * (.3 + .65 * flight.tier.intensity), align: .38 });
}

function drawSweepTrail(context, path, time, tier) {
  context.save();
  context.fillStyle = tier.edge;
  for (let index = 1; index <= 16; index += 1) {
    const back = time - index * 45;
    if (back < 0) break;
    const point = path.at(back);
    context.globalAlpha = (1 - index / 17) * .8;
    drawSpark(context, point.x - 6, point.y + 4 + Math.sin(index * 1.9) * 4, 3.2 - index * .14);
  }
  const head = path.at(time);
  const tail = path.at(Math.max(0, time - 520));
  const ink = context.createLinearGradient(tail.x, tail.y, head.x, head.y);
  ink.addColorStop(0, 'transparent');
  ink.addColorStop(1, tier.ribbon);
  context.globalAlpha = .7;
  context.strokeStyle = ink;
  context.lineWidth = tier.id === 'large' ? 3.4 : 2;
  context.lineCap = 'round';
  context.beginPath();
  for (let step = 0; step <= 20; step += 1) {
    const point = path.at(Math.max(0, time - 520) + Math.min(520, time) * step / 20);
    if (step === 0) context.moveTo(point.x, point.y + 4);
    else context.lineTo(point.x, point.y + 4);
  }
  context.save();
  context.globalAlpha *= .35;
  context.lineWidth *= 5;
  context.stroke();
  context.restore();
  context.stroke();
  context.restore();
}

function drawSkyRibbon(context, viewport, target, tint) {
  const { width, height } = viewport;
  const pivot = cap(target.x, width * .28, width * .72);
  const glow = context.createLinearGradient(0, 0, width, height * .36);
  glow.addColorStop(0, 'transparent');
  glow.addColorStop(.25, tint);
  glow.addColorStop(.53, '#ffdd97');
  glow.addColorStop(.79, '#9af0cb');
  glow.addColorStop(1, 'transparent');
  context.strokeStyle = glow;
  context.lineCap = 'round';
  for (let band = 3; band >= 0; band -= 1) {
    const y = height * (.10 + band * .026);
    context.save();
    context.globalAlpha *= .6 / (1 + band * .47);
    context.lineWidth = band === 0 ? 2.4 : band * 12;
    context.beginPath();
    context.moveTo(-15, y + height * .13);
    context.bezierCurveTo(width * .27, y + height * .08, pivot, y - height * .31, width + 15, y + height * .21);
    context.stroke();
    context.restore();
  }
}

function drawGlitter(context, elapsed, viewport, target, count, color) {
  const { width, height } = viewport;
  const span = width * .7;
  const center = cap(target.x, span / 2, width - span / 2);
  context.fillStyle = color;
  for (let index = 0; index < count; index += 1) {
    const pace = .55 + scatter(index + count) * .8;
    const fall = (scatter(index + 54) + elapsed * .00034 * pace) % 1;
    const sway = Math.sin(elapsed * .0021 * pace + index) * 7;
    const x = center + span * (((index * .618 + .05) % 1) - .5) + sway;
    const twinkle = .35 + .65 * Math.abs(Math.sin(elapsed * .0055 * pace + index * 1.7));
    context.save();
    context.globalAlpha *= twinkle;
    drawSpark(context, x, fall * height, 1.8 + scatter(index + 3) * 2.6);
    context.restore();
  }
}

function drawShowerSky(context, flight, elapsed, viewport, target) {
  if (flight.tier.count <= 2) return;
  const shine = cap((elapsed - TIMING.drop + 460) / 580, 0, 1) * cap((TIMING.arrival + 290 - elapsed) / 370, 0, 1);
  if (shine <= 0) return;
  const { width, height } = viewport;
  const large = flight.tier.id === 'large';
  context.save();
  context.globalAlpha *= shine * (large ? .79 : .57);
  context.fillStyle = '#160c32';
  context.save();
  context.globalAlpha *= .38;
  context.fillRect(0, 0, width, height);
  context.restore();
  drawGlow(context, width * .47, height * .08, Math.max(width * .58, 2), '#d8ab69', .40);
  drawGlow(context, width * .84, height * .23, Math.max(width * .49, 2), '#62d3b6', .26);
  drawSkyRibbon(context, viewport, target, large ? '#78cbbe' : '#ef9ca7');
  context.globalAlpha *= large ? .95 : .7;
  drawGlitter(context, elapsed, viewport, target, large ? 40 : 18, '#ffe3a3');
  context.restore();
}

function drawSlipstream(context, viewport, position, elapsed, strength) {
  if (strength <= 0) return;
  const { width, height } = viewport;
  context.save();
  context.lineCap = 'round';
  for (let index = 0; index < 25; index += 1) {
    const angle = index * 2.39996323;
    const depth = (scatter(index + 125) + elapsed * (.00038 + scatter(index) * .00023)) % 1;
    const radius = .18 + depth * depth * 1.05;
    const x = position.x + Math.cos(angle) * radius * width * .68;
    const y = position.y + Math.sin(angle) * radius * height * .66;
    const length = (.018 + depth * .14) * strength;
    context.globalAlpha = Math.sin(depth * Math.PI) * strength * .55;
    context.strokeStyle = index % 4 ? '#cbe8ff' : COLORS.gold;
    context.lineWidth = .65 + depth * 1.4;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(angle) * length * width, y + Math.sin(angle) * length * height);
    context.stroke();
  }
  context.restore();
}

function drawFlightPulse(context, position, progress, radius, color, strength) {
  if (progress < 0 || progress >= 1) return;
  const reach = 5 + radius * (1 - (1 - progress) ** 2);
  context.save();
  context.globalAlpha *= (1 - progress) ** 1.4 * strength;
  context.strokeStyle = color;
  context.lineWidth = 1 + (1 - progress) * 3;
  circle(context, position, reach);
  context.stroke();
  drawGlow(context, position.x, position.y, reach + 12, color, .55);
  context.restore();
}

function drawAuroraArcs(context, target, reach, color) {
  const gradient = context.createLinearGradient(target.x - reach, target.y, target.x + reach, target.y);
  gradient.addColorStop(0, 'transparent');
  gradient.addColorStop(.42, color);
  gradient.addColorStop(.66, '#9dc7e8');
  gradient.addColorStop(1, 'transparent');
  context.strokeStyle = gradient;
  context.lineWidth = 2;
  for (let index = 0; index < 2; index += 1) {
    const y = target.y - 10 - index * 7;
    context.beginPath();
    context.moveTo(target.x - reach, y);
    context.bezierCurveTo(target.x - reach * .46, y - 28, target.x + reach * .68, y + 19, target.x + reach, y - 12);
    context.stroke();
  }
}

function drawVillage(context, target, village, complete) {
  for (let index = 0; index < village; index += 1) {
    const offset = index - (village - 1) / 2;
    const x = target.x + offset * 18;
    const y = target.y - 15 - Math.abs(offset) * 3;
    drawGlow(context, x, y, 18, COLORS.gold, .65);
    drawHouse(context, x, y, offset === 0 ? 14 : 10, true, complete);
  }
}

function drawFireworks(context, position, elapsed, design, spread) {
  const { bursts, palette } = design;
  for (let burst = 0; burst < bursts; burst += 1) {
    const age = elapsed - burst * 240;
    const life = 1300;
    if (age < 0 || age > life) continue;
    const time = age / life;
    const angle = burst * 2.4 + .6;
    const center = {
      x: position.x + (burst ? Math.cos(angle) * (48 + burst * 10) * spread : 0),
      y: position.y - (40 + scatter(burst + 5) * 46) * spread,
    };
    const color = palette[burst % palette.length];
    if (time < .18) drawGlow(context, center.x, center.y, 30 * spread, color, 1 - time / .18);
    const sparks = 20;
    context.save();
    context.globalAlpha *= (1 - time) ** 1.3;
    context.lineCap = 'round';
    for (let index = 0; index < sparks; index += 1) {
      const heading = index * fullCircle / sparks + scatter(index + burst * 31) * .3;
      const speed = (48 + scatter(index * 7 + burst) * 32) * spread;
      const travel = speed * (1 - (1 - time) ** 3);
      const drop = 24 * time * time * spread;
      const x = center.x + Math.cos(heading) * travel;
      const y = center.y + Math.sin(heading) * travel + drop;
      const back = speed * .16 * (1 - time);
      context.strokeStyle = palette[(index + burst) % palette.length];
      context.lineWidth = 2.1;
      context.beginPath();
      context.moveTo(x - Math.cos(heading) * back, y - Math.sin(heading) * back);
      context.lineTo(x, y);
      context.stroke();
      if (index % 4 === 0) {
        context.fillStyle = COLORS.ivory;
        drawSpark(context, x, y, 2.4);
      }
    }
    context.restore();
  }
}

function drawConfetti(context, position, elapsed, design, spread, viewport) {
  const progress = cap(elapsed / 2000, 0, 1);
  context.save();
  context.globalAlpha *= cap((1 - progress) * 3, 0, 1);
  for (let index = 0; index < design.confetti; index += 1) {
    const lane = scatter(index + 11) - .5;
    const x = position.x + lane * 220 * spread + Math.sin(elapsed * .004 + index) * 9;
    const y = position.y - 150 * spread + (90 + scatter(index + 3) * 180) * spread * progress + index % 5 * 6;
    if (y < -10 || y > viewport.height + 10) continue;
    context.save();
    context.translate(x, y);
    context.rotate(elapsed * .006 * (index % 2 ? 1 : -1) + index);
    context.scale(1, Math.abs(Math.cos(elapsed * .008 + index)) * .8 + .2);
    context.fillStyle = design.palette[index % design.palette.length];
    context.fillRect(-3, -1.5, 6, 3);
    context.restore();
  }
  context.restore();
}

function drawCelebration(context, target, elapsed, milestone, spread, viewport, intensity) {
  if (elapsed < 0) return;
  const design = celebrations[milestone] ?? { color: COLORS.gold, rings: 1, sparks: 4, radius: 28, village: 0 };
  const progress = cap(elapsed / (TIMING.finish - TIMING.arrival), 0, 1);
  const fade = cap((1 - progress) * 2.4, 0, 1);
  const reach = (12 + design.radius * (1 - (1 - progress) ** 2.7)) * spread;
  const inset = Math.max(design.village * 9 + 13, (design.radius + 18) * spread);
  const marginX = Math.min(inset, viewport.width * .35);
  const marginY = Math.min(inset, viewport.height * .35);
  const position = {
    x: cap(target.x, marginX, viewport.width - marginX),
    y: cap(target.y, marginY, viewport.height - marginY),
  };
  context.save();
  context.globalAlpha = fade;
  if (Math.hypot(position.x - target.x, position.y - target.y) > 4) {
    drawGlow(context, target.x, target.y, 17, design.color, .9);
    context.beginPath();
    context.moveTo(target.x, target.y);
    context.lineTo(position.x, position.y);
    context.strokeStyle = design.color;
    context.lineWidth = 1;
    context.setLineDash([2, 5]);
    context.stroke();
    context.setLineDash([]);
  }
  drawFlightPulse(context, position, elapsed / 800, reach + (42 + 46 * intensity) * spread, design.color, .93);
  drawGlow(context, position.x, position.y, reach + 10, design.color, .48);
  if (design.aurora) drawAuroraArcs(context, position, reach * 1.23, design.color);
  for (let ring = 0; ring < design.rings; ring += 1) {
    context.strokeStyle = ring % 2 && design.contrast ? design.contrast : design.color;
    context.lineWidth = ring === 0 ? 1.8 : 1;
    circle(context, position, Math.max(4, reach - ring * 8));
    context.stroke();
  }
  for (let index = 0; index < design.sparks; index += 1) {
    const angle = index * fullCircle / design.sparks + .2;
    const radius = reach * (index % 2 ? .88 : 1.09);
    context.fillStyle = index % 3 === 1 && design.contrast ? design.contrast : design.color;
    drawSpark(context, position.x + Math.cos(angle) * radius, position.y + Math.sin(angle) * radius, 2.8 + (index % 3) * 1.2);
  }
  if (progress > .13) drawVillage(context, position, design.village, milestone === 'complete');
  if (milestone === 'complete') {
    context.fillStyle = COLORS.ivory;
    drawSpark(context, position.x, position.y - reach * .78, 11 * spread);
  }
  context.restore();
  const show = fireworks[milestone];
  if (show) {
    drawFireworks(context, position, elapsed, show, spread);
    if (show.confetti) drawConfetti(context, position, elapsed, show, spread, viewport);
  }
}

// Screen shake from gifts landing in the last moment; strongest for the biggest deliveries.
export function impactShake(flight, elapsed) {
  const { intensity } = flight.tier;
  if (intensity < .55 || elapsed < TIMING.drop || elapsed > TIMING.arrival) return 0;
  const recent = flight.drops.filter(drop => {
    const age = elapsed - TIMING.drop - (drop.landedAt ?? Infinity);
    return age >= 0 && age < 110;
  }).length;
  return Math.min(5, recent * (intensity - .5) * 1.6);
}

export function paintDeliveryFlight(context, { base, target, viewport, flight, elapsed, sprite, projectLanding, path }) {
  const entry = path ? path.at(0) : { x: target.x + 30, y: target.y - 36 };
  const curve = trajectory(base, entry, viewport);
  const { tier } = flight;
  drawShowerSky(context, flight, elapsed, viewport, target);
  if (elapsed < TIMING.drop) {
    const progress = cap(elapsed / TIMING.drop, 0, 1);
    const travel = progress * progress * (3 - 2 * progress);
    const lift = Math.sin(cap(progress * 3.2, 0, 1) * Math.PI);
    const align = cap((progress - .76) / .24, 0, 1);
    const flyby = Math.sin(progress * Math.PI) ** 2;
    const pose = sleighPose(curve, travel, .046, { lift, align });
    drawSlipstream(context, viewport, pose.position, elapsed, flyby * (.7 + tier.intensity * .3));
    drawFlightPulse(context, curve(0), elapsed / 670, 34 + tier.intensity * 18, tier.edge, .86);
    drawRibbon(context, curve, Math.max(0, travel - tier.trail * 1.28), travel, tier);
    drawSleigh(context, sprite, pose, viewport, 1, 1 + flyby * .36);
  } else if (path) {
    const time = elapsed - TIMING.drop;
    const opacity = cap(1 - (time - SWEEP * 1.05) / 420, 0, 1);
    if (opacity > 0) {
      context.save();
      context.globalAlpha = opacity;
      drawSweepTrail(context, path, time, tier);
      context.restore();
      drawFlightPulse(context, entry, time / 460, 28 + tier.intensity * 38, tier.edge, .52 + tier.intensity * .40);
      const pose = sweepPose(path, flight, time);
      const scale = 1 - pose.lift * .22;
      drawSleigh(context, sprite, pose, viewport, opacity, scale);
      const opening = cap(time / 150, 0, 1) * cap((SWEEP + 60 - time) / 210, 0, 1);
      drawSackOpening(context, sackMouth(pose, viewport, scale), opening, time, tier.intensity);

    }
  }
  drawDrops(context, flight, elapsed, viewport, projectLanding, path);
  const spread = cap(viewport.width / 680, .62, 1.2);
  drawCelebration(context, target, elapsed - TIMING.arrival, flight.milestone, spread, viewport, tier.intensity);
}
