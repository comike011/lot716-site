import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { seededRandom, simulateThrow } from "../js/throw.js";

/**
 * The lab's acceptance marks. `rows` are the ladder's ordinary throws, whose
 * break rate, joints and settling must all hold; `breakingRows` are one per
 * scene with the table breaking, where the joints and settling must hold.
 */
export function evaluateMarks(rows, breakingRows) {
  const failures = [];
  const ladder = rows.filter((row) => row.setup === "ladder");
  const centered = ladder.find((row) => row.k === 1);
  if (
    !centered ||
    !Number.isFinite(centered.outcomes.break) ||
    Math.abs((centered.outcomes.break ?? 0) - 0.85) > 0.1 + Number.EPSILON
  ) {
    failures.push("ladder k1.0 break rate is outside 75–95%");
  }
  const finiteRow = (row) =>
    [row.air, row.maxSep, row.slowestSettle, row.unsettled].every(
      Number.isFinite,
    );
  if (!ladder.every(finiteRow))
    failures.push("normal ladder acceptance metrics are not finite");
  if (!breakingRows.every(finiteRow))
    failures.push("breaking ladder acceptance metrics are not finite");
  if (Math.max(...ladder.map((row) => row.air)) > 1)
    failures.push("in-flight joint separation exceeds 1 px");
  if (Math.max(...ladder.map((row) => row.maxSep)) > 3)
    failures.push("post-impact joint separation exceeds 3 px");
  if (ladder.some((row) => row.unsettled > 0 || row.slowestSettle > 10)) {
    failures.push("normal ladder throws did not all settle within 10 s");
  }
  // "ladder-breaking" is the ladder's breaking row; "bus-storm" the bus's in
  // the wind. Each is named in its own failures.
  const scene = (row) =>
    row.setup
      .replace(/-breaking$/, "")
      .replace(/bus-storm/, "bus in the storm");
  for (const row of breakingRows) {
    if (row.air > 1)
      failures.push(
        `breaking ${scene(row)} in-flight joint separation exceeds 1 px`,
      );
    if (row.maxSep > 3)
      failures.push(
        `breaking ${scene(row)} post-impact joint separation exceeds 3 px`,
      );
    if (row.unsettled > 0 || row.slowestSettle > 10) {
      failures.push(
        `breaking ${scene(row)} throws did not all settle within 10 s`,
      );
    }
  }
  return failures;
}

/**
 * One table row: the share of each outcome, and the worst joints and slowest
 * finish across `runs`. A throw is finished when it settles or, sooner, when
 * it sticks in the snowbank.
 */
export function summarize(setup, k, runs, scene = setup) {
  const outcomeCounts = {};
  const partCounts = {};
  for (const run of runs) {
    outcomeCounts[run.result] = (outcomeCounts[run.result] ?? 0) + 1;
    if (run.hit?.part)
      partCounts[run.hit.part] = (partCounts[run.hit.part] ?? 0) + 1;
  }
  const outcomes = Object.fromEntries(
    Object.entries(outcomeCounts).map(([key, count]) => [
      key,
      count / runs.length,
    ]),
  );
  const parts = Object.fromEntries(
    Object.entries(partCounts).map(([key, count]) => [
      key,
      count / runs.length,
    ]),
  );
  const mean = (values) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const hits = runs.filter((run) => run.hit);
  const finished = runs.map((run) => run.plantedAt ?? run.settle);
  const settled = finished.filter((value) => value !== null);
  return {
    setup,
    scene,
    k,
    outcomes,
    parts,
    x: hits.length ? mean(hits.map((run) => run.hit.bodyX)) : null,
    fall: hits.length ? mean(hits.map((run) => -run.hit.velocity.y)) : null,
    air: Math.max(...runs.map((run) => run.air)),
    maxSep: Math.max(...runs.map((run) => run.maxSep)),
    maxLim: Math.max(...runs.map((run) => run.maxLim)),
    slowestSettle:
      settled.length === runs.length ? Math.max(...settled) : Infinity,
    unsettled: finished.filter((value) => value === null).length,
    planted: runs.filter((run) => run.planted).length,
  };
}

const percent = (value) => `${Math.round(value * 100)}%`;
const outcomeText = (outcomes) =>
  !outcomes
    ? "—"
    : ["break", "bounce", "flip", "miss", "none"]
        .filter((key) => outcomes[key] > 0)
        .map((key) => `${key} ${percent(outcomes[key])}`)
        .join(", ") || "—";
const partText = (parts) =>
  !parts
    ? "—"
    : Object.entries(parts)
        .sort((a, b) => b[1] - a[1])
        .map(([part, value]) => `${part} ${percent(value)}`)
        .join(", ") || "—";
const number = (value, digits = 1) =>
  value == null ? "—" : value.toFixed(digits);
const settleText = (value) =>
  Number.isFinite(value) ? value.toFixed(1) : ">10";

function printRows(rows, apple) {
  console.log(
    "| Setup | k | Apple outcomes | Planck outcomes | First parts (Planck / Apple) | x (Planck / Apple) | Fall (Planck / Apple) | Air px | Sep px | Slowest finish s | Unfinished | Stuck |",
  );
  console.log("|---|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|");
  for (const row of rows) {
    const reference = apple[row.scene]?.[String(row.k)];
    console.log(
      `| ${row.setup} | ${row.k.toFixed(2)} | ${outcomeText(reference?.outcomes)} | ${outcomeText(row.outcomes)} | ${partText(row.parts)} / ${partText(reference?.parts)} | ${number(row.x)} / ${number(reference?.x)} | ${number(row.fall)} / ${number(reference?.fall)} | ${number(row.air, 2)} | ${number(row.maxSep, 2)} | ${settleText(row.slowestSettle)} | ${row.unsettled} | ${row.planted} |`,
    );
  }
}

/** Each scene's breaking row: its label, the scene, and whether the wind blows. */
const BREAKING = [
  ["ladder-breaking", "ladder", false],
  ["pickup-breaking", "pickup", false],
  ["bus-breaking", "bus", false],
  ["bus-storm", "bus", true],
];

async function main() {
  const require = createRequire(import.meta.url);
  const planck = require("../vendor/planck/planck.min.js");
  const game = JSON.parse(
    readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
  );
  const config = JSON.parse(
    readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
  );
  const apple = JSON.parse(
    readFileSync(new URL("apple.json", import.meta.url), "utf8"),
  );
  const tuning = game.tuning;
  const sceneById = new Map(game.scenes.map((scene) => [scene.id, scene]));
  /** Where he jumps from in a scene: its height and its vehicle's box. */
  const jumpFrom = (id) => {
    const scene = sceneById.get(id);
    return {
      heightM: scene.heightM,
      solid: scene.vehicle.solid,
      strength: scene.strength,
    };
  };
  for (const [environment, key] of [
    ["SLOP", "linearSlop"],
    ["VELOCITY_ITERATIONS", "velocityIterations"],
    ["POSITION_ITERATIONS", "positionIterations"],
    ["TOUCH_GAP_PX", "touchGapPx"],
    ["HALF_STEPS", "halfSteps"],
    ["LANDING_DAMPING", "landingDamping"],
  ]) {
    if (process.env[environment])
      config[key] = Number(process.env[environment]);
  }
  const count = Number(process.env.N ?? 300);
  if (!Number.isInteger(count) || count < 1)
    throw new Error("N must be a positive integer");
  const started = performance.now();
  // Every row draws from its own stream of random numbers, started the same
  // way, so each row's numbers stand on their own: adding a row, or changing
  // what a throw draws, moves no other row's sample.
  const rows = [];
  for (const id of ["ladder", "pickup", "bus"]) {
    for (const k of [1, 0.92, 1.08]) {
      const random = seededRandom(1);
      const runs = Array.from({ length: count }, () =>
        simulateThrow(planck, {
          tuning,
          config,
          random,
          ...jumpFrom(id),
          k,
          breaking: false,
          slowMotion: false,
          hitPause: false,
        }),
      );
      rows.push(summarize(id, k, runs));
    }
  }
  const breakingRows = BREAKING.map(([setup, id, wind]) => {
    const random = seededRandom(1);
    const gust = tuning.weatherFx.gustPeriodSeconds;
    const runs = Array.from({ length: count }, () =>
      simulateThrow(planck, {
        tuning,
        config,
        random,
        ...jumpFrom(id),
        // In the storm the gusts start anywhere in their cycle, as they would
        // on a real throw; the ideal throw is aimed through their average.
        windMph: wind ? sceneById.get(id).windMph : 0,
        windTime: wind ? random() * gust : 0,
        k: 1,
        breaking: true,
        slowMotion: false,
        hitPause: false,
      }),
    );
    return summarize(setup, 1, runs, id);
  });
  printRows([...rows, ...breakingRows], apple);
  console.log(`\nConfig: ${JSON.stringify(config)}`);
  console.log(
    `Runs: ${count} per row; ${count * (rows.length + breakingRows.length)} throws in ${((performance.now() - started) / 1000).toFixed(1)} s.`,
  );
  const failures = evaluateMarks(rows, breakingRows);
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  if (failures.length === 0) console.log("PASS: every lab mark.");
  process.exitCode = failures.length ? 1 : 0;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  await main();
}
