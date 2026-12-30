import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// 놀스토리's /class page depends on these exact words. Change both repositories together.
test("놀클래스 opens the desk only from its own page", async () => {
  const source = await readFile(new URL("../web/desk.mjs", import.meta.url), "utf8");
  for (const word of ["https://story.knolquiz.com", "knol-desk-open", "knol-desk-ready", "knol-desk-draft"])
    assert(source.includes(word), word);
  for (const guard of [/parent === window/, /parent !== top/, /event\.source !== parent/, /event\.origin !== story/])
    assert.match(source, guard);
});
