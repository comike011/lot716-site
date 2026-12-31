import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { launchVelocity, aimPreview } from "../js/rules/aim.js";

const tuning = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
).tuning;
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test("a 60-pixel pull launches at full power", () => {
  assert.deepEqual(launchVelocity({ x: 60, y: 40 }, { x: 0, y: 40 }, tuning), {
    x: 229.5,
    y: 0,
  });
});

test("a 30-pixel pull launches at half power", () => {
  assert.deepEqual(launchVelocity({ x: 30, y: 40 }, { x: 0, y: 40 }, tuning), {
    x: 114.75,
    y: 0,
  });
});

test("the fan flies opposite the drag", () => {
  const velocity = launchVelocity({ x: 0, y: 0 }, { x: 30, y: -40 }, tuning);
  close(velocity.x, -114.75);
  close(velocity.y, 153);
});

test("drags beyond 60 pixels remain capped and no drag means no launch", () => {
  assert.deepEqual(launchVelocity({ x: 120, y: 0 }, { x: 0, y: 0 }, tuning), {
    x: 229.5,
    y: 0,
  });
  assert.deepEqual(launchVelocity({ x: 4, y: 4 }, { x: 4, y: 4 }, tuning), {
    x: 0,
    y: 0,
  });
});

test("the twelve preview dots follow the first fraction of the ground arc", () => {
  const dots = aimPreview(
    { x: 0, y: 60 },
    { x: 0, y: 0 },
    {
      gravity: 100,
      groundY: 0,
      fraction: 0.5,
      count: 12,
    },
  );
  assert.equal(dots.length, 12);
  assert.deepEqual(dots.at(-1), { x: 0.5, y: 45.5 });
});
