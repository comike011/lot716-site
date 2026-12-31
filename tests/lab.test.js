import assert from "node:assert/strict";
import test from "node:test";
import { evaluateMarks } from "../tools/lab.js";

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
