import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bodyFactorKey, tiltDeg } from "../js/rules/landing.js";

const rules = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
).tuning.ragdoll;
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 0.001, `${actual} != ${expected}`);

test("limbs and head use the landing table", () => {
  assert.equal(bodyFactorKey("leg", 90, rules), "feet");
  assert.equal(bodyFactorKey("arm", 0, rules), "elbow");
  assert.equal(bodyFactorKey("head", 90, rules), "side");
});

test("a flat torso is back and a tipped torso is side", () => {
  assert.equal(bodyFactorKey("torso", 90, rules), "back");
  assert.equal(bodyFactorKey("torso", 55, rules), "back");
  assert.equal(bodyFactorKey("torso", 54.9, rules), "side");
  assert.equal(bodyFactorKey("torso", 0, rules), "side");
});

test("tilt ignores which way the torso leans", () => {
  close(tiltDeg(0), 0);
  close(tiltDeg(Math.PI / 2), 90);
  close(tiltDeg(-Math.PI / 2), 90);
  close(tiltDeg(Math.PI), 0);
  close(tiltDeg(Math.PI / 4), 45);
});

test("every shipped landing key has a body factor", () => {
  const tuning = JSON.parse(
    readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
  ).tuning;
  for (const key of [...Object.values(rules.partLanding), "back", "side"]) {
    assert.ok(tuning.bodyFactor[key] != null, `no bodyFactor for ${key}`);
  }
});
