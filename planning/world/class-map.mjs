import { readQuality } from '../../web/quality.mjs';
// 학급 모드 지도 (planning/world/account.md): 한국과 세계 지도 모양이 비커처럼 아래에서 위로 금빛으로 차오르고,
// 선물을 보낸 학생의 썰매가 지도 위를 날며 선물을 뿌린다. 합계 하나로 두 지도를 채운다.
import { REGION_FIELDS, regions } from "./data/regions.mjs";
import { countries } from "./data/world-countries.mjs";
import { detailedCountries } from "./data/receiver-country-boundaries.mjs";
import { projectedPaths } from "./dispatch-boundaries.mjs";
import { cap, drawGlow, drawSpark } from "./dispatch-map-effects.mjs";
// 저사양 모드 draws the map at fewer pixels (web/quality.mjs).
const sharpest = readQuality().mode === 'low' ? 1.25 : 2;

export const FLIGHT_MS = 3600;
const FILL_MS = 2600;
const ease = t => 1 - (1 - t) ** 3;
const RAD = Math.PI / 180;

// Korean children are children of the world too: the same gifts fill both maps, Korea first.
export const fillRatio = (sent, target) => (target > 0 ? cap(sent / target, 0, 1) : 0);
// How high the gold stands (0 bottom, 1 top) so that this share of the land is gold, not of the height: the thin tips of
// the south fill fast. `rows` is how much land each row of the picture holds, top first. A first gift must already show,
// and an unfinished map must not look finished.
export function fillLevel(ratio, rows) {
  if (ratio <= 0) return 0;
  if (ratio >= 1) return 1;
  let left = ratio * rows.reduce((sum, land) => sum + land, 0);
  let row = rows.length;
  while (row > 0 && left > rows[row - 1]) left -= rows[--row];
  return cap(1 - (row - (row ? left / (rows[row - 1] || 1) : 0)) / rows.length, .02, .985);
}
export function percentText(sent, target) {
  if (sent >= target) return "100%";
  const percent = sent * 100 / target;
  if (percent > 0 && percent < .01) return "0.01%보다 적음";
  return (Math.floor(percent * 100) / 100).toFixed(2).replace(/\.?0+$/, "") + "%";
}

let shapes;
function mapShapes() {
  if (shapes) return shapes;
  // Korea at its own latitude keeps its true proportions; the world is a plain longitude–latitude sheet without Antarctica.
  const korea = projectedPaths([new Map(detailedCountries).get("KOR")], (lon, lat) => ({ x: lon * Math.cos(36 * RAD), y: -lat }), true)[0];
  const world = projectedPaths(countries.filter(([code]) => code !== "ATA").map(([, rings]) => rings), (lon, lat) => ({ x: lon, y: -lat * 1.18 }), true);
  const path = new Path2D();
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const shape of world) {
    path.addPath(shape.path);
    for (const side of ["minX", "minY"]) bounds[side] = Math.min(bounds[side], shape.bounds[side]);
    for (const side of ["maxX", "maxY"]) bounds[side] = Math.max(bounds[side], shape.bounds[side]);
  }
  shapes = { korea, world: { path, bounds } };
  return shapes;
}
const at = name => REGION_FIELDS.indexOf(name);
const cities = regions.map(row => ({ x: row[at("lon")], y: -row[at("lat")] * 1.18 }));

const image = url => { const picture = new Image(); picture.src = url; return picture; };
const sleighs = new Map();
function sleighArt(tier) {
  const name = tier === 2 ? "sleigh" : "sleigh-r" + tier;
  if (!sleighs.has(tier)) sleighs.set(tier, image(new URL(`../../assets/art/${name}.webp`, import.meta.url).href));
  return sleighs.get(tier);
}
let parcels;

function fitCanvas(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const density = Math.min(globalThis.devicePixelRatio || 1, sharpest);
  const size = [Math.round(width * density), Math.round(height * density)];
  if (canvas.width !== size[0] || canvas.height !== size[1]) [canvas.width, canvas.height] = size;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(density, 0, 0, density, 0, 0);
  return { ctx, width, height, density };
}

// One map: the empty shape and the full gold shape are painted once per size, then only the level moves.
function createBeaker(canvas, shape) {
  let empty, full, frame, rows;
  function paint(fill, edge) {
    const { width, height, density } = frame;
    const layer = document.createElement("canvas");
    layer.width = canvas.width;
    layer.height = canvas.height;
    const ctx = layer.getContext("2d");
    ctx.setTransform(density, 0, 0, density, 0, 0);
    const place = () => ctx.setTransform(density * frame.scale, 0, 0, density * frame.scale, density * frame.x, density * frame.y);
    const paintFill = fill(ctx);
    place();
    ctx.fill(shape.path);
    // The colour runs over the picture, so it is laid on in page pixels, not in the map's own units.
    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = paintFill;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
    place();
    ctx.strokeStyle = edge;
    ctx.lineWidth = (width > 500 ? 1 : .7) / frame.scale;
    ctx.stroke(shape.path);
    return layer;
  }
  function resize() {
    const { width, height, density } = fitCanvas(canvas);
    if (!width || !height) return false;
    const { minX, maxX, minY, maxY } = shape.bounds;
    const scale = Math.min((width - 12) / (maxX - minX), (height - 12) / (maxY - minY));
    frame = { width, height, density, scale, x: width / 2 - (minX + maxX) / 2 * scale, y: height / 2 - (minY + maxY) / 2 * scale };
    frame.top = minY * scale + frame.y;
    frame.bottom = maxY * scale + frame.y;
    empty = paint(() => "#2a3a66", "#8fa6dd66");
    full = paint((ctx) => {
      const gold = ctx.createLinearGradient(0, frame.top, 0, frame.bottom);
      gold.addColorStop(0, "#ffe49a");
      gold.addColorStop(.45, "#ffc64f");
      gold.addColorStop(1, "#e09a2c");
      return gold;
    }, "#fff3c9aa");
    // Land per row, read once from a small copy.
    const small = document.createElement("canvas");
    small.width = 160;
    small.height = 200;
    const look = small.getContext("2d", { willReadFrequently: true });
    look.drawImage(full, 0, frame.top * density, canvas.width, (frame.bottom - frame.top) * density, 0, 0, 160, 200);
    const { data } = look.getImageData(0, 0, 160, 200);
    rows = Array.from({ length: 200 }, (_, row) => {
      let land = 0;
      for (let i = row * 640 + 3; i < (row + 1) * 640; i += 4) land += data[i];
      return land;
    });
    return true;
  }
  function draw(ratio, ms, still) {
    if (!frame) return;
    const ctx = canvas.getContext("2d");
    const { width, height, density } = frame;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(empty, 0, 0);
    const level = fillLevel(ratio, rows);
    if (level <= 0) return;
    ctx.setTransform(density, 0, 0, density, 0, 0);
    const y = frame.bottom - (frame.bottom - frame.top) * level;
    const wave = level < 1 && !still ? Math.min(3, height * .008) : 0;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 8) ctx.lineTo(x, (level >= 1 ? 0 : y) + Math.sin(x / 26 + ms / 520) * wave);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(full, 0, 0, width, height);
    ctx.restore();
  }
  // Somewhere on land, in page pixels, for a parcel to fall.
  function landing() {
    const { x, y, scale } = frame;
    if (shape === mapShapes().world) {
      const city = cities[Math.floor(Math.random() * cities.length)];
      return { x: city.x * scale + x, y: city.y * scale + y };
    }
    const ctx = document.createElement("canvas").getContext("2d");
    const { minX, maxX, minY, maxY } = shape.bounds;
    for (let tries = 0; tries < 40; tries += 1) {
      const px = minX + Math.random() * (maxX - minX);
      const py = minY + Math.random() * (maxY - minY);
      if (ctx.isPointInPath(shape.path, px, py)) return { x: px * scale + x, y: py * scale + y };
    }
    return { x: frame.width / 2, y: (frame.top + frame.bottom) / 2 };
  }
  return { resize, draw, landing };
}

/**
 * root gets two figures and one flight layer. show(sent) sets the total at once; send(sent, flights) lets each
 * { tier } fly over while the total counts up from the number on screen.
 */
export function createClassMap(root, { targets, onNumber = () => {} }) {
  const { korea, world } = mapShapes();
  parcels ??= image(new URL("./art/arrival-parcels.webp", import.meta.url).href);
  root.classList.add("class-maps");
  const figures = { korea: "한국 어린이", world: "세계 어린이" };
  const nodes = {};
  for (const [name, label] of Object.entries(figures)) {
    const figure = document.createElement("figure");
    figure.className = "class-map " + name;
    figure.innerHTML = `<canvas aria-hidden="true"></canvas><figcaption><b>${label}</b><span class="count"></span><span class="percent"></span></figcaption>`;
    root.append(figure);
    nodes[name] = { figure, canvas: figure.querySelector("canvas"), count: figure.querySelector(".count"), percent: figure.querySelector(".percent") };
  }
  const sky = document.createElement("canvas");
  sky.className = "class-sky";
  sky.setAttribute("aria-hidden", "true");
  root.append(sky);
  const beakers = { korea: createBeaker(nodes.korea.canvas, korea), world: createBeaker(nodes.world.canvas, world) };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let shown = 0, from = 0, goal = 0, countStart = 0, frame = 0, ready = false, gone = false;
  let flights = [];

  function number(sent) {
    shown = sent;
    for (const name of Object.keys(nodes)) {
      const target = targets[name];
      nodes[name].count.textContent = Math.min(sent, target).toLocaleString("ko-KR") + "명 / " + target.toLocaleString("ko-KR") + "명";
      nodes[name].percent.textContent = percentText(sent, target);
      nodes[name].figure.classList.toggle("is-full", sent >= target);
    }
    onNumber(sent);
  }
  function drawFlights(ms) {
    const { ctx, width, height } = fitCanvas(sky);
    ctx.clearRect(0, 0, width, height);
    flights = flights.filter(flight => ms < flight.start + FLIGHT_MS + 900);
    for (const flight of flights) {
      const t = (ms - flight.start) / FLIGHT_MS;
      if (t < 0) continue;
      const size = Math.min(170, Math.max(84, width * .2));
      const pose = k => ({ x: -size + (width + size * 2) * k, y: height * flight.lane + Math.sin(k * 7 + flight.lane * 9) * height * .035 });
      for (const drop of flight.drops) {
        const age = ms - flight.start - drop.at * FLIGHT_MS;
        if (age < 0) continue;
        const start = pose(drop.at);
        const fall = cap(age / drop.fall, 0, 1);
        if (fall < 1) {
          const x = start.x + (drop.x - start.x) * fall;
          const y = start.y + (drop.y - start.y) * fall * fall - Math.sin(fall * Math.PI) * 14;
          const cell = parcels.naturalWidth / 2;
          if (cell) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate((drop.spin - .5) * fall * 5);
            ctx.drawImage(parcels, drop.kind % 2 * cell, Math.floor(drop.kind / 2) * cell, cell, cell, -drop.size / 2, -drop.size / 2, drop.size, drop.size);
            ctx.restore();
          }
        } else if (age < drop.fall + 480) {
          const life = (age - drop.fall) / 480;
          drawGlow(ctx, drop.x, drop.y, 16, "#ffdc92", (1 - life) * .7);
          ctx.fillStyle = "#fff1bc";
          drawSpark(ctx, drop.x, drop.y, (1 - life) * 6);
        }
      }
      if (t <= 1) {
        const art = sleighArt(flight.tier);
        const { x, y } = pose(t);
        if (art.naturalWidth) {
          const tall = size * art.naturalHeight / art.naturalWidth;
          drawGlow(ctx, x, y, size * .6, "#f7c379", .22);
          ctx.drawImage(art, x - size / 2, y - tall / 2, size, tall);
        }
        if (flight.label) {
          ctx.font = "700 14px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.lineWidth = 4;
          ctx.strokeStyle = "#0b1026";
          ctx.strokeText(flight.label, x, y + size * .52);
          ctx.fillStyle = "#fff1d2";
          ctx.fillText(flight.label, x, y + size * .52);
        }
      }
    }
  }
  function tick(ms) {
    frame = 0;
    if (gone) return;
    if (shown !== goal) {
      const t = cap((ms - countStart) / FILL_MS, 0, 1);
      number(t >= 1 ? goal : Math.round(from + (goal - from) * ease(t)));
    }
    for (const name of Object.keys(beakers)) beakers[name].draw(fillRatio(shown, targets[name]), ms, motion.matches);
    drawFlights(ms);
    // The gold keeps a slow wave only while it is on screen; a still picture is enough otherwise.
    if (!motion.matches && !document.hidden) frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && !gone && ready) frame = requestAnimationFrame(tick); };
  const observer = new ResizeObserver(() => {
    ready = Object.values(beakers).map(beaker => beaker.resize()).every(Boolean);
    wake();
  });
  observer.observe(root);
  document.addEventListener("visibilitychange", wake);
  motion.addEventListener("change", wake);
  number(0);

  return {
    get shown() { return shown; },
    get goal() { return goal; },
    show(sent) {
      goal = from = sent;
      number(sent);
      wake();
    },
    send(sent, tiers = []) {
      if (motion.matches || !ready || document.hidden) return this.show(sent);
      const now = performance.now();
      const box = root.getBoundingClientRect();
      tiers.slice(0, 6).forEach(({ tier, label }, index) => {
        const drops = Array.from({ length: tiers.length > 2 ? 14 : 30 }, (_, i) => {
          const name = goal < targets.korea && i % 2 ? "korea" : "world";
          const land = beakers[name].landing();
          const place = nodes[name].canvas.getBoundingClientRect();
          return { x: place.left - box.left + land.x, y: place.top - box.top + land.y, kind: i % 4, spin: Math.random(), size: 13 + Math.random() * 10,
            fall: 620 + Math.random() * 420 };
        }).sort((a, b) => a.x - b.x);
        // Each parcel leaves the sleigh a little before it passes over the place where it lands.
        for (const drop of drops) drop.at = cap((drop.x / box.width) * .72 + .1 + Math.random() * .06, .06, .95);
        flights.push({ tier, label, start: now + index * 420, lane: .16 + (index % 3) * .17, drops });
      });
      from = shown;
      goal = sent;
      countStart = now + (tiers.length ? 900 : 0);
      wake();
    },
    destroy() {
      gone = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", wake);
      motion.removeEventListener("change", wake);
    },
  };
}
