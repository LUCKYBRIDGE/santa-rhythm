import { readQuality } from '../../web/quality.mjs';
import { countries } from './data/world-countries.mjs';
import { detailedCountries } from './data/receiver-country-boundaries.mjs';
import { disputedAreas, landRings, neutralRings, ordinaryLines, specialLines } from './data/boundary-lines.mjs';
import { paintBoundaries, paintCoast, paintTwinkle, pointInNeutralArea, projectedPaths } from './dispatch-boundaries.mjs';
import { receptionPlan, CATCH_TIME, catchPoint } from './dispatch-receive-plan.mjs';
import {
  COLORS, TIMING, cap, circle, deliveryShower, dispatchPhase, drawGlow, drawHouse, drawSpark, impactShake, paintDeliveryFlight, planGiftSweep,
} from './dispatch-map-effects.mjs';
// 저사양 모드 draws the map at fewer pixels (web/quality.mjs).
const sharpest = readQuality().mode === 'low' ? 1.25 : 2;

const PI_OVER_180 = Math.PI / 180;
const WORLD_WIDTH = 5.4133;
const WORLD_HEIGHT = 2.6347;
const BASE = [25.73, 66.50];
const LABEL_FONT = 'system-ui, "Apple SD Gothic Neo", sans-serif';
const FOCUS_ZOOM = 2.4;
const MAX_ZOOM = 7;
const PIN_EXTENT = .015;
const HOME_CAMERA = { zoom: 1, panX: 0, panY: 0 };
const TERRITORY = {
  bronze: { light: '#e69b68', dark: '#9b4e30', rim: '#f8bc91' },
  silver: { light: '#e1eaf9', dark: '#8499b9', rim: '#f0f5ff' },
  gold: { light: '#ffe8a3', dark: '#c38429', rim: '#fff0bd' },
  neutral: { light: '#4a7380', dark: '#273f57', rim: '#b9f0ee' },
};
const CITY_LIGHTS = [
  [-122.3, 47.6], [-118.2, 34.1], [-99.1, 19.4], [-87.6, 41.9], [-74, 40.7], [-79.4, 43.7],
  [-77, -12], [-46.6, -23.5], [-58.4, -34.6], [-70.6, -33.4], [-74.1, 4.7], [-43.2, -22.9],
  [-.12, 51.5], [2.35, 48.9], [13.4, 52.5], [37.6, 55.8], [28.9, 41], [-3.7, 40.4],
  [31.2, 30], [3.4, 6.5], [36.8, -1.3], [28, -26.2], [39.2, -6.8], [55.3, 25.2],
  [72.8, 19.1], [77.2, 28.6], [116.4, 39.9], [121.5, 31.2], [126.9, 37.6], [139.7, 35.7],
  [100.5, 13.8], [106.8, -6.2], [121, 14.6], [144.96, -37.8], [151.2, -33.8], [174.8, -36.8],
].map(([lon, lat]) => project(lon, lat));

function project(lon, lat) {
  const t = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * PI_OVER_180));
  const t2 = t * t;
  const t6 = t2 * t2 * t2;
  const [a, b, c, d] = [1.340264, -0.081106, 0.000893, 0.003796];
  const x = (lon * PI_OVER_180 * Math.cos(t)) / (Math.sqrt(3) / 2 * (a + 3 * b * t2 + t6 * (7 * c + 9 * d * t2)));
  return { x, y: -t * (a + b * t2 + t6 * (c + d * t2)) };
}

// The part of a territory the camera should frame: its largest landmass plus the islands near it.
// Far-away parts (Alaska and Hawaii for the United States, overseas departments for France) are left out.
export function focusBounds(rings, projectPoint = project, nearbyRatio = 1.25) {
  const boxes = rings.map(ring => {
    const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, area: 0 };
    let previous;
    for (let index = 0; index < ring.length; index += 2) {
      const point = projectPoint(ring[index], ring[index + 1]);
      box.minX = Math.min(box.minX, point.x);
      box.maxX = Math.max(box.maxX, point.x);
      box.minY = Math.min(box.minY, point.y);
      box.maxY = Math.max(box.maxY, point.y);
      if (previous) box.area += previous.x * point.y - point.x * previous.y;
      previous = point;
    }
    box.area = Math.abs(box.area) / 2;
    return box;
  }).filter(box => Number.isFinite(box.minX));
  if (!boxes.length) return undefined;
  const main = boxes.reduce((best, box) => (box.area > best.area ? box : best));
  const reach = Math.max(main.maxX - main.minX, main.maxY - main.minY, .004) * nearbyRatio;
  const focus = { minX: main.minX, maxX: main.maxX, minY: main.minY, maxY: main.maxY };
  for (const box of boxes) {
    const gapX = Math.max(0, box.minX - main.maxX, main.minX - box.maxX);
    const gapY = Math.max(0, box.minY - main.maxY, main.minY - box.maxY);
    if (Math.hypot(gapX, gapY) > reach) continue;
    focus.minX = Math.min(focus.minX, box.minX);
    focus.maxX = Math.max(focus.maxX, box.maxX);
    focus.minY = Math.min(focus.minY, box.minY);
    focus.maxY = Math.max(focus.maxY, box.maxY);
  }
  return focus;
}

function countryPaths(dataset) {
  const paths = projectedPaths(dataset.map(([, rings]) => rings), project, true);
  return new Map(dataset.map(([code, rings], index) => [code, { ...paths[index], focus: focusBounds(rings) }]));
}

export function destinationCamera({ width, height }, world, bounds, baseScale) {
  const extent = bounds
    ? { x: bounds.maxX - bounds.minX, y: bounds.maxY - bounds.minY }
    : { x: 0, y: 0 };
  const center = bounds
    ? { x: (bounds.maxX + bounds.minX) / 2, y: (bounds.maxY + bounds.minY) / 2 }
    : world;
  const fitted = bounds
    ? cap(Math.min(width * .64 / Math.max(extent.x, Number.EPSILON), height * .56 / Math.max(extent.y, Number.EPSILON)),
      baseScale * .65, baseScale * 200000)
    : baseScale * 15;
  return { x: width * .5 - center.x * fitted, y: height * .56 - center.y * fitted, scale: fitted };
}

export function sampleLandings(world, bounds, count, includes) {
  if (!bounds) return Array.from({ length: count }, () => world);
  const points = includes(world) ? [world] : [];
  for (let step = 1; step <= Math.max(160, count * 28) && points.length < count; step += 1) {
    const x = bounds.minX + (bounds.maxX - bounds.minX) * (.04 + .92 * ((step * .618033989) % 1));
    const y = bounds.minY + (bounds.maxY - bounds.minY) * (.04 + .92 * ((step * .754877666) % 1));
    const point = { x, y };
    if (includes(point)) points.push(point);
  }
  return points.length ? Array.from({ length: count }, (_, index) => points[index % points.length]) : [];
}

export function receiveAnchors(points, target, viewport, count) {
  const unique = [...new Map(points.map(point => [point.x + ',' + point.y, point])).values()];
  const visible = unique.filter(({ x, y }) => x >= 0 && x <= viewport.width && y >= 0 && y <= viewport.height);
  const inset = visible.filter(({ x, y }) => x >= viewport.width * .11 && x <= viewport.width * .89
    && y >= viewport.height * .22 && y <= viewport.height * .78);
  const available = inset.length >= count ? inset : visible;
  const distance = (point, from) => (point.x - from.x) ** 2 + ((point.y - from.y) * .87) ** 2;
  const scores = available.map(point => distance(point, target));
  const chosen = [];
  const indices = new Set(available.keys());
  for (let index = 0; index < count && indices.size; index += 1) {
    const pick = index === 0 ? Math.min : Math.max;
    const score = pick(...Array.from(indices, position => scores[position]));
    const position = [...indices].find(candidate => scores[candidate] === score);
    const point = available[position];
    chosen.push(point);
    indices.delete(position);
    for (const remaining of indices) {
      const separation = distance(available[remaining], point);
      scores[remaining] = index === 0 ? separation : Math.min(scores[remaining], separation);
    }
  }
  return chosen.sort((a, b) => a.x - b.x).map(({ x, y }) => ({ x: x / viewport.width, y: y / viewport.height }));
}

function graticulePath() {
  const grid = new Path2D();
  function append(points) {
    points.forEach(({ x, y }, index) => index === 0 ? grid.moveTo(x, y) : grid.lineTo(x, y));
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    append(Array.from({ length: 13 }, (_, index) => project(-180 + index * 30, lat)));
  }
  for (let lon = -180; lon <= 180; lon += 30) {
    append(Array.from({ length: 31 }, (_, index) => project(lon, -90 + index * 6)));
  }
  return grid;
}

function seededRandom(seed) {
  return () => {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function drawPolarLights(context, width, height) {
  const sky = context.createLinearGradient(width * .08, height * .04, width * .93, height * .36);
  sky.addColorStop(0, '#63cbd000');
  sky.addColorStop(.27, '#63cbd064');
  sky.addColorStop(.52, '#88e7b889');
  sky.addColorStop(.71, '#99a9e85c');
  sky.addColorStop(1, '#9a8adb00');
  context.save();
  context.strokeStyle = sky;
  for (let layer = 0; layer < 4; layer += 1) {
    const top = height * (.093 + layer * .032);
    context.globalAlpha = .40 - layer * .068;
    context.lineWidth = 2 + layer * 6;
    context.shadowColor = '#85d6c9';
    context.shadowBlur = 20 - layer * 3;
    context.beginPath();
    context.moveTo(-width * .03, top + height * .14);
    context.bezierCurveTo(width * .19, top - 42, width * .41, top + 52, width * .57, top - 10);
    context.bezierCurveTo(width * .75, top - 58, width * .85, top + 25, width * 1.04, top + 9);
    context.stroke();
  }
  context.restore();
}

function drawSky(context, width, height) {
  const fill = context.createRadialGradient(width * .42, height * .38, 0, width * .45, height * .44, width * .72);
  fill.addColorStop(0, '#263f53');
  fill.addColorStop(.56, COLORS.ocean);
  fill.addColorStop(1, '#0f1429');
  context.fillStyle = fill;
  context.fillRect(0, 0, width, height);
  drawPolarLights(context, width, height);
  const random = seededRandom(2964);
  for (let index = 0; index < 200; index += 1) {
    const x = random() * width;
    const y = random() * height;
    const size = random() > .96 ? 2.8 : .65;
    context.globalAlpha = .14 + random() * .35;
    context.fillStyle = random() > .75 ? COLORS.teal : COLORS.gold;
    if (size > 1) drawSpark(context, x, y, size);
    else context.fillRect(x, y, size, size);
  }
  context.globalAlpha = 1;
}

function drawWorld(context, paths, coast, grid, view, viewport) {
  context.save();
  context.translate(view.x, view.y);
  context.scale(view.scale, view.scale);
  context.strokeStyle = COLORS.grid;
  context.lineWidth = 1 / view.scale;
  context.globalAlpha = 1 - view.focus * .33;
  context.stroke(grid);
  const land = context.createLinearGradient(-.4, -1.1, .72, .95);
  land.addColorStop(0, COLORS.landTop);
  land.addColorStop(1, COLORS.landBottom);
  if (view.focus <= .52) {
    context.restore();
    paintCoast(context, coast, view, viewport, land);
    return;
  }
  context.fillStyle = land;
  const left = -view.x / view.scale;
  const top = -view.y / view.scale;
  const right = left + viewport.width / view.scale;
  const bottom = top + viewport.height / view.scale;
  for (const { path, bounds } of paths.values()) {
    if (bounds.maxX < left || bounds.minX > right || bounds.maxY < top || bounds.minY > bottom) continue;
    context.fill(path, 'evenodd');
  }
  context.restore();
}

function drawCityLights(context, area) {
  const random = seededRandom(5428);
  context.save();
  for (const point of CITY_LIGHTS) {
    const x = area.x + point.x * area.scale;
    const y = area.y + point.y * area.scale;
    if (x < -12 || y < -12 || x > area.width + 12 || y > area.height + 12) continue;
    drawGlow(context, x, y, 8, '#ffc070', .23);
    for (let index = 0; index < 5; index += 1) {
      const theta = random() * Math.PI * 2;
      const reach = random() * 3.7;
      context.globalAlpha = .27 + random() * .61;
      context.fillStyle = index === 0 ? COLORS.ivory : COLORS.gold;
      context.fillRect(x + Math.cos(theta) * reach, y + Math.sin(theta) * reach, index === 0 ? 1.3 : .8, 1);
    }
  }
  context.restore();
}

function drawCompass(context, width, height) {
  const x = width < 520 ? 24 : 36;
  const y = height < 300 ? 31 : 40;
  context.save();
  context.fillStyle = '#f6d698bd';
  context.strokeStyle = '#e1be815c';
  context.lineWidth = 1;
  circle(context, { x, y }, 13);
  context.stroke();
  drawSpark(context, x, y, 9);
  context.font = `600 8px ${LABEL_FONT}`;
  context.textAlign = 'center';
  context.fillText('N', x, y - 17);
  context.restore();
}

function drawLabel(context, name, position, width, height) {
  if (position.x < -16 || position.y < -16 || position.x > width + 16 || position.y > height + 16) return;
  context.save();
  context.font = `700 11px ${LABEL_FONT}`;
  const length = context.measureText(name).width + 20;
  const x = cap(position.x - length / 2, 5, width - length - 5);
  const y = cap(position.y + 15, 4, height - 28);
  context.beginPath();
  context.roundRect(x, y, length, 22, 7);
  context.fillStyle = '#31252bef';
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = '#e1ba7ca3';
  context.stroke();
  context.fillStyle = COLORS.ivory;
  context.textBaseline = 'middle';
  context.fillText(name, x + 10, y + 11);
  context.restore();
}

function drawMarker(context, position, { selected = false, delivery } = {}) {
  const complete = delivery?.medal === 'gold';
  const color = TERRITORY[delivery?.medal ?? 'neutral'].rim;
  drawGlow(context, position.x, position.y, selected ? 34 : 16, color, selected ? .48 : .25);
  circle(context, position, selected ? 11 : 7);
  context.fillStyle = '#242039';
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = selected ? 1.5 : 1;
  context.stroke();
  drawHouse(context, position.x, position.y, selected ? 13 : 8, Boolean(delivery), complete);
  if (complete) {
    circle(context, position, selected ? 14 : 10);
    context.lineWidth = .75;
    context.stroke();
  }
  if (delivery?.medal && ['ten', 'half', 'complete'].includes(delivery.milestone)) {
    context.save();
    context.fillStyle = color;
    drawSpark(context, position.x, position.y - (selected ? 15 : 11), complete ? 5 : 3.4);
    context.restore();
  }
}

function drawNorthStar(context, base, width) {
  drawGlow(context, base.x, base.y, 26, COLORS.gold, .68);
  drawHouse(context, base.x, base.y, width > 540 ? 15 : 11, true, true);
  context.fillStyle = COLORS.ivory;
  drawSpark(context, base.x, base.y - 12, 4.5);
  if (width < 540) return;
  context.save();
  context.font = `650 10px ${LABEL_FONT}`;
  context.textAlign = 'center';
  context.fillStyle = '#ffe9b9';
  context.fillText('산타 마을', base.x, base.y - 20);
  context.restore();
}

const FLASH_TIME = 3600;

export function createDeliveryMap(canvas, { places, onSelect, onCamera, onDispute }) {
  // Keep the map, its cached layers and parcel sprites on compatible 2D surfaces.
  // This avoids expensive readbacks on software graphics drivers during wide drops.
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const backdrop = document.createElement('canvas');
  const background = backdrop.getContext('2d', { willReadFrequently: true });
  const sky = document.createElement('canvas');
  const skyContext = sky.getContext('2d', { willReadFrequently: true });
  const paths = countryPaths(countries);
  const detail = countryPaths(detailedCountries);
  const coast = projectedPaths(landRings, project, true);
  const borders = {
    ordinary: projectedPaths(ordinaryLines.map(line => [line]), project, false),
    special: projectedPaths(specialLines.map(line => [line]), project, false),
    neutral: projectedPaths(neutralRings, project, true),
    disputed: projectedPaths(disputedAreas.map(([, rings]) => rings), project, true)
      .map((shape, index) => ({ ...shape, claimants: disputedAreas[index][0] })),
  };
  const noLanding = [...borders.neutral, ...borders.disputed];
  const nearby = new Map([...paths, ...detail].filter(([code]) => code !== 'TUV-FUNAFUTI'));
  const grid = graticulePath();
  const destinations = places.map(place => ({ ...place, world: project(place.lon, place.lat) }));
  // Regions with no outline, or one too small to tap at world scale, keep a pin.
  const placeByCode = new Map(destinations.filter(({ code }) => code).map(place => [place.code, place]));
  // undefined: no delivery region uses this shape. null: a region with no medal yet.
  const medalOf = code => {
    const place = placeByCode.get(code);
    return place ? deliveries.get(place.id)?.medal ?? null : undefined;
  };
  const pinned = new Set(destinations.filter(({ code }) => {
    const bounds = paths.get(code)?.bounds;
    return !bounds || Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) < PIN_EXTENT;
  }).map(({ id }) => id));
  const north = project(...BASE);
  const sprite = new Image();
  sprite.src = new URL('../../assets/art/sleigh.webp', import.meta.url).href;
  // 순록 체형마다 다른 썰매(산타 체육관). anchorY는 그림에서 썰매 바닥 높이의 비율, 체형 2가 원래 그림이다.
  const SLEIGH_ANCHOR = { 1: .69, 2: .69, 3: .698, 4: .694, 5: .708, 6: .711, 7: .692, 8: .689 };
  function setSleigh(tier) {
    if (!SLEIGH_ANCHOR[tier]) return;
    sprite.anchorY = SLEIGH_ANCHOR[tier];
    sprite.src = new URL(`../../assets/art/sleigh${tier === 2 ? '' : '-r' + tier}.webp`, import.meta.url).href;
  }
  let viewport = { width: 0, height: 0 };
  let camera = HOME_CAMERA;
  let backgroundView;
  let deliveries = new Map();
  let selected;
  let running;
  let frame = 0;
  let pointers = new Map();
  let gesture;
  let showPins = false;
  let disputeMode = 'medal'; // 'medal' follows the claimants' medals, 'red' keeps red, 'sparkle' always twinkles.
  let calm = false; // Reduced motion: highlights stay still.
  let flash; // { start, shapes, area } while a clicked disputed area and its claimants twinkle.
  let ticker = 0;
  const sparkleCache = new WeakMap();

  function withSparkles(shape, count = 14) {
    if (!sparkleCache.has(shape)) {
      const { minX, maxX, minY, maxY } = shape.bounds;
      const random = seededRandom(Math.round((minX + maxY) * 9973));
      const sparkles = [];
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      for (let tries = 0; tries < count * 12 && sparkles.length < count; tries += 1) {
        const x = minX + (maxX - minX) * random();
        const y = minY + (maxY - minY) * random();
        if (context.isPointInPath(shape.path, x, y, 'evenodd')) sparkles.push({ x, y, phase: random() * Math.PI * 2 });
      }
      context.restore();
      if (!sparkles.length) sparkles.push({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, phase: 0 });
      sparkleCache.set(shape, { ...shape, sparkles });
    }
    return sparkleCache.get(shape);
  }

  function paintHighlights(area, time) {
    if (disputeMode === 'sparkle') {
      paintTwinkle(context, borders.disputed.map(shape => withSparkles(shape, 6)), area, viewport, time,
        { strength: .85, animate: !calm, tint: '#ffe6a6' });
    }
    if (!flash) return;
    const age = time - flash.start;
    if (age > FLASH_TIME) {
      flash = undefined;
      return;
    }
    const strength = cap(age / 220, 0, 1) * cap((FLASH_TIME - age) / 700, 0, 1);
    paintTwinkle(context, flash.shapes, area, viewport, time, { strength, animate: !calm });
    paintTwinkle(context, [flash.area], area, viewport, time + 600, { strength, animate: !calm, tint: '#ff9d9d' });
  }

  function needsTicker(time) {
    return (flash && time - flash.start <= FLASH_TIME) || (disputeMode === 'sparkle' && !calm);
  }

  function tick(time) {
    ticker = 0;
    if (!running) paint(time);
    if (needsTicker(time)) ticker = requestAnimationFrame(tick);
    else if (!running) paint(time);
  }

  function wake() {
    if (!ticker) ticker = requestAnimationFrame(tick);
  }

  function disputeAt(point) {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    const area = borders.disputed.find(({ path, bounds }) => point.x >= bounds.minX && point.x <= bounds.maxX
      && point.y >= bounds.minY && point.y <= bounds.maxY && context.isPointInPath(path, point.x, point.y, 'evenodd'));
    context.restore();
    return area;
  }

  function flashDispute(area) {
    const shapes = area.claimants.map(code => paths.get(code)).filter(Boolean).map(shape => withSparkles(shape));
    flash = { start: performance.now(), area: withSparkles(area, 6), shapes };
    onDispute?.({ claimants: area.claimants });
    wake();
  }

  function fitScale({ width, height } = viewport) {
    return Math.max(1, Math.min((width - 30) / WORLD_WIDTH, (height - 54) / WORLD_HEIGHT));
  }

  function view() {
    const { width, height } = viewport;
    return { x: width / 2 + camera.panX, y: height / 2 + camera.panY, scale: fitScale() * camera.zoom, focus: 0 };
  }

  function localOutline() {
    const code = selected.code === 'TUV' ? 'TUV-FUNAFUTI' : selected.code;
    return detail.get(code) ?? paths.get(code);
  }

  function flightView(elapsed) {
    const { width } = viewport;
    const initial = view();
    const margin = Math.min(width * .32, 88 * cap(width / 680, .62, 1.2) + 4);
    const scale = Math.min(initial.scale, (width / 2 - margin) / Math.max(.001, Math.abs(selected.world.x), Math.abs(running?.origin.x ?? 0)));
    const outline = localOutline();
    const close = destinationCamera(viewport, selected.world, outline?.focus ?? outline?.bounds, initial.scale);
    const time = cap((elapsed - TIMING.approach) / (TIMING.drop - TIMING.approach), 0, 1);
    const focus = time * time * (3 - 2 * time);
    const zoom = scale * (close.scale / scale) ** focus;
    const firstPin = screen(selected.world, { ...initial, scale });
    const lastPin = screen(selected.world, close);
    const pin = {
      x: firstPin.x * (1 - focus) + lastPin.x * focus,
      y: firstPin.y * (1 - focus) + lastPin.y * focus,
    };
    return { x: pin.x - selected.world.x * zoom, y: pin.y - selected.world.y * zoom, scale: zoom, focus };
  }

  function screen(point, area = view()) {
    return { x: area.x + point.x * area.scale, y: area.y + point.y * area.scale };
  }

  function paintBackground(area) {
    if (backgroundView && ['x', 'y', 'scale', 'focus'].every(key => backgroundView[key] === area[key])) return;
    backgroundView = area;
    const { width, height } = viewport;
    background.drawImage(sky, 0, 0, width, height);
    drawWorld(background, nearby, coast, grid, area, viewport);
    drawCityLights(background, { ...area, width, height });
    drawCompass(background, width, height);
  }

  function paintTerritory(outline, area, state, drawCoast, time, growth) {
    if (!outline) return;
    context.save();
    context.translate(area.x, area.y);
    context.scale(area.scale, area.scale);
    const colors = TERRITORY[state?.medal ?? 'neutral'];
    const { minX, maxX, minY, maxY } = outline.bounds;
    const enamel = medal => {
      const tone = TERRITORY[medal ?? 'neutral'];
      const fill = context.createLinearGradient(0, minY, 0, maxY);
      fill.addColorStop(0, tone.light);
      fill.addColorStop(1, tone.dark);
      return fill;
    };
    context.fillStyle = enamel(state?.medal);
    context.fill(outline.path, 'evenodd');
    if (growth) {
      // The next medal colour spreads outward from each place a gift has landed.
      context.save();
      context.clip(outline.path, 'evenodd');
      context.fillStyle = enamel(growth.medal);
      if (growth.full >= 1) {
        context.fillRect(minX, minY, maxX - minX, maxY - minY);
      } else {
        const reach = Math.max(maxX - minX, maxY - minY) * .42;
        context.beginPath();
        for (const { point, age } of growth.spots) {
          const radius = reach * (1 - (1 - cap(age / 1100, 0, 1)) ** 3);
          if (radius <= 0) continue;
          context.moveTo(point.x + radius, point.y);
          context.arc(point.x, point.y, radius, 0, Math.PI * 2);
        }
        context.fill();
        if (growth.full > 0) {
          context.globalAlpha = growth.full;
          context.fillRect(minX, minY, maxX - minX, maxY - minY);
        }
      }
      context.restore();
    }
    const shine = state?.changedAt == null ? 1 : cap((time - state.changedAt) / 1150, 0, 1);
    if (shine < 1 && (state.medal === 'silver' || state.medal === 'gold')) {
      // A metallic glint crosses the territory once when it earns a new medal.
      const width = maxX - minX;
      const x = minX - width * .35 + width * 1.7 * shine;
      const glint = context.createLinearGradient(x - width * .22, minY, x + width * .22, maxY);
      glint.addColorStop(0, '#ffffff00');
      glint.addColorStop(.5, state.medal === 'gold' ? '#fff8dcd0' : '#ffffffc0');
      glint.addColorStop(1, '#ffffff00');
      context.save();
      context.clip(outline.path, 'evenodd');
      context.fillStyle = glint;
      context.fillRect(minX, minY, width, maxY - minY);
      context.restore();
    }
    if (drawCoast) {
      context.strokeStyle = colors.rim;
      context.lineWidth = (1.05 + area.focus * 1.05) / area.scale;
      context.stroke(outline.path);
    }
    context.restore();
  }

  function medalGrowth(status, elapsed) {
    if (!running?.medal || running.medal === status?.medal || elapsed < TIMING.drop) return undefined;
    const spots = running.drops.map(drop => ({
      point: drop.landing, age: elapsed - TIMING.drop - drop.landedAt,
    })).filter(({ age }) => age > 0);
    const full = cap((elapsed - TIMING.receive) / (TIMING.arrival - TIMING.receive), 0, 1);
    return { medal: running.medal, spots, full };
  }

  function paint(time = performance.now()) {
    if (!viewport.width) return;
    const { width, height } = viewport;
    const flying = running && !running.reducedMotion;
    const elapsed = flying ? running.elapsed : 0;
    const area = flying ? flightView(elapsed) : view();
    const local = flying ? localOutline() : undefined;
    const focus = local?.focus ?? local?.bounds;
    let span;
    if (focus) {
      const corner = screen({ x: focus.minX, y: focus.minY }, area);
      const far = screen({ x: focus.maxX, y: focus.maxY }, area);
      const left = cap(corner.x, 0, width);
      const right = cap(far.x, 0, width);
      span = { left, top: cap(corner.y, 0, height), width: Math.max(right - left, 40) };
    }
    const projectLanding = point => screen(point, area);
    const path = flying ? planGiftSweep(running, span, viewport, projectLanding, elapsed >= TIMING.drop) : undefined;
    paintBackground(area);
    context.drawImage(backdrop, 0, 0, width, height);
    const base = screen(north, area);
    const target = selected && screen(area.focus > .66 ? running.landmark : selected.world, area);
    for (const place of destinations) {
      const status = deliveries.get(place.id);
      if (place === selected) {
        const island = place.code === 'TUV';
        paintTerritory(area.focus > .52 ? localOutline() : detail.get(place.code) ?? paths.get(place.code), area, status, island, time,
          flying ? medalGrowth(status, elapsed) : undefined);
      } else if (status?.medal && area.focus <= .52) {
        paintTerritory(detail.get(place.code) ?? paths.get(place.code), area, status, false, time);
      }
    }
    paintBoundaries(context, borders, area, viewport, { medalOf: disputeMode === 'red' ? () => undefined : medalOf });
    paintHighlights(area, time);
    if (area.focus < .72) drawNorthStar(context, base, width);
    for (const place of destinations) {
      if (!showPins || place === selected || area.focus > .5 || !(pinned.has(place.id) || deliveries.has(place.id))) continue;
      drawMarker(context, screen(place.world, area), { delivery: deliveries.get(place.id) });
    }
    if (!target) return;
    drawMarker(context, target, { selected: true, delivery: deliveries.get(selected.id) });
    if (flying) {
      const worldBase = screen(running.origin, flightView(0));
      const localBase = { x: target.x - width * .34, y: target.y - height * .24 };
      const departure = {
        x: worldBase.x * (1 - area.focus) + localBase.x * area.focus,
        y: worldBase.y * (1 - area.focus) + localBase.y * area.focus,
      };
      paintDeliveryFlight(context, {
        base: departure, target, viewport, flight: running, elapsed, sprite, path, projectLanding,
      });
      const shake = impactShake(running, elapsed);
      canvas.style.transform = shake
        ? `translate(${(Math.sin(time * .09) * shake).toFixed(1)}px, ${(Math.cos(time * .11) * shake).toFixed(1)}px)` : '';
    }
    const label = selected.code === 'TUV' && area.focus > .7 ? '투발루 · 푸나푸티' : selected.name;
    if (running?.phase !== 'receive' && running?.phase !== 'arrival') {
      drawLabel(context, label, target, width, height);
    }
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    const density = cap(globalThis.devicePixelRatio || 1, 1, sharpest);
    if (width < 1 || height < 1) return;
    const oldScale = viewport.width ? fitScale() : fitScale({ width, height });
    viewport = { width, height };
    const ratio = fitScale() / oldScale;
    camera = clampCamera(camera.panX * ratio, camera.panY * ratio, camera.zoom);
    canvas.width = backdrop.width = sky.width = Math.round(width * density);
    canvas.height = backdrop.height = sky.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    background.setTransform(density, 0, 0, density, 0, 0);
    skyContext.setTransform(density, 0, 0, density, 0, 0);
    drawSky(skyContext, width, height);
    backgroundView = undefined;
    if (running && !running.reducedMotion) notifyReceiveLayout(running);
    paint();
  }

  function resetView() {
    if (!running) setCamera(HOME_CAMERA);
  }

  function clampCamera(panX, panY, zoom) {
    if (zoom === 1) return HOME_CAMERA;
    const scale = fitScale() * zoom * cap((zoom - 1) * 2.5, 0, 1);
    const xLimit = WORLD_WIDTH * scale / 2;
    const yLimit = WORLD_HEIGHT * scale / 2;
    return { zoom, panX: cap(panX, -xLimit, xLimit), panY: cap(panY, -yLimit, yLimit) };
  }

  function setCamera(next) {
    if (camera.zoom === next.zoom && camera.panX === next.panX && camera.panY === next.panY) return;
    const zoomChanged = camera.zoom !== next.zoom;
    camera = next;
    if (zoomChanged) onCamera?.({ zoom: camera.zoom });
    paint();
  }

  function zoomFrom(initial, factor, anchor, at = anchor) {
    const zoom = cap(initial.zoom * factor, 1, MAX_ZOOM);
    const ratio = zoom / initial.zoom;
    const { width, height } = viewport;
    return clampCamera(
      at.x - width / 2 - (anchor.x - width / 2 - initial.panX) * ratio,
      at.y - height / 2 - (anchor.y - height / 2 - initial.panY) * ratio,
      zoom,
    );
  }

  function zoomBy(factor, anchor) {
    if (!Number.isFinite(factor) || factor <= 0 || running || !viewport.width) return;
    const { width, height } = viewport;
    const destination = selected && screen(selected.world);
    const visible = destination && destination.x >= 0 && destination.x <= width
      && destination.y >= 0 && destination.y <= height;
    const focus = anchor ?? (visible ? destination : { x: width / 2, y: height / 2 });
    setCamera(zoomFrom(camera, factor, focus));
  }

  function focusOn(id) {
    if (running) return;
    const destination = destinations.find(place => place.id === id);
    if (!destination) return;
    selected = destination;
    // Fit the main territory on screen; regions without an outline zoom in around their point.
    const focus = (detail.get(destination.code) ?? paths.get(destination.code))?.focus;
    const base = fitScale();
    const center = focus ? { x: (focus.minX + focus.maxX) / 2, y: (focus.minY + focus.maxY) / 2 } : destination.world;
    const zoom = focus
      ? cap(Math.min(viewport.width * .55 / Math.max(focus.maxX - focus.minX, 1e-6),
        viewport.height * .55 / Math.max(focus.maxY - focus.minY, 1e-6)) / base, 1.6, MAX_ZOOM)
      : FOCUS_ZOOM;
    setCamera(clampCamera(-center.x * base * zoom, -center.y * base * zoom, zoom));
    paint();
  }

  function select(id) {
    if (running) return;
    selected = destinations.find(place => place.id === id);
    if (selected && camera.zoom > 1) {
      const position = screen(selected.world);
      if (position.x < 20 || position.x > viewport.width - 20 || position.y < 20 || position.y > viewport.height - 28) {
        resetView();
        return;
      }
    }
    paint();
  }

  function detachFlight() {
    if (!running) return;
    const delivery = running;
    cancelAnimationFrame(frame);
    frame = 0;
    running = undefined;
    canvas.style.transform = '';
    return delivery;
  }

  function cancel() {
    if (detachFlight()) paint();
  }

  function finish() {
    const delivery = detachFlight();
    if (!delivery) return;
    if (delivery.phase !== 'arrival') delivery.onPhase?.('arrival');
    paint();
    delivery.onFinish?.();
  }

  function localPoints(count) {
    const outline = localOutline();
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    const points = sampleLandings(selected.world, outline?.focus ?? outline?.bounds, count,
      point => context.isPointInPath(outline.path, point.x, point.y, 'evenodd')
        && !pointInNeutralArea(context, noLanding, point));
    context.restore();
    return points;
  }

  function notifyReceiveLayout(delivery) {
    if (!delivery.onReceiveLayout || !viewport.width || !viewport.height) return;
    const area = flightView(TIMING.drop);
    const target = screen(delivery.landmark, area);
    const anchors = receiveAnchors(delivery.points.map(point => screen(point, area)), target, viewport, delivery.receiveCount);
    for (const drop of delivery.drops) {
      const child = drop.receiver;
      if (child) child.hand = anchors[child.index] && catchPoint(anchors[child.index], viewport, child.index, child.slot);
    }
    delivery.sweepKey = null;
    delivery.onReceiveLayout({
      parcelColors: delivery.drops.filter(drop => drop.receiver).map(drop => drop.wrapColor), anchors,
      target: { x: target.x / viewport.width, y: target.y / viewport.height },
    });
  }

  function animate(time) {
    if (!running) return;
    // A delayed frame (e.g. first rasterization or returning from a hidden tab)
    // must not spend the whole flight before a single box can be shown.
    running.elapsed += Math.min(180, Math.max(0, time - (running.lastFrame ?? time)));
    running.lastFrame = time;
    const elapsed = running.elapsed;
    if (running.reducedMotion || elapsed >= TIMING.finish) {
      finish();
      return;
    }
    const phase = dispatchPhase(elapsed);
    if (phase !== running.phase) {
      running = { ...running, phase };
      running.onPhase?.(phase, Math.max(0, elapsed - TIMING.receive));
    }
    paint(time);
    if (elapsed >= TIMING.receive) running?.onReceiveFrame?.(elapsed - TIMING.receive);
    if (running) frame = requestAnimationFrame(animate);
  }

  function play({ id, amount, reducedMotion, milestone, medal, onFinish, onPhase, onReceiveLayout, onReceiveFrame, inTransit = false, fromId }) {
    if (running) return;
    select(id);
    if (!selected) return;
    clearGesture();
    // A flight zooms out so that both the departing sleigh and its destination stay in frame.
    if (!reducedMotion) resetView();
    const { tier, drops } = deliveryShower(amount);
    const children = onReceiveLayout ? receptionPlan(amount, milestone).children : [];
    const receiveCount = children.length;
    const points = reducedMotion ? [] : localPoints(Math.max(drops.length, receiveCount * 8, 48));
    const mapDrops = reducedMotion || !points.length ? [] : drops;
    const startAt = inTransit ? TIMING.approach : 0;
    running = {
      elapsed: startAt, lastFrame: null, onReceiveFrame, tier, milestone, medal, reducedMotion, onFinish, onPhase, onReceiveLayout,
      origin: destinations.find(place => place.id === fromId)?.world ?? north,
      points, receiveCount, landmark: points[0] ?? selected.world,
      drops: mapDrops.map((drop, index) => {
        const childIndex = index - (drops.length - receiveCount);
        const child = children[childIndex];
        const receiver = child && { index: childIndex, slot: child.slot,
          catchAt: TIMING.receive - TIMING.drop + child.delay + CATCH_TIME };
        return { ...drop, receiver, landing: points[index] };
      }), phase: dispatchPhase(startAt),
    };
    if (!reducedMotion) notifyReceiveLayout(running);
    frame = requestAnimationFrame(animate);
    if (!reducedMotion) onPhase?.(running.phase);
  }

  function markDelivered(id, { medal, milestone, instant }) {
    if (!destinations.some(place => place.id === id)) return;
    const previous = deliveries.get(id)?.medal;
    const changedAt = previous !== medal && !instant && running ? performance.now() : undefined;
    const state = { medal, milestone, previous, changedAt };
    deliveries = new Map([...deliveries, [id, state]]);
    paint();
  }

  function eventPosition(event) {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  }

  function chooseMarker({ x, y }) {
    const candidate = destinations.map(place => {
      const position = screen(place.world);
      return { place, distance: Math.hypot(position.x - x, position.y - y) };
    }).sort((first, second) => first.distance - second.distance)[0];
    if (candidate && candidate.distance <= 22) {
      onSelect(candidate.place.id);
      return;
    }
    const area = view();
    const disputed = disputeAt({ x: (x - area.x) / area.scale, y: (y - area.y) / area.scale });
    if (disputed) {
      flashDispute(disputed);
      return;
    }
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    const country = destinations.find(place => {
      const outline = paths.get(place.code);
      return outline && context.isPointInPath(outline.path, (x - area.x) / area.scale, (y - area.y) / area.scale, 'evenodd');
    });
    context.restore();
    if (country) onSelect(country.id);
  }

  function pointerAnchor() {
    const [first, second] = pointers.values();
    return second ? { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 } : first;
  }

  function pointerGap() {
    const [first, second] = pointers.values();
    return second ? Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)) : 0;
  }

  function beginGesture(moved) {
    gesture = pointers.size ? { anchor: pointerAnchor(), gap: pointerGap(), initial: camera, moved } : undefined;
  }

  function clearGesture() {
    for (const id of pointers.keys()) {
      if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    }
    pointers = new Map();
    gesture = undefined;
  }

  canvas.addEventListener('pointerdown', event => {
    if (running || event.button !== 0 || pointers.size >= 2) return;
    if (pointers.size && event.pointerType !== 'touch') return;
    pointers = new Map([...pointers, [event.pointerId, eventPosition(event)]]);
    canvas.setPointerCapture(event.pointerId);
    beginGesture(pointers.size === 2);
  });

  canvas.addEventListener('pointermove', event => {
    if (running || !pointers.has(event.pointerId)) return;
    pointers = new Map([...pointers, [event.pointerId, eventPosition(event)]]);
    const { anchor, gap, initial, moved } = gesture;
    const at = pointerAnchor();
    if (!moved && Math.hypot(at.x - anchor.x, at.y - anchor.y) < 5) return;
    gesture = { ...gesture, moved: true };
    setCamera(zoomFrom(initial, gap ? pointerGap() / gap : 1, anchor, at));
  });

  function endPointer(event, cancelled = false) {
    if (!pointers.has(event.pointerId)) return;
    const tap = !cancelled && !running && pointers.size === 1 && !gesture.moved;
    pointers = new Map([...pointers].filter(([id]) => id !== event.pointerId));
    beginGesture(true);
    if (tap) {
      const position = eventPosition(event);
      if (position.x >= 0 && position.y >= 0 && position.x <= viewport.width && position.y <= viewport.height) {
        chooseMarker(position);
      }
    }
  }

  canvas.addEventListener('pointerup', event => endPointer(event));
  canvas.addEventListener('pointercancel', event => endPointer(event, true));
  canvas.addEventListener('lostpointercapture', event => endPointer(event, true));

  canvas.addEventListener('wheel', event => {
    if (running || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.height : 1;
    zoomBy(Math.exp(cap(-event.deltaY * unit * .002, -.65, .65)), eventPosition(event));
  }, { passive: false });

  canvas.addEventListener('keydown', event => {
    if (running || event.ctrlKey || event.metaKey || event.altKey) return;
    const offsets = { ArrowLeft: [55, 0], ArrowRight: [-55, 0], ArrowUp: [0, 55], ArrowDown: [0, -55] };
    const delta = offsets[event.key];
    if (delta && camera.zoom > 1) {
      setCamera(clampCamera(camera.panX + delta[0], camera.panY + delta[1], camera.zoom));
    } else if (event.key === 'Home') resetView();
    else if (event.key === '+' || event.key === '=') zoomBy(1.45);
    else if (event.key === '-' || event.key === '−') zoomBy(1 / 1.45);
    else return;
    event.preventDefault();
  });

  new ResizeObserver(resize).observe(canvas);
  resize();
  function setPins(visible) {
    showPins = Boolean(visible);
    paint();
  }

  function setDisputeMode(mode) {
    disputeMode = ['medal', 'red', 'sparkle'].includes(mode) ? mode : 'medal';
    paint();
    wake();
  }

  function setCalm(value) {
    calm = Boolean(value);
    wake();
  }

  return { select, focusOn, play, skip: finish, cancel, resetView, zoomBy, markDelivered, setPins, setDisputeMode, setCalm, setSleigh };
}
