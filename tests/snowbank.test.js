import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { feetFirst, height, plants, snowbankX } from "../js/rules/snowbank.js";

const { snowbank, grayBox } = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
).tuning;
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test("the snowbank stands just past the table, 84 wide and 24 high", () => {
  assert.equal(snowbankX(grayBox, snowbank), 300);
  assert.equal(snowbank.widthPx, 84);
  assert.equal(snowbank.heightPx, 24);
});

test("the mound is a low dome: full height in the middle, nothing at its edges", () => {
  assert.equal(height(0, snowbank), 24);
  close(height(21, snowbank), 24 * Math.sqrt(0.75));
  close(height(-21, snowbank), 24 * Math.sqrt(0.75));
  assert.equal(height(42, snowbank), 0);
  assert.equal(height(-42, snowbank), 0);
  assert.equal(height(43, snowbank), 0);
  assert.equal(height(-400, snowbank), 0);
  assert.ok(height(10, snowbank) > height(20, snowbank));
});

test("a head in the mound plants him, unless he goes in feet first", () => {
  const middle = snowbankX(grayBox, snowbank);
  // Head down: his head is below the middle of his body.
  assert.equal(
    plants({ x: 300, y: 10 }, { x: 300, y: 20 }, middle, snowbank),
    true,
  );
  assert.equal(
    plants({ x: 280, y: 8 }, { x: 279, y: 18 }, middle, snowbank),
    true,
  );
  // Feet first: his head is more than two pixels above the middle of his body.
  assert.equal(
    plants({ x: 300, y: 15 }, { x: 300, y: 12 }, middle, snowbank),
    false,
  );
  assert.equal(
    plants({ x: 300, y: 40 }, { x: 300, y: 10 }, middle, snowbank),
    false,
  );
  // A head level with his body counts as head first.
  assert.equal(
    plants({ x: 300, y: 12 }, { x: 300, y: 10 }, middle, snowbank),
    true,
  );
});

test("a head above the mound, or outside it, plants nothing", () => {
  const middle = snowbankX(grayBox, snowbank);
  // Three rows of snow are skimmed off the top before a head counts as in it.
  assert.equal(
    plants({ x: 300, y: 20.5 }, { x: 300, y: 30 }, middle, snowbank),
    true,
  );
  assert.equal(
    plants({ x: 300, y: 21.5 }, { x: 300, y: 30 }, middle, snowbank),
    false,
  );
  // Near the edge the mound is low.
  const low = height(40, snowbank);
  assert.ok(low > 7 && low < 8, `height 40 px from the middle: ${low}`);
  assert.equal(
    plants({ x: 340, y: low - 4 }, { x: 340, y: low + 6 }, middle, snowbank),
    true,
  );
  assert.equal(
    plants({ x: 340, y: low - 2 }, { x: 340, y: low + 6 }, middle, snowbank),
    false,
  );
  // Past either edge, even with his head on the ground.
  assert.equal(
    plants({ x: 343, y: 2 }, { x: 343, y: 8 }, middle, snowbank),
    false,
  );
  assert.equal(
    plants({ x: 257, y: 2 }, { x: 257, y: 8 }, middle, snowbank),
    false,
  );
});

test("feet first means his head is higher than the middle of his body", () => {
  assert.equal(feetFirst({ y: 13 }, { y: 10 }), true);
  assert.equal(feetFirst({ y: 12 }, { y: 10 }), false);
  assert.equal(feetFirst({ y: 9 }, { y: 10 }), false);
});
