import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ART_WIDTH, cameraX, stage } from "../js/camera.js";

const rules = JSON.parse(
  readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
).stage;
const makeStage = (width, height, dpr) => stage(width, height, dpr, rules);

// Upright: the rows below the ground line are 29% of the height, but never
// fewer than 104, so the card and the buttons never cover the table.
// Sideways: the 320x180 play area is centered, its ground line the margin
// above the area's bottom. In both, `groundY` is the ground line's own row.
const cases = [
  [
    "iPhone SE upright, Safari's bars showing",
    375,
    553,
    2,
    {
      scale: 4,
      width: 188,
      height: 277,
      cssWidth: 376,
      cssHeight: 554,
      groundY: 173,
      upright: true,
      ox: 0,
      oy: 0,
      w: 188,
      h: 277,
      frame: { x: 0, width: 188 },
    },
  ],
  [
    "iPhone SE upright, full screen",
    375,
    667,
    2,
    {
      scale: 4,
      width: 188,
      height: 334,
      cssWidth: 376,
      cssHeight: 668,
      groundY: 230,
      upright: true,
      ox: 0,
      oy: 0,
      w: 188,
      h: 334,
      frame: { x: 0, width: 188 },
    },
  ],
  [
    "390-point phone upright",
    390,
    844,
    3,
    {
      scale: 6,
      width: 195,
      height: 422,
      cssWidth: 390,
      cssHeight: 844,
      groundY: 300,
      upright: true,
      ox: 0,
      oy: 0,
      w: 195,
      h: 422,
      frame: { x: 0, width: 195 },
    },
  ],
  [
    "iPhone SE sideways",
    667,
    375,
    2,
    {
      scale: 4,
      width: 334,
      height: 188,
      cssWidth: 668,
      cssHeight: 376,
      groundY: 164,
      upright: false,
      ox: 7,
      oy: 4,
      w: 320,
      h: 180,
      frame: { x: 0, width: 334 },
    },
  ],
  [
    "390-point phone sideways",
    844,
    390,
    3,
    {
      scale: 6,
      width: 422,
      height: 195,
      cssWidth: 844,
      cssHeight: 390,
      groundY: 168,
      upright: false,
      ox: 51,
      oy: 8,
      w: 320,
      h: 180,
      frame: { x: 0, width: 422 },
    },
  ],
  [
    "desktop",
    1440,
    900,
    1,
    {
      scale: 4,
      width: 360,
      height: 225,
      cssWidth: 1440,
      cssHeight: 900,
      groundY: 183,
      upright: false,
      ox: 20,
      oy: 23,
      w: 320,
      h: 180,
      frame: { x: 0, width: 360 },
    },
  ],
  [
    "an ultrawide window",
    2560,
    700,
    1,
    {
      scale: 3,
      width: 854,
      height: 234,
      cssWidth: 2562,
      cssHeight: 702,
      groundY: 187,
      upright: false,
      ox: 267,
      oy: 27,
      w: 320,
      h: 180,
      frame: { x: 147, width: 560 },
    },
  ],
];
for (const [name, width, height, dpr, expected] of cases) {
  test(`stage geometry: ${name}`, () => {
    const view = makeStage(width, height, dpr);
    const { worldWidth, css, ...rest } = view;
    assert.equal(worldWidth, 320);
    assert.equal(css, view.scale / dpr, "CSS pixels per game pixel");
    assert.deepEqual(rest, expected);
  });
}

test("the lot is never shown wider than its art, and is centered when capped", () => {
  assert.equal(ART_WIDTH, 560);
  const view = makeStage(2560, 700, 1);
  assert.ok(view.frame.width <= ART_WIDTH);
  assert.equal(view.frame.x, view.width - view.frame.x - view.frame.width);
  // Narrower windows show the whole width.
  assert.deepEqual(makeStage(1440, 900, 1).frame, { x: 0, width: 360 });
  assert.deepEqual(makeStage(390, 844, 3).frame, { x: 0, width: 195 });
});

test("aiming places the platform a third of the way across", () => {
  assert.equal(
    cameraX({ stage: makeStage(375, 667, 2), mode: "aiming", platformX: 40 }),
    -23,
  );
});

test("flight eases toward the fan in whole pixels and never moves left", () => {
  const view = makeStage(375, 667, 2);
  assert.equal(
    cameraX({
      stage: view,
      mode: "flight",
      previous: -23,
      fanX: 230,
      ease: 0.25,
    }),
    17,
  );
  assert.equal(
    cameraX({ stage: view, mode: "flight", previous: 17, fanX: 0, ease: 0.25 }),
    17,
  );
});

test("flight stops with the table centered, however far he flies", () => {
  const view = makeStage(375, 667, 2);
  const stop = 230 - view.width / 2;
  assert.equal(
    cameraX({
      stage: view,
      mode: "flight",
      previous: 100,
      fanX: 400,
      ease: 0.25,
    }),
    stop,
  );
  assert.equal(
    cameraX({
      stage: view,
      mode: "flight",
      previous: stop,
      fanX: 400,
      ease: 0.25,
    }),
    stop,
  );
});

test("after contact the camera eases on until the table and the bank are in view", () => {
  const view = makeStage(375, 667, 2);
  assert.equal(
    cameraX({
      stage: view,
      mode: "contact",
      previous: 17,
      tableX: 230,
      ease: 0.25,
    }),
    55,
  );
  assert.equal(
    cameraX({
      stage: view,
      mode: "contact",
      previous: 262 - view.width / 2,
      tableX: 230,
      ease: 0.25,
    }),
    262 - view.width / 2,
    "at rest with x 262 centered",
  );
});

test("contact can move the camera left", () => {
  assert.equal(
    cameraX({
      stage: makeStage(390, 844, 3),
      mode: "contact",
      previous: 229,
      tableX: 230,
      ease: 0.25,
    }),
    213,
  );
});

test("sideways centers the 320-pixel world without following the fan", () => {
  const view = makeStage(1440, 900, 1);
  assert.equal(
    cameraX({
      stage: view,
      mode: "flight",
      previous: 0,
      fanX: 1000,
      ease: 0.25,
    }),
    -20,
  );
  assert.equal(
    cameraX({ stage: makeStage(2560, 700, 1), mode: "flight" }),
    -267,
  );
});
