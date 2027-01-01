// The flow: title, three throws, the ending, and what each is worth.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { Game, LOCK_SECONDS } from "../js/game.js";
import { seededRandom } from "../js/throw.js";

const require = createRequire(import.meta.url);
const planck = require("../vendor/planck/planck.min.js");
const exported = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
);
const config = JSON.parse(
  readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
);
const make = (seed = 1) =>
  new Game({
    planck,
    tuning: exported.tuning,
    config,
    scenes: exported.scenes,
    results: exported.results,
    labels: exported.labels,
    random: seededRandom(seed),
  });

/** Ticks `seconds` of game time. */
function advance(game, seconds) {
  for (let tick = 0; tick < Math.round(seconds * 60); tick += 1) game.tick();
}
/** Ticks until `done`, or for twenty seconds; returns the seconds it took. */
function until(game, done) {
  let ticks = 0;
  for (; ticks < 1200 && !done(); ticks += 1) game.tick();
  return ticks / 60;
}
/** Starts a game and gets past the title. */
function begun(seed = 1) {
  const game = make(seed);
  advance(game, LOCK_SECONDS);
  assert.equal(game.press("play"), true);
  return game;
}
/** Plays one ideal throw on the game in progress, up to and past its card. */
function throwIdeal(game, k = 1) {
  advance(game, LOCK_SECONDS);
  game.launchIdeal(k);
  until(game, () => game.screen === "card");
  advance(game, LOCK_SECONDS);
  assert.equal(game.press("next"), true);
}
const sum = (cards) => cards.reduce((total, card) => total + card.total, 0);

test("the title waits a moment, then PLAY starts at the first throw", () => {
  const game = make();
  assert.equal(game.screen, "title");
  assert.equal(game.press("play"), false, "a new screen ignores presses");
  advance(game, LOCK_SECONDS - 1 / 60);
  assert.equal(game.press("play"), false);
  game.tick();
  assert.equal(game.press("play"), true);
  assert.equal(game.screen, "ready");
  assert.equal(game.number, 1);
  assert.equal(game.scene.id, "ladder");
  assert.equal(game.cards.length, 0);
  assert.equal(game.prompt, true, "he has not thrown yet");
});

test("the scene's clock runs from the moment a throw begins, before anything is launched", () => {
  const game = make();
  // Snow falls and flames flicker behind the title too.
  advance(game, 0.5);
  assert.ok(Math.abs(game.clock - 0.5) < 1e-9, `${game.clock} s on the title`);
  advance(game, LOCK_SECONDS);
  game.press("play");
  assert.equal(game.clock, 0, "a throw starts its own clock");
  advance(game, 1);
  assert.equal(game.simulation.launched, false);
  assert.ok(Math.abs(game.clock - 1) < 1e-9, `${game.clock} s while he waits`);
  game.launch({ x: 120, y: 150 });
  advance(game, 0.25);
  assert.ok(Math.abs(game.clock - 1.25) < 1e-9, "and keeps running in flight");
});

test("three misses still reach the ending", () => {
  const game = begun();
  for (let number = 1; number <= 3; number += 1) {
    assert.equal(game.screen, "ready");
    assert.equal(game.scene.id, ["ladder", "pickup", "bus"][number - 1]);
    game.launch({ x: -100, y: 50 });
    assert.equal(game.screen, "flying");
    const took = until(game, () => game.screen === "card");
    assert.ok(took < 12, `throw ${number} took ${took} s`);
    assert.equal(game.card.headline, "MISSED");
    assert.equal(game.crowd, "gutted");
    assert.ok(game.scene.lines.miss.includes(game.line));
    assert.equal(
      game.card.button,
      number < 3 ? "NEXT THROW" : "FINISH",
      `on throw ${number}`,
    );
    assert.equal(
      game.press("next"),
      false,
      "the card ignores presses at first",
    );
    advance(game, LOCK_SECONDS);
    assert.equal(game.press("next"), true);
  }
  assert.equal(game.screen, "ending");
  assert.equal(game.broken, 0);
  assert.equal(game.cards.length, 3);
  assert.equal(game.total, sum(game.cards));
  assert.equal(game.scene.id, "bus", "the third throw's scene is behind it");
});

test("the total is the sum of the three cards, and the broken tables are counted", () => {
  const game = begun();
  throwIdeal(game);
  throwIdeal(game);
  throwIdeal(game);
  assert.equal(game.screen, "ending");
  assert.equal(game.cards.length, 3);
  assert.equal(game.total, sum(game.cards));
  assert.equal(
    game.broken,
    game.cards.filter((card) => card.lines.some((line) => line.key === "break"))
      .length,
  );
  assert.ok(game.total > 0);
  for (const card of game.cards)
    assert.equal(
      card.total,
      Math.round(
        card.lines.reduce((total, line) => total + line.points, 0) *
          card.multiplier,
      ),
      "each card adds up under its multiplier",
    );
  assert.equal(game.cards[2].multiplier, 4.5, "the bus throw counts for more");
});

test("PLAY AGAIN starts over at the first throw with nothing kept", () => {
  const game = begun();
  throwIdeal(game);
  throwIdeal(game);
  throwIdeal(game);
  assert.equal(game.screen, "ending");
  const before = game.total;
  assert.equal(game.press("again"), false);
  advance(game, LOCK_SECONDS);
  assert.equal(game.press("again"), true);
  assert.equal(game.screen, "ready");
  assert.equal(game.number, 1);
  assert.equal(game.scene.id, "ladder");
  assert.deepEqual(game.cards, []);
  assert.equal(game.total, 0);
  assert.equal(game.broken, 0);
  assert.equal(game.line, "");
  assert.equal(game.crowd, "waiting");
  assert.equal(game.card, null);
  assert.notEqual(before, 0);
  assert.equal(game.prompt, false, "he has thrown before, so no prompt");
});

test("the card comes a beat after the hit and is scored then, so a late slide into the bank counts", () => {
  // With this seed the ideal throw breaks the table, then slides head first
  // into the snowbank.
  const game = begun(2);
  game.launchIdeal(1);
  const cardAfter = exported.tuning.grayBox.resetDelaySeconds;
  until(game, () => game.outcome !== null);
  assert.equal(game.outcome, "break");
  assert.equal(game.card, null, "no card at the hit");
  assert.equal(game.screen, "flying");
  const line = game.line;
  assert.ok(game.scene.lines.break.includes(line), line);
  assert.equal(game.crowd, "cheering");
  assert.equal(game.simulation.stuck, null, "not in the bank yet");

  // The line and the crowd never change after the hit.
  until(game, () => game.simulation.stuck !== null);
  assert.ok(game.simulation.stuck, "then he slides into the bank");
  assert.equal(game.line, line);
  assert.equal(game.crowd, "cheering");
  assert.equal(game.card, null);

  advance(game, Math.max(0, cardAfter - game.sinceHit - 0.05));
  assert.equal(game.screen, "flying");
  while (game.screen === "flying") game.tick();
  assert.ok(
    Math.abs(game.sinceHit - cardAfter) < 0.02,
    `the card at ${game.sinceHit} s, not ${cardAfter}`,
  );
  assert.equal(game.screen, "card");
  assert.equal(
    game.card.headline,
    "BREAK!",
    "bringing the table down is the headline",
  );
  assert.deepEqual(
    game.card.lines.map((line) => line.key),
    ["break", "snowbank"],
    "the snowbank is on the card, scored when it came up",
  );
  assert.equal(game.card.total, game.card.lines[0].points + 50);
  assert.equal(game.simulation.showCard, true, "and no later plant can count");
});

test("straight into the bank without touching anything is its own headline", () => {
  const game = begun(1);
  game.launchIdeal(1.1);
  until(game, () => game.screen === "card");
  assert.equal(game.outcome, "snowbank");
  assert.equal(game.simulation.contact, null, "nothing was touched on the way");
  assert.ok(game.simulation.stuck, "and he is in the bank");
  assert.equal(game.card.headline, exported.results.snowbank);
  assert.deepEqual(
    game.card.lines.map((line) => line.key),
    ["snowbank", "distance"],
  );
  const meters = (game.simulation.landingX - 40) / 17;
  assert.equal(game.card.lines[1].points, Math.round(meters * 10));
  assert.equal(game.crowd, "gutted");
  assert.ok(game.scene.lines.snowbank.includes(game.line));
});

test("anything but a break guts the crowd", () => {
  let seed = 0;
  let game;
  do {
    seed += 1;
    game = begun(seed);
    game.launchIdeal(1);
    until(game, () => game.outcome !== null);
  } while (game.outcome !== "bounce" && seed < 120);
  assert.equal(game.outcome, "bounce", `no bounce in ${seed} seeds`);
  assert.equal(game.crowd, "gutted");
  assert.ok(game.scene.lines.bounce.includes(game.line));
});

test("the third throw has the storm's wind, and only that one", () => {
  const game = begun();
  assert.equal(game.simulation.windMph, 0);
  assert.equal(game.prompt, true);
  game.launch({ x: -100, y: 50 });
  assert.equal(game.prompt, false, "once he has thrown");
  for (let number = 2; number <= 3; number += 1) {
    until(game, () => game.screen === "card");
    advance(game, LOCK_SECONDS);
    game.press("next");
    assert.equal(game.screen, "ready");
    assert.equal(
      game.simulation.windMph,
      number === 3 ? 6 : 0,
      `throw ${number}`,
    );
    game.launch({ x: -100, y: 50 });
  }
  until(game, () => game.screen === "card");
  assert.equal(game.screen, "card");
});

test("sound can be switched off and on from any screen", () => {
  const game = make();
  assert.equal(game.sound, true);
  game.setSound(false);
  assert.equal(game.sound, false);
  game.toggleSound();
  assert.equal(game.sound, true);
});

test("a flipped table is drawn where its body lies: on the ground, not above it", () => {
  const game = begun(2);
  // Nine tenths of the ideal throw flips the ladder's table.
  advance(game, LOCK_SECONDS);
  game.launchIdeal(0.92);
  until(game, () => game.outcome !== null);
  assert.equal(game.outcome, "flip");
  advance(game, 6);
  const [whole] = game.lot().debris;
  assert.equal(whole.kind, "tableWhole");
  // Its frames are cut around the pivot at its feet, which is its body's own place.
  const [piece] = game.simulation.ragdoll.debris;
  const at = piece.body.getPosition();
  const { scale } = game.config;
  assert.ok(
    whole.y < 1,
    `it is drawn ${whole.y.toFixed(1)} px above the ground`,
  );
  assert.ok(Math.abs(whole.x - at.x * scale) < 1e-9);
  assert.ok(Math.abs(whole.y - at.y * scale) < 1e-9);
});
