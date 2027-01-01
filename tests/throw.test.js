import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { CATEGORY, createRagdollWorld } from "../js/ragdoll.js";
import { height, snowbankX } from "../js/rules/snowbank.js";
import { seededRandom, simulateThrow, ThrowSimulation } from "../js/throw.js";

const require = createRequire(import.meta.url);
const planck = require("../vendor/planck/planck.min.js");
const game = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
);
const tuning = game.tuning;
const bankX = snowbankX(tuning.grayBox, tuning.snowbank);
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

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

/** Ticks a throw until `done`, or for ten seconds. */
function run(simulation, done = () => simulation.settle !== null) {
  for (let frame = 0; frame < 600 && !done(); frame += 1) simulation.tick();
  return simulation;
}

/** The vehicle's box in game pixels, from its corners. */
const platformBox = (ragdoll) => {
  const { scale } = config;
  const at = ragdoll.platformBody.getPosition();
  const corners = ragdoll.platformBody.getFixtureList().getShape().m_vertices;
  return {
    left: Math.min(...corners.map((corner) => (corner.x + at.x) * scale)),
    right: Math.max(...corners.map((corner) => (corner.x + at.x) * scale)),
    top: Math.max(...corners.map((corner) => (corner.y + at.y) * scale)),
  };
};

test("the vehicle is solid from the moment of launch", () => {
  const ladder = createRagdollWorld(planck, { tuning, config });
  const defaultBox = platformBox(ladder);
  close(defaultBox.left, 32);
  close(defaultBox.right, 48);
  close(defaultBox.top, 31);
  const bus = createRagdollWorld(planck, {
    tuning,
    config,
    heightM: 3.2,
    solid: [-6, 114],
  });
  const box = platformBox(bus);
  close(box.left, -6);
  close(box.right, 114);
  close(box.top, 54);
  for (const ragdoll of [ladder, bus])
    for (const body of ragdoll.partList)
      assert.ok(
        body.getFixtureList().getFilterMaskBits() & CATEGORY.platform,
        `${body.partName} ignores the vehicle`,
      );
});

test("a weak throw rests on the bus and is a miss in under six seconds", () => {
  const simulation = new ThrowSimulation(planck, {
    ...options,
    seed: 3,
    heightM: 3.2,
    solid: [-6, 114],
  });
  simulation.launch({ x: 40, y: 70 });
  run(simulation, () => simulation.result !== null);
  assert.equal(simulation.result.result, "miss");
  assert.ok(simulation.elapsed < 6, `judged at ${simulation.elapsed} s`);
  assert.ok(simulation.quietTicks >= 20, "he came to rest first");
  const center = simulation.centerOfMass();
  assert.ok(
    center.y > 50,
    `he rests on the bus, not the ground: y ${center.y}`,
  );
  assert.ok(center.x > -6 && center.x < 114, `x ${center.x}`);
});

test("a throw that leaves the lot is a miss past the snowbank, at 362", () => {
  const simulation = new ThrowSimulation(planck, { ...options, seed: 1 });
  simulation.launchIdeal(1.9);
  run(simulation, () => simulation.result !== null);
  assert.equal(simulation.result.result, "miss");
  assert.ok(
    simulation.result.x >= 362 && simulation.result.x < 366,
    `judged at x ${simulation.result.x}`,
  );
});

test("wind carries him farther right while he flies, and stops once he is judged", () => {
  const fx = tuning.weatherFx;
  const calm = new ThrowSimulation(planck, { ...options, seed: 5 });
  const windy = new ThrowSimulation(planck, {
    ...options,
    seed: 5,
    windMph: 6,
    windTime: 0,
  });
  calm.launchIdeal(1);
  windy.launch(calm.lastVelocity);
  const steady = 6 * fx.windAccelPerMph * tuning.physics.pixelsPerMeter;
  // The gust's clock starts at windTime and runs a sixtieth of a second a
  // tick: from zero, the first tick has no gust on it yet.
  windy.tick();
  close(windy.ragdoll.world.getGravity().x * config.scale, steady);
  close(windy.windTime, 1 / 60);
  windy.tick();
  close(
    windy.ragdoll.world.getGravity().x * config.scale,
    steady *
      (1 +
        fx.gustVariation *
          Math.sin((2 * Math.PI * (1 / 60)) / fx.gustPeriodSeconds)),
  );
  assert.equal(calm.ragdoll.world.getGravity().x, 0);
  // The gusts start where the throw says: a quarter period in, at their peak.
  const late = new ThrowSimulation(planck, {
    ...options,
    seed: 5,
    windMph: 6,
    windTime: fx.gustPeriodSeconds / 4,
  });
  late.launch(calm.lastVelocity);
  late.tick();
  close(late.ragdoll.world.getGravity().x * config.scale, steady * 1.3);
  run(calm, () => calm.result !== null);
  run(windy, () => windy.result !== null);
  assert.equal(windy.result.result, calm.result.result);
  assert.ok(
    windy.result.x > calm.result.x + 1,
    `calm ${calm.result.x}, windy ${windy.result.x}`,
  );
  windy.tick();
  assert.equal(windy.ragdoll.world.getGravity().x, 0, "no wind after a hit");
});

test("a seeded throw breaks the table and then plants him head first in the snowbank", () => {
  let simulation = null;
  for (let seed = 1; seed <= 60 && !simulation; seed += 1) {
    const candidate = new ThrowSimulation(planck, {
      ...options,
      seed,
      breaking: true,
    });
    candidate.launchIdeal(1);
    run(candidate, () => candidate.stuck || candidate.settle !== null);
    if (candidate.result?.result === "break" && candidate.stuck)
      simulation = candidate;
  }
  assert.ok(simulation, "no seed in sixty broke the table and then planted");
  const plantedAt = simulation.elapsed;
  run(simulation);
  assert.ok(simulation.settle !== null, "and he is settled");
  assert.ok(simulation.settle <= 10, `settled at ${simulation.settle} s`);
  assert.ok(plantedAt < 8, `planted at ${plantedAt} s`);
  const { x, surface } = simulation.stuck;
  assert.ok(x > 256 && x < 344, `planted at x ${x}`);
  close(surface, Math.round(height(x - bankX, tuning.snowbank)));
  assert.ok(surface > 0, `on the mound, at ${surface}`);
  for (const body of simulation.ragdoll.partList)
    assert.ok(body.isStatic(), `${body.partName} still moves`);
  assert.equal(simulation.result.result, "break", "the break still counts");
});

test("planted before he touches anything is a miss that lands where his head is", () => {
  let simulation = null;
  for (let k = 1.1; k <= 1.7 && !simulation; k += 0.05) {
    const candidate = new ThrowSimulation(planck, { ...options, seed: 1 });
    candidate.launchIdeal(k);
    run(candidate, () => candidate.stuck || candidate.result !== null);
    if (candidate.stuck && candidate.contact === null) simulation = candidate;
  }
  assert.ok(simulation, "no long throw went straight into the snowbank");
  assert.equal(simulation.result.result, "miss");
  assert.equal(simulation.contact, null, "nothing was touched on the way");
  close(simulation.landingX, simulation.stuck.x);
  assert.equal(simulation.result.x, simulation.landingX);
  for (const body of simulation.ragdoll.partList)
    assert.ok(body.isStatic(), `${body.partName} still moves`);
});

test("the page reads launch, hit, resume and the first ground touch from one list", () => {
  let seed = 0;
  let trial = null;
  do {
    seed += 1;
    trial = new ThrowSimulation(planck, {
      ...options,
      seed,
      breaking: true,
      hitPause: true,
    });
    trial.launchIdeal(1);
    run(trial);
  } while (!(trial.result?.result === "break" && !trial.stuck) && seed < 60);
  assert.ok(seed < 60, "no seed broke the table and stayed out of the bank");

  const simulation = new ThrowSimulation(planck, {
    ...options,
    seed,
    breaking: true,
    hitPause: true,
  });
  assert.deepEqual(simulation.events, []);
  simulation.launchIdeal(1);
  assert.deepEqual(simulation.events, [{ type: "launch" }]);
  simulation.events.length = 0;
  const hitAt = run(simulation, () => simulation.result !== null).elapsed;
  assert.equal(simulation.events.length, 1, JSON.stringify(simulation.events));
  const [hit] = simulation.events;
  assert.equal(hit.type, "hit");
  assert.equal(hit.verdict, "break");
  assert.ok(hit.point.x > 208 && hit.point.x < 252, `at x ${hit.point.x}`);
  assert.ok(hit.velocity.y < -100, `falling at ${hit.velocity.y} px/s`);

  // Frozen for the hit pause, then it resumes; nothing moves until then.
  simulation.events.length = 0;
  const frozen = simulation.centerOfMass();
  simulation.tick();
  simulation.tick();
  assert.deepEqual(simulation.events, []);
  assert.deepEqual(simulation.centerOfMass(), frozen);
  run(simulation, () => simulation.events.length > 0);
  assert.deepEqual(simulation.events, [{ type: "resume" }]);
  assert.ok(simulation.elapsed - hitAt <= 0.0841 + 1e-9, "five ticks, no more");

  // The snow puffs once, where he first touches the ground.
  simulation.events.length = 0;
  run(simulation, () => simulation.events.length > 0);
  const [puff] = simulation.events;
  assert.equal(puff?.type, "puff");
  assert.ok(Math.abs(puff.point.y) < 3, `at y ${puff.point.y}`);
  run(simulation);
  assert.equal(
    simulation.events.filter((event) => event.type === "puff").length,
    1,
  );
});

test("the hit says how hard it was, and whether it came down on the table", () => {
  let seed = 0;
  let onTable = null;
  do {
    seed += 1;
    onTable = new ThrowSimulation(planck, { ...options, seed, breaking: true });
    onTable.launchIdeal(1);
    run(onTable);
  } while (
    !(onTable.result?.result === "break" && !onTable.stuck) &&
    seed < 60
  );
  assert.ok(seed < 60, "no seed broke the table and stayed out of the bank");
  const hit = onTable.events.find((event) => event.type === "hit");
  assert.equal(hit.onTable, true);
  assert.ok(hit.force >= 100, `force ${hit.force}`);
  assert.equal(hit.force, onTable.result.force);

  // Thrown backwards off the ladder, he comes down on the ground: no table.
  const ground = new ThrowSimulation(planck, { ...options, seed: 1 });
  ground.launch({ x: -60, y: 20 });
  run(ground);
  const miss = ground.events.find((event) => event.type === "hit");
  assert.equal(miss?.verdict, "miss");
  assert.equal(miss.onTable, false);
  assert.equal(typeof miss.force, "number");
});
