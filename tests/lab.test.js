import assert from "node:assert/strict";
import test from "node:test";
import * as lab from "../tools/lab.js";

const { evaluateMarks } = lab;

const good = {
  setup: "ladder",
  k: 1,
  outcomes: { break: 0.85 },
  air: 1,
  maxSep: 3,
  slowestSettle: 10,
  unsettled: 0,
};
const goodBreaking = {
  ...good,
  setup: "ladder-breaking",
  outcomes: { break: 1 },
};

test("the lab accepts values exactly on every published boundary", () => {
  assert.deepEqual(evaluateMarks([good], [goodBreaking]), []);
  assert.deepEqual(
    evaluateMarks([{ ...good, outcomes: { break: 0.75 } }], [goodBreaking]),
    [],
  );
  assert.deepEqual(
    evaluateMarks([{ ...good, outcomes: { break: 0.95 } }], [goodBreaking]),
    [],
  );
});

test("the lab rejects a missed break band or stretched joints", () => {
  const failures = evaluateMarks(
    [{ ...good, outcomes: { break: 0.749 }, air: 1.01, maxSep: 3.01 }],
    [goodBreaking],
  );
  assert.equal(failures.length, 3);
  assert.match(failures[0], /break rate/);
  assert.match(failures[1], /in-flight joint/);
  assert.match(failures[2], /post-impact joint/);
});

test("the lab rejects twitching throws in normal and breaking runs", () => {
  const failures = evaluateMarks(
    [{ ...good, slowestSettle: 10.01, unsettled: 1 }],
    [{ ...goodBreaking, unsettled: 2 }],
  );
  assert.equal(failures.length, 2);
  assert.match(failures[0], /normal ladder/);
  assert.match(failures[1], /breaking ladder/);
});

test("integer throw counts produce exact inclusive break-rate boundaries", () => {
  for (const [count, breaks] of [
    [300, 225],
    [20, 19],
  ]) {
    const runs = Array.from({ length: count }, (_, index) => ({
      result: index < breaks ? "break" : "bounce",
      hit: null,
      air: 0,
      maxSep: 0,
      maxLim: 0,
      settle: 1,
    }));
    const row = lab.summarize("ladder", 1, runs);
    assert.equal(row.outcomes.break, breaks / count);
    assert.deepEqual(evaluateMarks([row], [goodBreaking]), []);
  }
});

test("nonfinite acceptance metrics can never produce a clean lab pass", () => {
  const rows = [
    { ...good, outcomes: { break: NaN } },
    { ...good, air: NaN },
    { ...good, maxSep: NaN },
    { ...good, slowestSettle: NaN },
    { ...good, unsettled: NaN },
  ];
  for (const row of rows) {
    assert.ok(
      evaluateMarks([row], [goodBreaking]).length > 0,
      JSON.stringify(row),
    );
  }
  assert.ok(evaluateMarks([good], [{ ...goodBreaking, air: NaN }]).length > 0);
});

test("pickup and bus rows are informational, not acceptance marks", () => {
  const informational = {
    ...good,
    setup: "pickup",
    air: 99,
    maxSep: 99,
    unsettled: 99,
  };
  assert.deepEqual(evaluateMarks([good, informational], [goodBreaking]), []);
});

test("the breaking rows of every scene carry the joint and settling marks", () => {
  const pickup = { ...good, setup: "pickup-breaking" };
  const bus = { ...good, setup: "bus-breaking" };
  const storm = { ...good, setup: "bus-storm" };
  assert.deepEqual(
    evaluateMarks([good], [goodBreaking, pickup, bus, storm]),
    [],
  );
  const failures = evaluateMarks(
    [good],
    [
      pickup,
      { ...bus, air: 1.5 },
      { ...storm, maxSep: 3.5, slowestSettle: 11 },
    ],
  );
  assert.equal(failures.length, 3);
  assert.match(failures[0], /breaking bus in-flight joint/);
  assert.match(failures[1], /breaking bus in the storm post-impact joint/);
  assert.match(
    failures[2],
    /breaking bus in the storm throws did not all settle/,
  );
  assert.ok(
    evaluateMarks([good], [{ ...storm, air: NaN }]).length > 0,
    "a storm row with no numbers cannot pass",
  );
});

test("a throw that stuck in the snowbank finished when it stuck", () => {
  const runs = [
    {
      result: "miss",
      hit: null,
      air: 0,
      maxSep: 0,
      maxLim: 0,
      settle: 10.6,
      plantedAt: 9.4,
      planted: true,
    },
    {
      result: "break",
      hit: null,
      air: 0,
      maxSep: 0,
      maxLim: 0,
      settle: 3,
      plantedAt: null,
      planted: false,
    },
  ];
  const row = lab.summarize("ladder-breaking", 1, runs, "ladder");
  assert.equal(row.slowestSettle, 9.4);
  assert.equal(row.planted, 1);
  assert.equal(row.scene, "ladder");
});
