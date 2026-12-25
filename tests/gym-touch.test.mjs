// 체육관 만지기 규칙: 체형마다 다른 동작, 이어 만질 때의 말, 연타 쉬기, 숨은 장난.
import test from "node:test";
import assert from "node:assert/strict";
import { COUNT_LINES, createTouch, SECRETS, signature, ZONE_LINES } from "../web/gym-touch.mjs";
import { Reindeer, Santa } from "../web/gym3d/actor.mjs";

const make = (santa = 3, reindeer = 3, random = () => .99) => createTouch({ tiers: { santa, reindeer }, random });
/** taps `n` times, slowly enough not to tire anyone; returns every answer */
const tap = (touch, target, n, { from = 0, gap = 500 } = {}) => Array.from({ length: n }, (_, i) => touch.touch(target, from + i * gap));

test("every zone of every body answers with a move the actors know", () => {
  const actors = { santa: new Santa(1, { x: 0, z: 0, yaw: 0, scale: 1 }), reindeer: new Reindeer(1, { x: 0, z: 0, yaw: 0, scale: 1 }) };
  for (let tier = 1; tier <= 8; tier++) for (const who of ["santa", "reindeer"]) {
    for (const zone of Object.keys(ZONE_LINES[who])) for (const { who: name, act, seconds } of make(tier, tier).touch({ who, zone }, 0).moves) {
      assert.equal(typeof actors[name].acts[act], "function", `${name} ${act}`); assert.ok(seconds > .5);
    }
    assert.equal(typeof actors[who].acts[signature(who, tier)[0]], "function");
  }
});

test("a grown body moves differently from a small one", () => {
  for (const who of ["santa", "reindeer"]) {
    const own = Array.from({ length: 8 }, (_, i) => JSON.stringify(signature(who, i + 1)));
    assert.ok(new Set(own).size >= 7, `${who}: ${new Set(own).size}`);
  }
  const boots = tier => make(tier).touch({ who: "santa", zone: "boots" }, 0).moves[0].act;
  assert.deepEqual([boots(1), boots(3), boots(8)], ["tap", "jog", "stomp"]);
});

test("touching the same place again and again brings new words", () => {
  const says = tap(make(), { who: "santa", zone: "beard" }, 8).map(answer => answer.says[0].text);
  assert.equal(says[2], ZONE_LINES.santa.beard[0]);
  assert.equal(says[4], ZONE_LINES.santa.beard[1]);
  assert.equal(says[7], ZONE_LINES.santa.beard[2]);
  const twelfth = tap(make(), { who: "reindeer", zone: "ear" }, 12).at(-1);
  assert.equal(twelfth.says[0].text, COUNT_LINES.reindeer[12]);
});

test("a pause starts the count again", () => {
  const touch = make();
  tap(touch, { who: "santa", zone: "beard" }, 2);
  assert.notEqual(touch.touch({ who: "santa", zone: "beard" }, 20_000).says[0].text, ZONE_LINES.santa.beard[0]);
});

test("more than three taps in a second means a short rest", () => {
  const touch = make(), answers = tap(touch, { who: "santa", zone: "belly" }, 5, { gap: 100 });
  assert.equal(answers[3].tired, true);
  assert.equal(answers[4], null);
  assert.ok(touch.touch({ who: "santa", zone: "belly" }, 2000));
});

test("every secret can be found", () => {
  const found = new Set(), note = answers => { for (const answer of answers) if (answer?.secret) found.add(answer.secret); };
  note(tap(make(), { who: "moon", zone: "moon" }, 3));
  const pair = make(); note(Array.from({ length: 6 }, (_, i) => pair.touch({ who: i % 2 ? "reindeer" : "santa", zone: "nose" }, i * 400)));
  note(tap(make(), { who: "santa", zone: "hat" }, 7));
  note(tap(make(), { who: "reindeer", zone: "nose" }, 7));
  note(tap(make(), { who: "santa", zone: "belly" }, 100));
  note(tap(make(), { who: "item", owner: "santa", zone: 47 }, 3));
  note(tap(make(), { who: "item", owner: "reindeer", zone: 2 }, 5));
  note(tap(make(), { who: "item", owner: "santa", zone: 12 }, 7));
  note(tap(make(), { who: "room", zone: "room" }, 5));
  const lamp = make(); note(tap(lamp, { who: "lamp", zone: "lamp" }, 2));
  assert.equal(lamp.dark, true);
  assert.equal(lamp.touch({ who: "santa", zone: "nose" }, 5000).dark, false);
  assert.equal(lamp.dark, false);
  assert.deepEqual([...found].sort(), [...SECRETS].sort());
});
