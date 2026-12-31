import assert from "node:assert/strict";
import test from "node:test";
import { broke, judge, wobble } from "../js/rules/judge.js";

const bands = [
  { fromCenter: 0, factor: 1 },
  { fromCenter: 0.3, factor: 1.6 },
  { fromCenter: 0.6, factor: 3 },
  { fromCenter: 0.9, result: "flip" },
];
const verdict = (speed, { body = 1, strength = 100, at } = {}) =>
  judge({
    fallSpeed: speed,
    bodyFactor: body,
    strength,
    fromCenter: at,
    bands,
    forcePerMps: 10,
  });

test("a center hit at exactly table strength breaks", () => {
  assert.deepEqual(verdict(10, { at: 0 }), {
    result: "break",
    force: 100,
    needed: 100,
  });
});

test("a center hit just short bounces", () => {
  const result = verdict(9.9, { at: 0.1 });
  assert.equal(result.result, "bounce");
  assert.equal(result.needed, 100);
});

test("halfway out needs sixty percent more force", () => {
  assert.equal(verdict(15.9, { at: 0.3 }).result, "bounce");
  assert.deepEqual(verdict(16, { at: 0.45 }), {
    result: "break",
    force: 160,
    needed: 160,
  });
});

test("over the legs needs triple force", () => {
  assert.equal(verdict(29.9, { at: 0.6 }).result, "bounce");
  assert.equal(verdict(30, { at: 0.89 }).needed, 300);
});

test("the outer edge flips and beyond the table misses", () => {
  assert.deepEqual(verdict(100, { at: 0.9 }), {
    result: "flip",
    force: 1000,
    needed: null,
  });
  assert.equal(verdict(100, { at: 1 }).result, "flip");
  assert.equal(verdict(100, { at: 1.01 }).result, "miss");
});

test("the left side counts the same as the right", () => {
  assert.deepEqual(verdict(12, { at: -0.4 }), verdict(12, { at: 0.4 }));
});

test("body factor scales force", () => {
  assert.equal(verdict(20, { at: 0 }).result, "break");
  assert.deepEqual(verdict(20, { body: 0.4, at: 0 }), {
    result: "bounce",
    force: 80,
    needed: 100,
  });
});

test("stronger tables need more force", () => {
  assert.equal(verdict(15, { at: 0 }).result, "break");
  assert.deepEqual(verdict(15, { strength: 180, at: 0 }), {
    result: "bounce",
    force: 150,
    needed: 180,
  });
});

test("spot band order in the file does not matter", () => {
  const shuffled = judge({
    fallSpeed: 16,
    bodyFactor: 1,
    strength: 100,
    fromCenter: 0.4,
    bands: [...bands].reverse(),
    forcePerMps: 10,
  });
  assert.deepEqual(shuffled, verdict(16, { at: 0.4 }));
});

test("a wobbly table collapses only on a near miss", () => {
  const miss = { result: "miss", force: 40, needed: null };
  assert.deepEqual(wobble(miss, 5, 14), {
    result: "collapse",
    force: 40,
    needed: null,
  });
  assert.deepEqual(wobble(miss, 30, 14), miss);
  const bounce = { result: "bounce", force: 40, needed: 100 };
  assert.deepEqual(wobble(bounce, 0, 14), bounce);
  assert.ok(broke("collapse") && broke("break") && !broke("bounce"));
});
