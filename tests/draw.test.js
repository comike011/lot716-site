import assert from "node:assert/strict";
import test from "node:test";
import { debrisFrame, rotatePixels } from "../js/draw.js";

const red = [255, 0, 0, 255],
  green = [0, 255, 0, 255],
  blue = [0, 0, 255, 255],
  white = [255, 255, 255, 255];

test("nearest-pixel rotation preserves the exact sprite at angle zero", () => {
  const source = Uint8ClampedArray.from([...red, ...green, ...blue, ...white]);
  const rotated = rotatePixels(source, 2, 2, 0);
  assert.equal(rotated.width, 2);
  assert.equal(rotated.height, 2);
  assert.deepEqual(rotated.data, source);
});

test("a quarter turn maps pixel centers without interpolation", () => {
  const source = Uint8ClampedArray.from([...red, ...green, ...blue, ...white]);
  const rotated = rotatePixels(source, 2, 2, Math.PI / 2);
  assert.deepEqual(
    rotated.data,
    Uint8ClampedArray.from([...green, ...white, ...red, ...blue]),
  );
  for (let index = 3; index < rotated.data.length; index += 4) {
    assert.ok(rotated.data[index] === 0 || rotated.data[index] === 255);
  }
});

test("debris snaps to the nearest of sixteen frames and wraps", () => {
  assert.equal(debrisFrame(0), 0);
  assert.equal(debrisFrame(Math.PI / 16), 1);
  assert.equal(debrisFrame(-Math.PI / 16), 0);
  assert.equal(debrisFrame(-Math.PI / 8), 15);
  assert.equal(debrisFrame(Math.PI * 2 + Math.PI / 4), 2);
});
