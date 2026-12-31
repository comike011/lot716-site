import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { advanceFrame } from "../js/main.js";

const rules = JSON.parse(
  readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
).clock;
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test("a display frame within twenty percent of 60 Hz is exactly one tick", () => {
  for (const delta of [(1 / 60) * 0.8, 1 / 60, (1 / 60) * 1.2]) {
    assert.deepEqual(advanceFrame(delta, 0, rules), {
      ticks: 1,
      accumulator: 0,
    });
  }
});

test("ordinary slow frames retain a partial tick for the next frame", () => {
  const result = advanceFrame(0.025, 0, rules);
  assert.equal(result.ticks, 1);
  close(result.accumulator, 0.025 - 1 / 60);
  const next = advanceFrame(0, result.accumulator, rules);
  assert.equal(next.ticks, 0);
  close(next.accumulator, result.accumulator);
});

test("a near-60 Hz frame preserves a partial tick from the prior frame", () => {
  const slow = advanceFrame(0.025, 0, rules);
  const next = advanceFrame(1 / 60, slow.accumulator, rules);
  assert.equal(next.ticks, 1);
  close(next.accumulator, slow.accumulator);
});

test("a long frame runs at most three ticks and drops the remaining backlog", () => {
  assert.deepEqual(advanceFrame(0.1, 0, rules), { ticks: 3, accumulator: 0 });
  assert.deepEqual(advanceFrame(0.05, 0, rules), { ticks: 3, accumulator: 0 });
});
