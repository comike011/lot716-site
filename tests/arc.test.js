import assert from "node:assert/strict";
import test from "node:test";
import { idealArc, pointAt } from "../js/rules/arc.js";

const arc = (wind, rise = 30) =>
  idealArc({
    startX: 40,
    startY: 60,
    targetX: 230,
    targetY: 36,
    apexRise: rise,
    gravity: 117.6,
    wind,
  });
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 0.001, `${actual} != ${expected}`);

for (const wind of [0, 15, -15]) {
  test(`the ideal arc lands on the target with wind ${wind}`, () => {
    const result = arc(wind);
    const end = pointAt(result, result.flightTime);
    close(end.x, 230);
    close(end.y, 36);
  });
}

test("the ideal arc peaks at the requested rise", () => {
  const result = arc(0);
  close(pointAt(result, result.velocityY / result.gravity).y, 90);
});

test("a headwind needs more launch speed and a tailwind less", () => {
  assert.ok(arc(-15).velocityX > arc(0).velocityX);
  assert.ok(arc(15).velocityX < arc(0).velocityX);
});

test("there is no arc when its apex is below the target", () => {
  assert.equal(
    idealArc({
      startX: 0,
      startY: 0,
      targetX: 100,
      targetY: 50,
      apexRise: 10,
      gravity: 100,
      wind: 0,
    }),
    null,
  );
});
