import { readQuality } from "../../web/quality.mjs";
import { receivingPose, receptionPlan, CATCH_TIME, RECEIVER_CUTS as cuts, RECEIVER_HANDS as hands } from "./dispatch-receive-plan.mjs";
// 저사양 모드 draws the map at fewer pixels (web/quality.mjs).
const sharpest = readQuality().mode === "low" ? 1.25 : 2;

const atlas = new Image();
atlas.src = new URL("./art/gift-receivers.webp", import.meta.url).href;
atlas.decode().catch(() => {});
const awardColor = { first: "#ffd19a", ten: "#ffda78", half: "#a0f2de", complete: "#fff0b5" };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const mix = (from, to, t) => from + (to - from) * t;

function star(ctx, x, y, radius) {
  ctx.beginPath();
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI / 4;
    const arm = radius * (index % 2 ? .22 : 1);
    const point = [x + Math.cos(angle) * arm, y + Math.sin(angle) * arm];
    if (index === 0) ctx.moveTo(...point);
    else ctx.lineTo(...point);
  }
  ctx.closePath();
  ctx.fill();
}

function gift(ctx, x, y, size, color, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.shadowColor = color;
  ctx.shadowBlur = size * .65;
  ctx.fillStyle = color;
  ctx.fillRect(-size * .49, -size * .34, size * .98, size * .79);
  ctx.fillRect(-size * .54, -size * .44, size * 1.08, size * .22);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffdfa0";
  ctx.fillRect(-size * .071, -size * .43, size * .142, size * .86);
  ctx.fillRect(-size * .48, size * .06, size * .96, size * .10);
  ctx.strokeStyle = "#ffe6a7";
  ctx.lineWidth = Math.max(1, size * .075);
  ctx.beginPath();
  ctx.moveTo(0, -size * .45);
  ctx.bezierCurveTo(-size * .58, -size * .53, -size * .32, -size * .89, 0, -size * .45);
  ctx.bezierCurveTo(size * .31, -size * .89, size * .57, -size * .53, 0, -size * .45);
  ctx.stroke();
  ctx.restore();
}

function glow(ctx, x, y, width, height, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, height / width);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, width);
  light.addColorStop(0, color);
  light.addColorStop(1, "transparent");
  ctx.fillStyle = light;
  ctx.fillRect(-width, -width, width * 2, width * 2);
  ctx.restore();
}

function heart(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 16, size / 16);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.bezierCurveTo(-9, -1, -6, -9, 0, -4);
  ctx.bezierCurveTo(6, -9, 9, -1, 0, 5);
  ctx.fill();
  ctx.restore();
}

// Light beam that marks where a gift comes down, before the child appears.
function beam(ctx, x, floor, size, strength) {
  if (strength <= 0) return;
  const light = ctx.createLinearGradient(0, floor - size * 1.9, 0, floor);
  light.addColorStop(0, "#fff3c400");
  light.addColorStop(1, "#fff3c488");
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(x - size * .12, floor - size * 1.9);
  ctx.lineTo(x + size * .12, floor - size * 1.9);
  ctx.lineTo(x + size * .42, floor);
  ctx.lineTo(x - size * .42, floor);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// The box opens in the child's hands: the lid flips off, light spills out and hearts float up.
function openGift(ctx, x, y, size, color, age) {
  const open = clamp(age / 620, 0, 1);
  if (open <= 0 || open >= 1) return;
  ctx.save();
  glow(ctx, x, y - size * .05, size * (.25 + open * .5), size * (.25 + open * .5), "#fff1c4aa");
  ctx.globalAlpha = 1 - open;
  ctx.translate(x + open * size * .32, y - size * .08 - Math.sin(open * Math.PI) * size * .42);
  ctx.rotate(open * 2.4);
  ctx.fillStyle = color;
  ctx.fillRect(-size * .08, -size * .025, size * .16, size * .05);
  ctx.restore();
  ctx.save();
  for (let index = 0; index < 3; index++) {
    const rise = clamp(open * 1.3 - index * .15, 0, 1);
    if (rise <= 0) continue;
    ctx.globalAlpha = (1 - rise) * .95;
    heart(ctx, x + (index - 1) * size * .16 + Math.sin(rise * 6 + index) * size * .04,
      y - size * .15 - rise * size * .75, size * (.11 + index % 2 * .03), index === 1 ? "#ff8fa3" : "#ffd27a");
  }
  ctx.restore();
}

function drawChild(ctx, { slot, age, x, floor, size, color, carriesGifts }) {
  const pose = receivingPose(age);
  const scale = size / 512;
  const from = cuts[pose][slot];
  const to = cuts[pose][slot + 1];
  const middle = (from + to) / 2;
  const jump = age >= 700 && age < 1430 ? Math.sin((age - 700) / 730 * Math.PI) * size * .11 : 0;
  const sway = Math.sin(age / 195 + slot) * Math.min(2, Math.max(0, age) / 100);
  const baseline = floor - (pose === 4 ? 0 : jump);
  const top = baseline - 490 * scale;
  ctx.save();
  beam(ctx, x, floor, size, clamp(1 - Math.abs(age - 60) / 420, 0, 1));
  glow(ctx, x, floor, size * .42, size * .13, "#ffe6a170");
  const pop = clamp((age + 120) / 260, 0, 1);
  ctx.translate(x, floor);
  ctx.scale(.7 + .3 * pop + Math.sin(pop * Math.PI) * .06, .7 + .3 * pop + Math.sin(pop * Math.PI) * .06);
  ctx.translate(-x, -floor);
  ctx.globalAlpha *= pop;
  if (atlas.complete && atlas.naturalWidth) {
    ctx.drawImage(atlas, (pose % 3) * 512 + from, Math.floor(pose / 3) * 512, to - from, 512,
      x - (middle - from) * scale + sway, top, (to - from) * scale, size);
  }
  const fall = clamp((age - 100) / 340, 0, 1);
  const [handX, handY] = pose < 2 ? hands[2][slot] : hands[pose][slot];
  const px = x + (handX - middle) * scale + sway;
  const py = top + handY * scale - size * .01;
  if (age >= (carriesGifts ? CATCH_TIME : 100)) {
    const depth = mix(-size * .67, 0, fall ** 1.9);
    gift(ctx, px + (1 - fall) * size * .11, py + depth, size * mix(.105, .145, fall), color, Math.PI * .95 * (1 - fall));
    openGift(ctx, px, py, size, color, age - 1000);
  }
  ctx.restore();
}

function drawBurst(ctx, x, y, elapsed, color, count, radius) {
  const t = clamp(elapsed / 940, 0, 1);
  if (elapsed < 0 || t === 1) return;
  ctx.save();
  ctx.globalAlpha = (1 - t) * .88;
  ctx.fillStyle = color;
  for (let index = 0; index < count; index++) {
    const angle = index * 2.39996;
    const distance = radius * (.18 + t * .85) * (.65 + (index % 5) * .15);
    star(ctx, x + Math.cos(angle) * distance, y + Math.sin(angle) * distance * .65, 2.4 + index % 4);
  }
  ctx.restore();
}

function paintReception(ctx, width, height, plan, anchors, elapsed) {
  const spriteSize = clamp(Math.min(width, height) * .12, 30, 66);
  const finaleColor = awardColor[plan.milestone] || "#f4cf9b";
  const performers = plan.children.map((child, index) => ({ ...child, point: anchors[index], index }));
  performers.sort((a, b) => (a.point?.y ?? 1) - (b.point?.y ?? 1));
  for (const { slot, delay, color, point, index } of performers) {
    if (!point) continue;
    const size = spriteSize * (1 + (index % 4 - 1.5) * .085);
    const age = elapsed - delay;
    const x = clamp(point.x * width, size * .24, width - size * .24);
    const floor = clamp(point.y * height, size * .78, height - 6);
    ctx.save();
    ctx.globalAlpha = clamp(elapsed / 130, 0, 1);
    drawChild(ctx, { slot, age, x, floor, color: plan.parcelColors?.[index] ?? color, size, carriesGifts: Boolean(plan.parcelColors?.[index]) });
    drawBurst(ctx, x, floor - size * .49, age - 385, "#ffe2a3", Math.max(2, Math.ceil(plan.sparks / plan.children.length)), size * .68);
    if (plan.stars && index % Math.max(1, Math.floor(performers.length / 6)) === 0) {
      drawBurst(ctx, x, floor - size * .52, age - 690, finaleColor, Math.ceil(plan.stars / 2), size * 1.58);
      if (age > 690) {
        const aura = plan.milestone === "half" ? "#93eed764" : plan.milestone === "complete" ? "#ffe2a871" : "#ffda8528";
        glow(ctx, x, floor - size * .13, size *.64, size * .24, aura);
      }
    }
    ctx.restore();
  }
}

export function createReception(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let active;
  const render = elapsed => {
    if (!active) return;
    const { width, height } = canvas.getBoundingClientRect();
    const density = Math.min(devicePixelRatio || 1, sharpest);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (width > 0 && height > 0) paintReception(ctx, width, height, active.plan, active.anchors, elapsed);
  };

  function stop() {
    active = undefined;
    canvas.hidden = true;
  }

  return {
    render,
    play({ amount, milestone, anchors, parcelColors }) {
      stop();
      if (!anchors?.length) return;
      canvas.hidden = false;
      active = { plan: { ...receptionPlan(amount, milestone), parcelColors }, anchors };
    },
    position(anchors) {
      if (active) active = { ...active, anchors };
    },
    stop,
  };
}
