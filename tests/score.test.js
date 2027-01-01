// Every case in the game's ScoreTests.swift, on the same numbers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { card, grouped } from "../js/rules/score.js";

const rules = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
).tuning.score;
const verdict = (result, force, needed) => ({ result, force, needed });
const throwOf = (results, extra = {}) =>
  card({
    results,
    distanceM: 0,
    wingPoints: 0,
    combo: false,
    multiplier: 1,
    rules,
    ...extra,
  });

test("the exported rules are the ones the game's tests run on", () => {
  assert.deepEqual(rules, {
    breakBonus: 500,
    forcePoints: 2,
    bounce: 150,
    flip: 100,
    snowbank: 50,
    combo: 500,
    distancePerM: 10,
  });
});

test("a break pays the bonus plus force times conditions", () => {
  const scored = throwOf([verdict("break", 120, 100)], {
    distanceM: 11,
    multiplier: 2,
  });
  assert.deepEqual(scored.lines, [{ key: "break", count: 1, points: 740 }]);
  assert.equal(scored.total, 1480);
});

test("a bounce pays the bounce and the distance", () => {
  const scored = throwOf([verdict("bounce", 112, 180)], {
    distanceM: 11,
    wingPoints: 100,
    multiplier: 1.5,
  });
  assert.deepEqual(
    scored.lines.map((line) => line.key),
    ["bounce", "distance", "wings"],
  );
  assert.equal(scored.total, Math.round((150 + 110 + 100) * 1.5));
});

test("a miss pays the snowbank only when stuck in it", () => {
  const miss = [verdict("miss", 0, null)];
  const stuck = throwOf(miss, { distanceM: 14, snowbank: true });
  assert.deepEqual(stuck.lines, [
    { key: "snowbank", count: 1, points: 50 },
    { key: "distance", count: 1, points: 140 },
  ]);
  const plain = throwOf(miss, { distanceM: 14 });
  assert.deepEqual(plain.lines, [{ key: "distance", count: 1, points: 140 }]);
});

test("a break that ends in the snowbank pays both", () => {
  const scored = throwOf([verdict("break", 100, 100)], {
    distanceM: 14,
    snowbank: true,
  });
  assert.deepEqual(scored.lines, [
    { key: "break", count: 1, points: 700 },
    { key: "snowbank", count: 1, points: 50 },
  ]);
});

test("a double stack combo adds up", () => {
  const breaks = [verdict("break", 150, 100), verdict("break", 100, 100)];
  const scored = throwOf(breaks, {
    distanceM: 11,
    wingPoints: 250,
    combo: true,
  });
  assert.deepEqual(scored.lines[0], {
    key: "break",
    count: 2,
    points: 800 + 700,
  });
  assert.deepEqual(scored.lines.at(-1), {
    key: "combo",
    count: 1,
    points: 500,
  });
  assert.equal(scored.total, 1500 + 250 + 500);
});

test("a flip pays its little, a knocked-over table pays as a break", () => {
  assert.deepEqual(throwOf([verdict("flip", 150, 100)]).lines, [
    { key: "flip", count: 1, points: 100 },
  ]);
  const knocked = throwOf([verdict("collapse", 90, null)], {
    distanceM: 9,
    snowbank: true,
  });
  assert.deepEqual(
    knocked.lines.map((line) => line.key),
    ["break", "snowbank"],
    "no distance once the table is down",
  );
});

test("nothing that pays nothing is on the card", () => {
  assert.deepEqual(
    throwOf([verdict("miss", 0, null)], { distanceM: -3 }).lines,
    [],
    "a throw that never left the vehicle",
  );
  assert.deepEqual(throwOf([]).lines, []);
  assert.equal(throwOf([]).total, 0);
});

test("thousands get commas", () => {
  assert.equal(grouped(7), "7");
  assert.equal(grouped(1090), "1,090");
  assert.equal(grouped(2450000), "2,450,000");
});
