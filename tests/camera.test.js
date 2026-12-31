import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cameraX, stage } from "../js/camera.js";

const rules = JSON.parse(
  readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
).stage;
const makeStage = (width, height, dpr) => stage(width, height, dpr, rules);

const cases = [
  [
    "iPhone SE upright",
    375,
    667,
    2,
    {
      scale: 4,
      width: 188,
      height: 334,
      cssWidth: 376,
      cssHeight: 668,
      groundY: 97,
      worldWidth: 320,
      upright: true,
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
      groundY: 122,
      worldWidth: 320,
      upright: true,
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
      groundY: 24,
      worldWidth: 320,
      upright: false,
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
      groundY: 28,
      worldWidth: 320,
      upright: false,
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
      groundY: 43,
      worldWidth: 320,
      upright: false,
    },
  ],
];
for (const [name, width, height, dpr, expected] of cases) {
  test(`stage geometry: ${name}`, () =>
    assert.deepEqual(makeStage(width, height, dpr), expected));
}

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

test("contact eases toward a centered table", () => {
  assert.equal(
    cameraX({
      stage: makeStage(375, 667, 2),
      mode: "contact",
      previous: 17,
      tableX: 230,
      ease: 0.25,
    }),
    47,
  );
});

test("contact can move the camera left to center the table", () => {
  assert.equal(
    cameraX({
      stage: makeStage(390, 844, 3),
      mode: "contact",
      previous: 229,
      tableX: 230,
      ease: 0.25,
    }),
    205,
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
});
