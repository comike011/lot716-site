// The game's impact effects and its snow, ported from Juice.swift and
// WeatherFX.swift by the spec's rules.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { Effects, listen, snowfall } from "../js/fx.js";
import { color } from "../js/pixels.js";
import { Game } from "../js/game.js";
import { seededRandom } from "../js/throw.js";

const require = createRequire(import.meta.url);
const planck = require("../vendor/planck/planck.min.js");
const config = JSON.parse(
  readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
);

const game = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
);
const { tuning, colors, scenes } = game;
const [ladder, , bus] = scenes;
const TICK = 1 / 60;
const make = (random = 1) =>
  new Effects({ tuning, colors, random: seededRandom(random) });
const count = (fx, fill) => fx.particles.filter((p) => p.color === fill).length;
const snow = color(colors.snow);
const smoke = color(colors.smoke);
const ember = [color(colors.ember1), color(colors.ember2)];
const splinter = color(ladder.look.splinter);
/** A hit as the simulation reports one. */
const hit = (verdict, force = 300, onTable = true) => ({
  type: "hit",
  verdict,
  point: { x: 228, y: 13 },
  velocity: { x: 120, y: -210 },
  force,
  onTable,
});
/** What the page does for every event: hears it with the throw's scene. */
const hear = (fx, event, scene = ladder, stuck = false) =>
  fx.hear(event, scene, stuck);
/** Ticks `fx` forward, his head where it is. */
function advance(fx, seconds, head = { x: 200, y: 30 }) {
  for (let tick = 0; tick < Math.round(seconds / TICK); tick += 1)
    fx.step(TICK, head);
}
/** The furthest the lot is jolted while a shake lasts. */
function reachOf(fx) {
  let reach = 0;
  for (
    let tick = 0;
    tick < Math.ceil(tuning.juice.shakeSeconds / TICK);
    tick += 1
  ) {
    fx.step(TICK);
    const { x, y } = fx.jolt();
    assert.ok(Number.isInteger(x) && Number.isInteger(y), `${x}, ${y}`);
    reach = Math.max(reach, Math.abs(x), Math.abs(y));
  }
  return reach;
}

// Snow

/** The area the game's snow was counted over: 320 by 268.2. */
const field = { left: 0, right: 320, bottom: 0, top: 85827 / 320 };
const kinds = [
  {
    name: "dots",
    pick: (f) => f.size === 1,
    per: 90 * 5.7,
    fall: 22,
    drift: 43,
  },
  {
    name: "big dots",
    pick: (f) => f.size === 2,
    per: 90 * 0.82,
    fall: 38,
    drift: 38,
  },
  {
    name: "flakes",
    pick: (f) => f.sprite === "bus.flake",
    per: 36 * 1.94,
    fall: 45,
    drift: 32,
  },
  {
    name: "big flakes",
    pick: (f) => f.sprite === "bus.bigFlake",
    per: 36 * 0.61,
    fall: 60,
    drift: 32,
  },
];

test("a clear scene has no snow, whatever the time", () => {
  assert.deepEqual(snowfall(ladder, field, 0), []);
  assert.deepEqual(snowfall(scenes[1], field, 12.5), []);
});

test("the storm's snow is counted over the stage's area, in four kinds", () => {
  const flakes = snowfall(bus, field, 10);
  for (const kind of kinds) {
    const found = flakes.filter(kind.pick);
    assert.equal(found.length, Math.round(kind.per), `${kind.name}`);
  }
  assert.equal(
    flakes.length,
    kinds.reduce((sum, kind) => sum + Math.round(kind.per), 0),
  );
  // Each is one of the four, and nothing else.
  assert.equal(
    flakes.filter((f) => kinds.some((kind) => kind.pick(f))).length,
    flakes.length,
  );
  // Twice the area has twice the snow.
  const twice = snowfall(bus, { ...field, right: 640 }, 10);
  assert.equal(twice.length, 2 * flakes.length);
});

test("snow is a function of time alone: the same moment always looks the same", () => {
  assert.deepEqual(snowfall(bus, field, 4.25), snowfall(bus, field, 4.25));
  const before = snowfall(bus, field, 4.25);
  snowfall(bus, field, 99);
  assert.deepEqual(snowfall(bus, field, 4.25), before);
});

test("each kind falls and drifts at its own speed, wrapping at the edges", () => {
  for (const kind of kinds) {
    // A field this kind crosses, down and across, in exactly ten seconds.
    const box = {
      left: -40,
      right: -40 + kind.drift * 10,
      bottom: -5,
      top: -5 + kind.fall * 10,
    };
    const before = snowfall(bus, box, 3).filter(kind.pick);
    assert.ok(before.length > 3, `${kind.name}: ${before.length} flakes`);
    // In half a second each is lower and further right, or has come round.
    const later = snowfall(bus, box, 3.5).filter(kind.pick);
    const width = box.right - box.left;
    const height = box.top - box.bottom;
    before.forEach((flake, index) => {
      const next = later[index];
      const across = next.x - flake.x - kind.drift * 0.5;
      const down = flake.y - next.y - kind.fall * 0.5;
      assert.ok(
        Math.abs(across) < 1e-6 || Math.abs(across + width) < 1e-6,
        `${kind.name}: ${across} across`,
      );
      assert.ok(
        Math.abs(down) < 1e-6 || Math.abs(down + height) < 1e-6,
        `${kind.name}: ${down} down`,
      );
    });
    // Ten seconds on, every one is back where it was.
    const round = snowfall(bus, box, 13).filter(kind.pick);
    assert.equal(round.length, before.length);
    round.forEach((flake, index) => {
      assert.ok(
        Math.abs(flake.x - before[index].x) < 1e-6,
        `${kind.name}: x ${flake.x} against ${before[index].x}`,
      );
      assert.ok(Math.abs(flake.y - before[index].y) < 1e-6, `${kind.name}: y`);
    });
  }
});

test("the snow stays inside the field it falls in", () => {
  const wide = { left: -120, right: 440, bottom: -104, top: 318 };
  for (const time of [0, 0.5, 7.3, 61.25, 3600]) {
    const flakes = snowfall(bus, wide, time);
    assert.ok(flakes.length > 600, `${flakes.length} flakes`);
    for (const flake of flakes) {
      assert.ok(flake.x >= wide.left && flake.x < wide.right, `x ${flake.x}`);
      assert.ok(flake.y > wide.bottom && flake.y <= wide.top, `y ${flake.y}`);
    }
  }
});

// Shake

test("the lot is jolted only by a hit on the table, in whole pixels, by the force", () => {
  const still = make();
  hear(still, hit("bounce", 300, false));
  advance(still, 0.2);
  assert.deepEqual(still.jolt(), { x: 0, y: 0 });

  // The jolt never passes the shake's reach for that force, and a harder hit
  // reaches further.
  const full = make();
  hear(full, hit("bounce", 600));
  const reach = reachOf(full);
  assert.ok(reach <= tuning.juice.shakeMaxPx, `${reach} px`);
  assert.ok(reach >= tuning.juice.shakeMaxPx - 1, `${reach} px`);
  const half = make();
  hear(half, hit("bounce", 150));
  assert.ok(reachOf(half) <= Math.round(tuning.juice.shakeMaxPx / 2));
  assert.ok(reachOf(half) < reach);
});

test("the shake lasts its ten steps, then the lot is still", () => {
  const fx = make();
  hear(fx, hit("break", 300));
  // A new offset every thirtieth of a second, ten of them; then nothing.
  const steps = Math.trunc(tuning.juice.shakeSeconds * 30);
  assert.equal(steps, 10);
  let moved = false;
  for (let tick = 1; tick <= steps * 2 + 30; tick += 1) {
    advance(fx, 1 / 60);
    const { x, y } = fx.jolt();
    if (tick < steps * 2) moved ||= x !== 0 || y !== 0;
    else assert.deepEqual({ x, y }, { x: 0, y: 0 }, `tick ${tick}`);
  }
  assert.ok(moved, "it shook before it was still");
});

test("a new hit starts a new shake", () => {
  const fx = make();
  hear(fx, hit("break", 300));
  advance(fx, tuning.juice.shakeSeconds + TICK);
  hear(fx, hit("bounce", 300));
  assert.ok(reachOf(fx) > 0);
});

// Particles

test("a particle is a solid square that flies its arc and pops off at the end of its life", () => {
  const fx = make();
  const { splinters, splinterSpeedPx } = tuning.juice;
  hear(fx, hit("break", 320));
  hear(fx, { type: "resume" });
  const born = fx.particles.map((particle) => ({ ...particle }));
  assert.equal(born.length, splinters);
  // Each starts at the hit and is thrown up and out, never down.
  for (const { x, y, dx, dy } of born) {
    assert.deepEqual([x, y], [228, 13]);
    const pace = Math.hypot(dx, dy);
    assert.ok(pace >= splinterSpeedPx / 2 - 1e-6, `${pace} px/s`);
    assert.ok(pace <= splinterSpeedPx * 1.5 + 1e-6, `${pace} px/s`);
    assert.ok(dy > 0, "upward");
  }
  // Twenty ticks on, each is where its own speed and gravity have put it,
  // tick by tick: pulled a little toward the ground on each.
  const ticks = 20;
  advance(fx, ticks / 60);
  assert.equal(fx.particles.length, splinters);
  fx.particles.forEach((particle, index) => {
    const start = born[index];
    const by = 1 / 60;
    assert.ok(
      Math.abs(particle.x - (start.x + start.dx * ticks * by)) < 1e-6,
      "across",
    );
    const fall = (start.gravity * by * by * ticks * (ticks - 1)) / 2;
    assert.ok(
      Math.abs(particle.y - (start.y + start.dy * ticks * by - fall)) < 1e-6,
      "up",
    );
  });
  // Its life is 0.9 s, give or take a quarter: all there at 0.6 s, none at 1.2 s.
  advance(fx, 0.3 - 1e-9);
  assert.equal(fx.particles.length, splinters);
  advance(fx, 0.6);
  assert.equal(fx.particles.length, 0);
});

test("a break throws splinters when the hit pause ends; nothing flies before", () => {
  const fx = make();
  hear(fx, hit("break", 320));
  assert.equal(fx.particles.length, 0);
  advance(fx, 0.05);
  assert.equal(fx.particles.length, 0);
  hear(fx, { type: "resume" });
  assert.equal(fx.particles.length, tuning.juice.splinters);
  assert.equal(count(fx, splinter), tuning.juice.splinters);
  // The pause ends once: nothing more comes of a second word.
  hear(fx, { type: "resume" });
  assert.equal(fx.particles.length, tuning.juice.splinters);
});

test("embers fly from a burning table that breaks or flips, in two colors", () => {
  const fire = (verdict) => {
    const fx = make();
    hear(fx, hit(verdict, 320), bus);
    hear(fx, { type: "resume" }, bus);
    return fx;
  };
  const broke = fire("break");
  // The splinters are the burning table's own color.
  assert.equal(count(broke, color(bus.look.splinter)), tuning.juice.splinters);
  assert.equal(count(broke, splinter), 0);
  assert.equal(
    ember.reduce((sum, fill) => sum + count(broke, fill), 0),
    tuning.fire.embers,
  );
  assert.equal(count(broke, ember[0]), tuning.fire.embers / 2);
  const flipped = fire("flip");
  assert.equal(flipped.particles.length, tuning.fire.embers);
  // A table that only bounces him throws nothing, and a plain table has no embers.
  assert.equal(fire("bounce").particles.length, 0);
  for (const verdict of ["break", "flip"]) {
    const plain = make();
    hear(plain, hit(verdict, 320), ladder);
    hear(plain, { type: "resume" }, ladder);
    assert.equal(
      plain.particles.filter((p) => ember.includes(p.color)).length,
      0,
      `${verdict} on the ${ladder.id} table`,
    );
  }
});

test("smoke rises from his head for four seconds after a hit on the burning table", () => {
  const fx = make();
  // Count what is born, not only what is still up.
  let born = 0;
  const burst = fx.burst.bind(fx);
  fx.burst = (at, options) => {
    born += options.count;
    return burst(at, options);
  };
  hear(fx, hit("bounce", 200), bus);
  const head = { x: 200, y: 30 };
  advance(fx, 1, head);
  assert.equal(born, tuning.fire.smokeRate, "eight a second");
  assert.equal(
    count(fx, smoke),
    born,
    "the first second's are all still rising",
  );
  // Each is born within a pixel and a half of him, four over his head,
  // rises at under 17 px/s and leans under 4 px/s as it does.
  for (const p of fx.particles) {
    assert.ok(Math.abs(p.x - 200) <= 1.5 + 4 * p.age, `x ${p.x} at ${p.age} s`);
    assert.ok(
      p.y >= 34 && p.y <= 34 + 17 * p.age + 1e-6,
      `y ${p.y} at ${p.age} s`,
    );
  }
  advance(fx, 3, head);
  const all = tuning.fire.smokeRate * tuning.fire.smokeSeconds;
  assert.equal(born, all, "four seconds of it");
  advance(fx, 1, head);
  assert.equal(born, all, "and no more after four seconds");
  // Each lives one to one and two fifths seconds: only the last half
  // second's are left.
  const left = count(fx, smoke);
  assert.ok(left >= 1 && left <= 4, `${left} left`);
  advance(fx, 1.5, head);
  assert.equal(count(fx, smoke), 0);
  // A hit on the ground, or on a plain table, raises none.
  for (const [scene, onTable] of [
    [bus, false],
    [ladder, true],
  ]) {
    const clear = make();
    hear(clear, hit("bounce", 200, onTable), scene);
    advance(clear, 2);
    assert.equal(count(clear, smoke), 0);
  }
});

test("the first touch of the ground puffs snow and sounds the thud, unless he is stuck", () => {
  const fx = make();
  assert.deepEqual(hear(fx, { type: "puff", point: { x: 150, y: 0 } }), [
    "thud",
  ]);
  assert.equal(count(fx, snow), tuning.juice.snowPuff);
  const stuck = make();
  assert.deepEqual(
    hear(stuck, { type: "puff", point: { x: 290, y: 20 } }, ladder, true),
    [],
  );
  assert.equal(
    count(stuck, snow),
    tuning.juice.snowPuff,
    "the snow still puffs",
  );
});

test("sticking in the snowbank throws up its own snow and sounds the plant", () => {
  const fx = make();
  assert.deepEqual(hear(fx, { type: "plant", x: 300, surface: 20 }), ["plant"]);
  assert.equal(count(fx, snow), tuning.snowbank.puff);
  assert.ok(fx.particles.every((p) => p.x === 300 && p.y === 20));
});

// Sounds

test("each hit sounds what it was, and a miss nothing", () => {
  const fx = make();
  assert.deepEqual(hear(fx, hit("break", 320)), ["smash"]);
  assert.deepEqual(hear(fx, hit("bounce", 80)), ["boink"]);
  assert.deepEqual(hear(fx, hit("flip", 80)), ["flip"]);
  assert.deepEqual(hear(fx, hit("miss", 40, false)), []);
});

test("the launch, the crowd's cheer and the card's jingle each sound once, as they happen", () => {
  const fx = make();
  assert.deepEqual(hear(fx, { type: "launch" }), ["launch"]);
  assert.deepEqual(hear(fx, { type: "judged", outcome: "break" }), ["cheer"]);
  assert.deepEqual(hear(fx, { type: "judged", outcome: "snowbank" }), []);
  assert.deepEqual(hear(fx, { type: "card", broke: true }), ["goodJingle"]);
  assert.deepEqual(hear(fx, { type: "card", broke: false }), ["sadJingle"]);
  assert.deepEqual(hear(fx, { type: "something new" }), []);
});

test("a new throw clears what the last one left in the air", () => {
  const fx = make();
  hear(fx, hit("break", 320));
  hear(fx, { type: "resume" });
  advance(fx, 0.1);
  fx.clear();
  assert.equal(fx.particles.length, 0);
  assert.deepEqual(fx.jolt(), { x: 0, y: 0 });
});

test("one tick of the game reaches its effects and its sounds, and leaves nothing over", () => {
  const random = seededRandom(2);
  const lot = new Game({
    planck,
    tuning,
    config,
    scenes,
    results: game.results,
    labels: game.labels,
    random,
  });
  const fx = new Effects({ tuning, colors, random: seededRandom(5) });
  const sounded = [];
  const play = (seconds) => {
    for (let tick = 0; tick < Math.round(seconds / TICK); tick += 1) {
      lot.tick();
      listen(fx, lot, (name) => sounded.push(name));
    }
  };
  // Seed 2 breaks the table on its first throw, then slides into the bank.
  play(0.5);
  lot.press("play");
  play(0.5);
  lot.launchIdeal(1);
  play(0.2);
  assert.deepEqual(sounded, ["launch"]);
  assert.equal(lot.events.length, 0, "read, not left for the next frame");
  play(6);
  // The hit, the crowd, the puff, the plant, then the card's jingle.
  assert.deepEqual(sounded.slice(1, 3), ["smash", "cheer"]);
  assert.equal(sounded.at(-1), "goodJingle");
  assert.ok(sounded.includes("plant"), sounded.join(", "));
  // The shake is over and the air is clear by the time the card has been up.
  assert.deepEqual(fx.jolt(), { x: 0, y: 0 });
  assert.equal(fx.particles.length, 0);
});
