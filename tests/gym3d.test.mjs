// 체육관 입체 모델: 모든 부품이 바깥을 보고, 숫자가 깨지지 않고, 체형이 자랄수록 커지고, 모든 동작이 뼈를 망가뜨리지 않는다.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { build } from "../web/gym3d/worker.mjs";
import { Reindeer, Santa } from "../web/gym3d/actor.mjs";
import { ROOM_LEVELS } from "../web/santa-gym-core.mjs";

/** every position is a number; the share of triangles whose face agrees with its own normals */
function inspect({ data, index, count }) {
  const f = new Float32Array(data), b = new Int8Array(data);
  for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) if (!Number.isFinite(f[i * 8 + c])) assert.fail(`vertex ${i} is not a number`);
  let same = 0, all = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map(k => index[i + k]), at = (v, c) => f[v * 8 + c], u = [0, 1, 2].map(c => at(q, c) - at(p, c)), v = [0, 1, 2].map(c => at(r, c) - at(p, c));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], area = Math.hypot(...n);
    if (area < 1e-7) continue;
    all += area; if (n.reduce((sum, w, c) => sum + w * (b[p * 32 + 12 + c] + b[q * 32 + 12 + c] + b[r * 32 + 12 + c]), 0) > 0) same += area;
  }
  return { facing: same / all, triangles: index.length / 3 };
}

test("the room, garlands, props and every prize are whole", () => {
  const jobs = [{ kind: "room" }, { kind: "room", gold: true }, { kind: "garland" }, ...[1, 2, 3].flatMap(level => [1, 8].map(tier => ({ kind: "prop", level, tier })))];
  for (const who of ["santa", "reindeer"]) for (const level of ROOM_LEVELS) if (!(level === 27 && who === "reindeer")) jobs.push({ kind: "item", level, who }); // 27: the aurora itself
  for (const job of jobs) { const { facing, triangles } = inspect(build(job)); assert.ok(triangles > 100, JSON.stringify(job)); assert.ok(facing > .93, `${JSON.stringify(job)} faces inward: ${facing.toFixed(2)}`); }
});

for (const kind of ["santa", "reindeer"]) test(`the ${kind} grows from body 1 to body 8 and stays light enough for a phone`, () => {
  const [small, big] = [1, 8].map(tier => build({ kind, tier, fine: .62 }));
  for (const made of [small, big]) { const { facing } = inspect(made); assert.ok(facing > .97, facing.toFixed(3)); assert.ok(made.count < 90_000, String(made.count)); }
  const size = ({ data, count }) => { const f = new Float32Array(data); let high = 0, wide = 0; for (let i = 0; i < count; i++) { high = Math.max(high, f[i * 8 + 1]); wide = Math.max(wide, Math.abs(f[i * 8])); } return [high, wide]; };
  const [a, b] = [size(small), size(big)]; assert.ok(b[0] > a[0] && b[1] > a[1] * 1.3);
});

test("no move of any body breaks a bone", () => {
  for (const Body of [Santa, Reindeer]) for (let tier = 1; tier <= 8; tier++) {
    const actor = new Body(tier, { x: 0, z: 0, yaw: 0, scale: 1 });
    let time = 1;
    for (const act of [null, ...Object.keys(actor.acts)]) {
      if (act) actor.play(act, 2, { n: 3 });
      for (let i = 0; i < 24; i++) { time += 1 / 12; actor.update(time, 1 / 12); }
      assert.ok(actor.bones.every(v => Number.isFinite(v) && Math.abs(v) < 20), `${Body.name} ${tier} ${act}`);
    }
  }
});

test("every module of the stage is on the publish list", () => {
  const list = readFileSync(new URL("../tools/export_web.py", import.meta.url), "utf8").match(/web\/gym3d\/\{name\}\.mjs" for name in \(([^)]*)\)/)[1].match(/\w+/g).sort();
  assert.deepEqual(list, readdirSync(new URL("../web/gym3d", import.meta.url)).filter(name => name.endsWith(".mjs")).map(name => name.slice(0, -4)).sort());
});
