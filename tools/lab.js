import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { seededRandom, simulateThrow } from "../js/throw.js";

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
  if (breakingRows.some((row) => row.air > 1))
    failures.push("breaking in-flight joint separation exceeds 1 px");
  if (breakingRows.some((row) => row.maxSep > 3))
    failures.push("breaking post-impact joint separation exceeds 3 px");
  if (breakingRows.some((row) => row.unsettled > 0 || row.slowestSettle > 10)) {
    failures.push("breaking ladder throws did not all settle within 10 s");
  }
  return failures;
}

export function summarize(setup, k, runs) {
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
  const settled = runs
    .map((run) => run.settle)
    .filter((value) => value !== null);
  return {
    setup,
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
    unsettled: runs.filter((run) => run.settle === null).length,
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
    "| Setup | k | Apple outcomes | Planck outcomes | First parts (Planck / Apple) | x (Planck / Apple) | Fall (Planck / Apple) | Air px | Sep px | Slowest settle s | Unsettled |",
  );
  console.log("|---|---:|---|---|---|---:|---:|---:|---:|---:|---:|");
  for (const row of rows) {
    const reference = apple[row.setup]?.[String(row.k)];
    console.log(
      `| ${row.setup} | ${row.k.toFixed(2)} | ${outcomeText(reference?.outcomes)} | ${outcomeText(row.outcomes)} | ${partText(row.parts)} / ${partText(reference?.parts)} | ${number(row.x)} / ${number(reference?.x)} | ${number(row.fall)} / ${number(reference?.fall)} | ${number(row.air, 2)} | ${number(row.maxSep, 2)} | ${settleText(row.slowestSettle)} | ${row.unsettled} |`,
    );
  }
}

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
  const random = seededRandom(1);
  const rows = [];
  for (const [setup, heightM] of [
    ["ladder", 1.8],
    ["pickup", 2.2],
    ["bus", 3.2],
  ]) {
    for (const k of [1, 0.92, 1.08]) {
      const runs = Array.from({ length: count }, () =>
        simulateThrow(planck, {
          tuning: game.tuning,
          config,
          random,
          heightM,
          k,
          breaking: false,
          slowMotion: false,
          hitPause: false,
        }),
      );
      rows.push(summarize(setup, k, runs));
    }
  }
  const breakingRandom = seededRandom(1);
  const breakingRuns = Array.from({ length: count }, () =>
    simulateThrow(planck, {
      tuning: game.tuning,
      config,
      random: breakingRandom,
      heightM: 1.8,
      k: 1,
      breaking: true,
      slowMotion: false,
      hitPause: false,
    }),
  );
  const breakingRow = summarize("ladder-breaking", 1, breakingRuns);
  printRows([...rows, breakingRow], apple);
  console.log(`\nConfig: ${JSON.stringify(config)}`);
  console.log(
    `Runs: ${count} per row; ${count * 10} throws in ${((performance.now() - started) / 1000).toFixed(1)} s.`,
  );
  const failures = evaluateMarks(rows, [breakingRow]);
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  if (failures.length === 0) console.log("PASS: every ladder lab mark.");
  process.exitCode = failures.length ? 1 : 0;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  await main();
}
