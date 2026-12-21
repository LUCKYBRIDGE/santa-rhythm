import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GRADE_BONUS, levelPercent, songBonus, SONG_LIMITS } from "../web/gift-wallet-core.mjs";
import {
  CURVE, deliverySettle, growth, isValidLoad, LEVEL_MAX, LEVELS, levelChange, levelOf, loadedBundles, loadOptions,
  MEDAL_LEVELS, punchSettle, strengthMatches, strengthPercent, TIER_PERCENT, TIER_START, tierOf,
} from "../web/santa-gym-core.mjs";

const doc = readFileSync(new URL("../planning/santa-gym.md", import.meta.url), "utf8");
const docTable = heading => {
  const line = doc.split("\n")[doc.split("\n").indexOf(heading) + 1];
  return line.split(",").map(n => Number(n.trim()));
};
// 체형 t가 시작하는 힘 Lv에 막 닿은 경험치.
const tierExp = (kind, tier) => LEVELS[kind][TIER_START[tier - 1] - 1];

test("level tables follow the curve and match the full tables in planning/santa-gym.md", () => {
  assert.deepEqual(CURVE, { santa: 40, reindeer: 95 });
  assert.deepEqual([...LEVELS.santa], docTable("전체 표(힘 Lv 1~50에 필요한 경험치):"));
  assert.deepEqual([...LEVELS.reindeer], docTable("전체 표(순록 힘 Lv 1~50에 필요한 경험치):"));
  for (const table of Object.values(LEVELS)) {
    assert.equal(table.length, LEVEL_MAX);
    assert.equal(table[0], 0);
    assert.ok(table.every((need, i) => i === 0 || need > table[i - 1]), "every level needs more exp");
  }
});

test("level boundaries from the design (8절)", () => {
  const cases = {
    santa: [[0, 1], [39, 1], [40, 2], [249, 3], [250, 4], [24_599, 49], [24_600, 50], [10_000_000, 50]],
    reindeer: [[0, 1], [99, 1], [100, 2], [579, 3], [580, 4], [58_419, 49], [58_420, 50], [10_000_000, 50]],
  };
  for (const [kind, rows] of Object.entries(cases)) {
    for (const [exp, level] of rows) assert.equal(levelOf(kind, exp), level, `${kind} exp ${exp}`);
  }
});

test("level never goes down as exp grows", () => {
  for (const kind of ["santa", "reindeer"]) {
    let last = 1;
    for (let exp = 0; exp <= LEVELS[kind][LEVEL_MAX - 1] + 100; exp += 7) {
      const level = levelOf(kind, exp);
      assert.ok(level === last || level === last + 1, `${kind} exp ${exp} jumped from ${last} to ${level}`);
      last = level;
    }
    assert.equal(last, LEVEL_MAX);
  }
});

test("body tiers change at levels 1·4·9·15·22·30·40·50 with the multiplier table", () => {
  assert.deepEqual(TIER_START, [1, 4, 9, 15, 22, 30, 40, 50]);
  assert.deepEqual(TIER_PERCENT, [100, 110, 125, 140, 160, 180, 200, 250]);
  assert.match(doc, /`strengthPct`\(100, 110, 125, 140, 160, 180, 200, 250\)/);
  TIER_START.forEach((level, i) => {
    assert.equal(tierOf(level), i + 1, `level ${level}`);
    if (level > 1) assert.equal(tierOf(level - 1), i, `level ${level - 1}`);
  });
  assert.equal(strengthPercent("santa", 0), 100);
  assert.equal(strengthPercent("santa", 249), 100);
  assert.equal(strengthPercent("santa", 250), 110);
  assert.equal(strengthPercent("reindeer", 58_420), 250);
});

test("growth card: start, middle and the last level", () => {
  assert.deepEqual(growth("santa", 0), {
    kind: "santa", exp: 0, level: 1, tier: 1, percent: 100, levelExp: 0, nextLevelExp: 40, toNextLevel: 40,
    progress: 0, nextTierLevel: 4, nextTierPercent: 110, toNextTier: 250, medals: 0,
  });
  const mid = growth("reindeer", 3_000);
  assert.equal(mid.level, 9);
  assert.equal(mid.tier, 3);
  assert.equal(mid.percent, 125);
  assert.equal(mid.toNextLevel, 3_570 - 3_000);
  assert.ok(mid.progress > 0 && mid.progress < 1);
  assert.equal(mid.nextTierLevel, 15);
  assert.equal(mid.toNextTier, 7_390 - 3_000);
  const top = growth("santa", 99_999);
  assert.equal(top.level, 50);
  assert.equal(top.nextLevelExp, null);
  assert.equal(top.progress, 1);
  assert.equal(top.toNextLevel, 0);
  assert.equal(top.nextTierLevel, null);
  assert.equal(top.nextTierPercent, null);
  assert.equal(top.medals, MEDAL_LEVELS.length);
});

test("level change after a round: level up, new body, medal", () => {
  assert.deepEqual(levelChange("santa", 230, 260), { from: 3, to: 4, gained: 30, leveledUp: true, tierChanged: true, medal: null, nextPercent: 110 });
  assert.equal(levelChange("santa", 260, 300).leveledUp, false);
  // Several levels at once crossing two medals shows only the last one.
  const jump = levelChange("santa", 0, LEVELS.santa[19]);
  assert.equal(jump.to, 20);
  assert.equal(jump.medal, 20);
  assert.throws(() => levelChange("santa", 300, 200), /never decreases/);
});

test("punch: santa multiplier per body matches the design table, and all collected bundles become santa exp", () => {
  // 2절 배수 표: 펀치 115묶음이면 115, 126, 143, 161, 184, 207, 230, 287.
  const expected = [115, 126, 143, 161, 184, 207, 230, 287];
  expected.forEach((collected, i) => {
    const result = punchSettle(115, tierExp("santa", i + 1));
    assert.equal(result.collected, collected, `tier ${i + 1}`);
    assert.equal(result.strengthPct, TIER_PERCENT[i]);
    assert.equal(result.strengthBundles, collected - 115);
    assert.equal(result.santaExpGain, collected);
  });
  assert.deepEqual(punchSettle(0, 0), { collected: 0, strengthPct: 100, strengthBundles: 0, santaExpGain: 0 });
});

test("song load: notes × 1, 1.5 or 2; only hit notes are loaded", () => {
  assert.deepEqual(loadOptions(SONG_LIMITS.silent, 80).map(o => [o.bundles, o.available]), [[47, true], [70, true], [94, false]]);
  assert.deepEqual(loadOptions(SONG_LIMITS.jingle).map(o => o.bundles), [125, 187, 250]);
  assert.ok(isValidLoad(125, 250));
  assert.ok(!isValidLoad(125, 251));
  assert.ok(!isValidLoad(125, 124), "below the minimum");
  assert.equal(loadedBundles(250, 125, 125), 250);
  assert.equal(loadedBundles(250, 125, 106), 212);
  assert.equal(loadedBundles(70, 47, 33), 49, "rounded down: the missed share stays in stock");
  assert.equal(loadedBundles(94, 47, 0), 0);
  assert.throws(() => loadedBundles(300, 125, 100), /not an option/);
  assert.throws(() => loadedBundles(250, 125, 126), /hitNotes/);
});

test("delivery without reindeer strength is exactly the wallet's current rule", () => {
  for (const song of Object.keys(SONG_LIMITS)) {
    for (const grade of Object.keys(GRADE_BONUS)) {
      for (const loaded of [0, 1, 7, 47, 106, 372]) {
        const result = deliverySettle(loaded, grade, levelPercent(song), 0);
        assert.equal(result.delivered, loaded + songBonus(loaded, grade, levelPercent(song)), `${song} ${grade} ${loaded}`);
        assert.equal(result.strengthBundles, 0);
        assert.equal(result.reindeerExpGain, result.delivered);
      }
    }
  }
});

test("delivery with reindeer strength: the ★5 perfect tier-8 example arrives about 7.2×", () => {
  const top = deliverySettle(100, "perfect", 220, tierExp("reindeer", 8));
  assert.equal(top.strengthPct, 250);
  assert.equal(top.delivered, 715);
  assert.equal(top.strengthBundles, 715 - 286);
  assert.equal(top.bonusBundles, 615);
  assert.equal(top.reindeerExpGain, 715, "reindeer exp counts every delivered bundle");
  const shaky = deliverySettle(7, "bad", 100, 0);
  assert.equal(shaky.delivered, 7, "a small poor run never loses a whole bundle by rounding");
  const dropped = deliverySettle(100, "bad", 100, 0);
  assert.equal(dropped.delivered, 90);
  assert.equal(dropped.reindeerExpGain, 90, "bundles dropped off the sleigh are not exp");
});

test("backup check: receipts must carry the multiplier their exp gave; old receipts pass", () => {
  assert.ok(strengthMatches("santa", 0, 100));
  assert.ok(!strengthMatches("santa", 0, 110));
  assert.ok(strengthMatches("reindeer", tierExp("reindeer", 5), 160));
  assert.ok(strengthMatches("santa", 99_999, undefined), "receipts from before multipliers");
  assert.throws(() => strengthMatches("santa", 0, 105), /unknown strength percent/);
});

test("bad input is refused instead of guessed", () => {
  assert.throws(() => levelOf("elf", 0), /unknown kind/);
  assert.throws(() => levelOf("santa", -1), /non-negative integer/);
  assert.throws(() => levelOf("santa", 1.5), /non-negative integer/);
  assert.throws(() => tierOf(0), /out of range/);
  assert.throws(() => tierOf(51), /out of range/);
  assert.throws(() => punchSettle(-3, 0), /non-negative integer/);
  assert.throws(() => deliverySettle(10, "wow", 100, 0), /unknown grade/);
  assert.throws(() => deliverySettle(10, "okay", 90, 0), /levelPct/);
  assert.throws(() => loadOptions(0), /positive integer/);
});

test("level, tier and room names match the tables in planning/santa-gym.md (3·5절)", async () => {
  const { LEVEL_NAMES, TIER_NAMES, ROOM_ITEMS, ROOM_LEVELS, roomItems, closerTier, levelName } = await import("../web/santa-gym-core.mjs");
  const strip = cell => cell.replace(/\*\*/g, "").replace(/★/g, "").trim();
  for (const [kind, heading] of [["santa", "**산타**"], ["reindeer", "**순록**"]]) {
    const lines = doc.split("\n");
    const start = lines.indexOf(heading, lines.indexOf("### 레벨 이름"));
    const rows = lines.slice(start + 4, start + 9);
    const names = rows.flatMap(row => row.split("|")[2].split(" · ").map(strip));
    assert.deepEqual([...LEVEL_NAMES[kind]], names, kind);
    assert.equal(levelName(kind, 50), names[49]);
  }
  const tierRows = heading => {
    const lines = doc.split("\n");
    const start = lines.indexOf(heading);
    return lines.slice(start).filter(line => /^\| [1-8] \|/.test(line)).slice(0, 8).map(line => line.split("|")[3].trim());
  };
  assert.deepEqual([...TIER_NAMES.santa], tierRows("### 산타 체형 8단계"));
  assert.deepEqual([...TIER_NAMES.reindeer], tierRows("### 순록 체형 8단계"));
  const lines = doc.split("\n");
  const roomStart = lines.indexOf("## 5. 체육관 방 (체형 사이의 레벨도 보이게)");
  const room = lines.slice(roomStart, lines.indexOf("## 6. 게임과 지도의 썰매")).filter(line => /^\| +\d+ \|/.test(line));
  assert.deepEqual(room.map(line => Number(line.split("|")[1])), [...ROOM_LEVELS]);
  for (const line of room) {
    const [, at, santa, reindeer] = line.split("|").map(cell => strip(cell));
    assert.equal(ROOM_ITEMS.santa[at], santa);
    assert.equal(ROOM_ITEMS.reindeer[at], reindeer.replace(", 44를 대신함", ""));
  }
  assert.deepEqual(roomItems("santa", 1), []);
  assert.deepEqual(roomItems("santa", 12), [2, 5, 7, 10, 12]);
  assert.ok(roomItems("reindeer", 46).includes(44));
  assert.ok(!roomItems("reindeer", 47).includes(44), "47 replaces the small ceiling piece");
  assert.ok(roomItems("santa", 47).includes(44));
  // Curiosity card: the character with the smaller share left of its tier span.
  assert.equal(closerTier(0, 0).kind, "santa");
  assert.equal(closerTier(0, 500).kind, "reindeer");
  assert.equal(closerTier(LEVELS.santa[49], 0).kind, "reindeer");
  assert.equal(closerTier(LEVELS.santa[49], LEVELS.reindeer[49]), null);
  assert.equal(closerTier(LEVELS.santa[43], LEVELS.reindeer[49]).hidden, false);
  assert.equal(closerTier(LEVELS.santa[44], LEVELS.reindeer[49]).hidden, true);
});

test("the Godot wallet mirrors the load percents", async () => {
  const { LOAD_PERCENT } = await import("../web/santa-gym-core.mjs");
  const gd = readFileSync(new URL("../modes/shared/gift_wallet.gd", import.meta.url), "utf8");
  assert.match(gd, new RegExp(`const LOAD_PERCENT := \\[${LOAD_PERCENT.join(", ")}\\]`));
});

test("the Godot wallet mirrors the level and tier tables", async () => {
  const { LEVELS, TIER_START, TIER_PERCENT } = await import("../web/santa-gym-core.mjs");
  const gd = readFileSync(new URL("../modes/shared/gift_wallet.gd", import.meta.url), "utf8");
  for (const kind of ["santa", "reindeer"]) assert.ok(gd.includes(`"${kind}": [${LEVELS[kind].join(", ")}]`), kind);
  assert.ok(gd.includes(`const TIER_START := [${TIER_START.join(", ")}]`));
  assert.ok(gd.includes(`const TIER_PERCENT := [${TIER_PERCENT.join(", ")}]`));
});
