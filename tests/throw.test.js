import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { CATEGORY, createRagdollWorld } from "../js/ragdoll.js";
import { seededRandom, simulateThrow, ThrowSimulation } from "../js/throw.js";

const require = createRequire(import.meta.url);
const planck = require("../vendor/planck/planck.min.js");
const tuning = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
).tuning;
const config = JSON.parse(
  readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
);
const options = {
  tuning,
  config,
  breaking: false,
  slowMotion: false,
  hitPause: false,
};

test("random launches repeat exactly for the same seed", () => {
  const first = simulateThrow(planck, { ...options, seed: 7, k: 1 });
  const again = simulateThrow(planck, { ...options, seed: 7, k: 1 });
  assert.equal(first.result, again.result);
  assert.deepEqual(first.hit, again.hit);
  assert.deepEqual(
    first.simulation.centerOfMass(),
    again.simulation.centerOfMass(),
  );
  const a = seededRandom(12),
    b = seededRandom(12);
  const sequence = Array.from({ length: 8 }, () => a());
  assert.deepEqual(
    sequence,
    Array.from({ length: 8 }, () => b()),
  );
  assert.ok(sequence.every((value) => value >= 0 && value < 1));
});

test("seeded ideal launches break, bounce, flip and miss", () => {
  const centeredRandom = seededRandom(1);
  const centered = Array.from(
    { length: 12 },
    () =>
      simulateThrow(planck, { ...options, random: centeredRandom, k: 1 })
        .result,
  );
  assert.ok(centered.includes("break"), `no break in ${centered}`);
  assert.ok(centered.includes("bounce"), `no bounce in ${centered}`);
  const shortRandom = seededRandom(1);
  const short = Array.from(
    { length: 4 },
    () =>
      simulateThrow(planck, { ...options, random: shortRandom, k: 0.92 })
        .result,
  );
  assert.ok(short.includes("flip"), `no flip in ${short}`);
  const miss = simulateThrow(planck, {
    ...options,
    seed: 1,
    velocity: { x: -100, y: 0 },
  });
  assert.equal(miss.result, "miss");
});

test("breaking carries the fan through and creates two halves and four sticks", () => {
  let seed = 1;
  while (simulateThrow(planck, { ...options, seed, k: 1 }).result !== "break")
    seed += 1;
  const simulation = new ThrowSimulation(planck, {
    ...options,
    seed,
    breaking: true,
  });
  simulation.launchIdeal(1);
  for (let frame = 0; frame < 600 && !simulation.result; frame += 1)
    simulation.tick();
  assert.equal(simulation.result.result, "break");
  assert.equal(simulation.ragdoll.debris.length, 6);
  assert.deepEqual(
    simulation.ragdoll.debris.map((piece) => piece.kind).sort(),
    [
      "tableLeft",
      "tableRight",
      "tableStick",
      "tableStick",
      "tableStick",
      "tableStick",
    ],
  );
  assert.equal(simulation.ragdoll.tableBody, null);
  for (const piece of simulation.ragdoll.debris) {
    const mass = { mass: 0, center: planck.Vec2(0, 0), I: 0 };
    piece.body.getMassData(mass);
    const centerInertia =
      mass.I -
      mass.mass *
        (mass.center.x * mass.center.x + mass.center.y * mass.center.y);
    assert.ok(
      centerInertia >= config.inertiaFloor,
      `${piece.kind} center-of-mass inertia ${centerInertia}`,
    );
  }
  const velocity = simulation.ragdoll.meanVelocity();
  assert.ok(Number.isFinite(velocity.x) && Number.isFinite(velocity.y));
});

test("a flip replaces the table with one rotating whole-table body", () => {
  let seed = 1;
  while (simulateThrow(planck, { ...options, seed, k: 0.92 }).result !== "flip")
    seed += 1;
  const simulation = new ThrowSimulation(planck, {
    ...options,
    seed,
    k: 0.92,
    breaking: true,
  });
  simulation.launchIdeal(0.92);
  for (let frame = 0; frame < 600 && !simulation.result; frame += 1)
    simulation.tick();
  assert.equal(simulation.result.result, "flip");
  assert.equal(simulation.ragdoll.debris.length, 1);
  assert.equal(simulation.ragdoll.debris[0].kind, "tableWhole");
});

test("hit-stop freezes every physics substep for the full timer", () => {
  const simulation = new ThrowSimulation(planck, {
    ...options,
    seed: 1,
    hitPause: true,
  });
  simulation.launchIdeal(1);
  for (let frame = 0; frame < 600 && !simulation.result; frame += 1)
    simulation.tick();
  assert.equal(simulation.result.result, "break");
  assert.ok(simulation.hitstopRemaining > 0);
  const center = simulation.centerOfMass();
  for (let frame = 0; frame < 5; frame += 1) simulation.tick();
  assert.deepEqual(simulation.centerOfMass(), center);
});

test("two half steps preserve the verdict while reducing impact joint stretch", () => {
  const tuned = { ...config, linearSlop: 0.0005, halfSteps: false };
  const full = simulateThrow(planck, {
    ...options,
    config: tuned,
    seed: 7,
    k: 1.08,
    maxFrames: 150,
  });
  const half = simulateThrow(planck, {
    ...options,
    config: { ...tuned, halfSteps: true },
    seed: 7,
    k: 1.08,
    maxFrames: 150,
  });
  assert.equal(half.result, full.result);
  assert.ok(
    half.maxSep < full.maxSep,
    `half ${half.maxSep} did not improve on full ${full.maxSep}`,
  );
});

test("raising damping one second after landing settles previously twitching throws", () => {
  const tuned = { ...config, linearSlop: 0.0005, halfSteps: true };
  const batch = (landingDamping) => {
    const random = seededRandom(1);
    const settings = {
      ...options,
      config: { ...tuned, landingDamping },
      random,
    };
    for (let index = 0; index < 30; index += 1)
      simulateThrow(planck, { ...settings, k: 1 });
    return Array.from({ length: 30 }, () =>
      simulateThrow(planck, { ...settings, k: 0.92 }),
    );
  };
  const baseline = batch(undefined);
  const damped = batch(1);
  assert.ok(
    baseline.some((run) => run.settle === null),
    "fixture no longer contains a twitching throw",
  );
  assert.ok(
    damped.every((run) => run.settle !== null),
    "landing damping left a throw unsettled",
  );
});

test("launch floors every part rotational inertia at the SpriteKit value", () => {
  const ragdoll = createRagdollWorld(planck, { tuning, config });
  ragdoll.launch({ x: 100, y: 100 }, seededRandom(1));
  for (const body of ragdoll.partList) {
    const mass = { mass: 0, center: planck.Vec2(0, 0), I: 0 };
    body.getMassData(mass);
    assert.ok(
      mass.I >= config.inertiaFloor,
      `${body.partName} inertia ${mass.I}`,
    );
  }
});

test("the ladder filter turns on once every fan part clears its bounds", () => {
  const simulation = new ThrowSimulation(planck, { ...options, seed: 1 });
  const platformMask = CATEGORY.platform;
  assert.equal(simulation.ragdoll.ladderEnabled, false);
  for (const body of simulation.ragdoll.partList) {
    assert.equal(body.getFixtureList().getFilterMaskBits() & platformMask, 0);
  }
  simulation.launch({ x: 100, y: 50 });
  for (let frame = 0; frame < 30; frame += 1) simulation.tick();
  assert.equal(simulation.ragdoll.ladderEnabled, true);
  for (const body of simulation.ragdoll.partList) {
    assert.ok(body.getFixtureList().getFilterMaskBits() & platformMask);
  }
});
