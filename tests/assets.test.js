import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const root = new URL("../", import.meta.url);
const json = (name) => JSON.parse(readFileSync(new URL(name, root), "utf8"));
const pngSize = (name) => {
  const png = readFileSync(new URL(name, root));
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a", name);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

test("Planck 1.5.1 is vendored with its license and CommonJS boundary", () => {
  const require = createRequire(new URL("vendor/planck/", root));
  const planck = require("./planck.min.js");
  assert.equal(typeof planck.World, "function");
  assert.match(
    readFileSync(new URL("vendor/planck/planck.min.js", root), "utf8"),
    /Planck\.js v1\.5\.1/,
  );
  assert.match(
    readFileSync(new URL("vendor/planck/LICENSE.txt", root), "utf8"),
    /The MIT License/,
  );
  assert.deepEqual(json("vendor/planck/package.json"), { type: "commonjs" });
});

test("web physics defaults are the measured values from the spec", () => {
  assert.deepEqual(json("demo.json"), {
    scale: 150,
    inertiaFloor: 1e-5,
    linearSlop: 0.0005,
    velocityIterations: 10,
    positionIterations: 10,
    halfSteps: true,
    landingDamping: 1,
    cameraEase: 0.12,
    stage: {
      portraitWidth: 195,
      landscapeWidth: 320,
      landscapeHeight: 180,
      portraitGroundFraction: 0.29,
      landscapeGroundMargin: 20,
    },
    clock: { frameTolerance: 0.2, maxTicks: 3 },
  });
});

const FAN_PARTS = ["legB", "armB", "torso", "head", "legF", "armF"];
const SETS = ["light", "dark"];
const SCENES = ["ladder", "pickup", "bus"];
const MOODS = ["waiting", "cheering", "gutted"];
const PIECES = ["tableLeft", "tableRight", "tableWhole", "tableStick"];
const frames = (prefix) =>
  Array.from({ length: 16 }, (_, frame) => `${prefix}${frame}`);

test("the atlas contains every exported sprite and sixteen debris frames", () => {
  const sprites = json("assets/sprites.json");
  const game = json("assets/game.json");
  const [atlasWidth, atlasHeight] = pngSize("assets/sprites.png");

  const names = [
    ...SETS.flatMap((set) => [
      ...FAN_PARTS.map((name) => `${set}.${name}`),
      `${set}.sootHead`,
      `${set}.stuck0`,
      `${set}.stuck1`,
      `${set}.table`,
      ...PIECES.flatMap((kind) => frames(`${set}.${kind}`)),
    ]),
    ...FAN_PARTS.map((name) => `${name}Outline`),
    "stuckOutline0",
    "stuckOutline1",
    ...SCENES.flatMap((scene) => [
      `${scene}.vehicle`,
      `${scene}.vehicleOutline`,
      `${scene}.bank`,
      `${scene}.ground`,
    ]),
    "bus.beam",
    "bus.flake",
    "bus.bigFlake",
    "bankOutline",
    "flame0",
    "flame1",
    ...MOODS.map((mood) => `near.${mood}Outline`),
  ];
  for (const scene of game.scenes) {
    for (const item of scene.far)
      for (const name of [item.s, item.cheer]) if (name) names.push(name);
    for (const fan of scene.near) names.push(...MOODS.map((mood) => fan[mood]));
  }
  for (const name of names) {
    assert.ok(sprites[name], `missing sprite ${name}`);
    assert.equal(sprites[name].length, 4);
    const [x, y, width, height] = sprites[name];
    assert.ok(
      x >= 0 && y >= 0 && width > 0 && height > 0,
      `invalid rectangle for ${name}`,
    );
    assert.ok(
      x + width <= atlasWidth && y + height <= atlasHeight,
      `${name} lies outside the atlas`,
    );
  }
  assert.deepEqual(sprites["light.legB"].slice(2), [3, 12]);
  assert.deepEqual(sprites["headOutline"].slice(2), [8, 10]);
  assert.deepEqual(sprites["light.tableLeft0"].slice(2), [38, 38]);
  assert.deepEqual(sprites["light.tableWhole0"].slice(2), [58, 58]);
  assert.deepEqual(sprites["light.tableStick0"].slice(2), [14, 14]);
  assert.deepEqual(sprites["ladder.ground"].slice(2), [560, 256]);
});

test("every outline is one pixel bigger all round than its fill", () => {
  const sprites = json("assets/sprites.json");
  const pairs = [
    ...SETS.flatMap((set) => [
      ...FAN_PARTS.map((name) => [`${set}.${name}`, `${name}Outline`]),
      ...[0, 1].map((frame) => [
        `${set}.stuck${frame}`,
        `stuckOutline${frame}`,
      ]),
    ]),
    ...SCENES.flatMap((scene) => [
      [`${scene}.vehicle`, `${scene}.vehicleOutline`],
      [`${scene}.bank`, "bankOutline"],
    ]),
  ];
  for (const scene of json("assets/game.json").scenes) {
    for (const fan of scene.near)
      for (const mood of MOODS) pairs.push([fan[mood], `near.${mood}Outline`]);
  }
  for (const [fill, outline] of pairs) {
    assert.ok(
      sprites[fill] && sprites[outline],
      `missing ${fill} / ${outline}`,
    );
    assert.deepEqual(
      sprites[outline].slice(2),
      sprites[fill].slice(2).map((side) => side + 2),
      `${outline} is not one pixel bigger than ${fill}`,
    );
  }
});

test("game metadata preserves the game tuning and each scene's geometry", () => {
  const game = json("assets/game.json");
  assert.match(game.commit, /^[0-9a-f]{40}$/);
  assert.equal(game.tuning.physics.pixelsPerMeter, 17);
  assert.equal(game.tuning.grayBox.tableX, 230);
  assert.equal(game.tuning.grayBox.tableWidthPx, 44);
  assert.equal(game.tuning.grayBox.tableHeightPx, 13);
  assert.equal(game.tuning.ragdoll.launchSpin, 6);
  assert.deepEqual(
    Object.keys(game.colors).sort(),
    [
      "ink",
      "white",
      "red",
      "gold",
      "royal",
      "royalLight",
      "royalDark",
      "panel",
      "panelLight",
      "panelEdge",
      "snow",
      "snowShade",
      "smoke",
      "ember1",
      "ember2",
      "pageBack",
    ].sort(),
  );
  for (const color of Object.values(game.colors))
    assert.match(color, /^#[0-9a-f]{6}$/);
  assert.equal(game.colors.ink, "#0d0b14");
  assert.equal(game.colors.red, "#d62434");
  for (const font of ["small", "big"]) {
    const glyphs = game.fonts[font];
    assert.ok(Object.keys(glyphs).length > 40, `${font} font is too small`);
    for (const [letter, glyph] of Object.entries(glyphs))
      assert.match(glyph, /^[.X]+([/][.X]+)+$/, `${font} ${letter}`);
    assert.ok(glyphs.$, `${font} font has no dollar sign`);
  }
  for (const key of ["break", "bounce", "flip", "miss", "snowbank"])
    assert.ok(game.results[key], `no headline for ${key}`);
  for (const key of [
    "break",
    "bounce",
    "flip",
    "snowbank",
    "distance",
    "conditions",
    "total",
    "tablesBroken",
    "soundOn",
    "soundOff",
    "tagline",
  ])
    assert.ok(game.labels[key], `no label for ${key}`);

  assert.deepEqual(
    game.scenes.map((scene) => scene.id),
    SCENES,
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.set),
    ["light", "light", "dark"],
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.heightM),
    [1.8, 2.2, 3.2],
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.windMph),
    [0, 0, 6],
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.onFire),
    [false, false, true],
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.multiplier),
    [1, 1, 4.5],
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.vehicle.surface),
    [31, 37, 54],
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.vehicle.solid),
    [
      [32, 48],
      [30, 53],
      [-6, 114],
    ],
  );
  assert.deepEqual(
    game.scenes.map((scene) => scene.vehicle.x),
    [30, 8, -6],
  );
  for (const scene of game.scenes) {
    assert.equal(scene.look.sky.length, 4);
    for (const color of [...scene.look.sky, scene.look.splinter])
      assert.match(color, /^#[0-9a-f]{6}$/);
    assert.equal(scene.near.length, 3);
    for (const result of ["break", "bounce", "flip", "miss", "snowbank"])
      assert.ok(scene.lines[result].length > 0, `${scene.id} ${result}`);
  }
  assert.ok(game.scenes[2].beam, "the bus has no headlight beam");
  assert.ok(game.scenes[2].snow.rate > 0, "the bus throw has no snow");
  assert.equal(game.scenes[0].beam, undefined);
  assert.equal(game.scenes[0].snow, undefined);
});

test("the ten sound effects the page plays are exported as 8-bit mono WAVs", () => {
  const names = [
    "launch",
    "smash",
    "boink",
    "flip",
    "thud",
    "plant",
    "goodJingle",
    "sadJingle",
    "cheer",
    "blip",
  ];
  const files = readdirSync(new URL("assets/", root));
  assert.deepEqual(
    files.filter((file) => file.endsWith(".wav")).sort(),
    names.map((name) => `sfx_${name}.wav`).sort(),
  );
  for (const name of names) {
    const wav = readFileSync(new URL(`assets/sfx_${name}.wav`, root));
    assert.equal(wav.toString("latin1", 0, 4), "RIFF", name);
    assert.equal(wav.toString("latin1", 8, 12), "WAVE", name);
    assert.equal(wav.readUInt32LE(4) + 8, wav.length, `${name} RIFF size`);
    assert.equal(wav.toString("latin1", 12, 16), "fmt ", name);
    assert.equal(wav.readUInt16LE(20), 1, `${name} is not PCM`);
    assert.equal(wav.readUInt16LE(22), 1, `${name} is not mono`);
    assert.equal(wav.readUInt32LE(24), 22050, `${name} sample rate`);
    assert.equal(wav.readUInt16LE(34), 8, `${name} is not 8-bit`);
    const bytes = wav.readUInt32LE(40);
    assert.ok(bytes > 0, `${name} is empty`);
    assert.equal(wav.length, 44 + bytes + (bytes % 2), `${name} data size`);
  }
});

test("the page's pictures and icons are the sizes the mockups use", () => {
  for (const name of ["storm", "sunset", "dive"])
    assert.deepEqual(pngSize(`images/${name}.png`), [240, 150], name);
  assert.deepEqual(pngSize("og-image.png"), [1200, 630]);
  assert.deepEqual(pngSize("favicon.png"), [64, 64]);
  assert.deepEqual(pngSize("apple-touch-icon.png"), [192, 192]);
});

test("the exporter refuses a game checkout with uncommitted Lot716 changes", (t) => {
  const game = mkdtempSync(join(tmpdir(), "lot716-export-test-"));
  t.after(() => rmSync(game, { recursive: true, force: true }));
  mkdirSync(join(game, "Lot716"));
  writeFileSync(join(game, "Lot716", "source.swift"), "let original = true\n");
  execFileSync("git", ["init", "-q"], { cwd: game });
  execFileSync("git", ["config", "user.email", "export-test@example.invalid"], {
    cwd: game,
  });
  execFileSync("git", ["config", "user.name", "Export Test"], { cwd: game });
  execFileSync("git", ["add", "Lot716/source.swift"], { cwd: game });
  execFileSync("git", ["commit", "-qm", "fixture"], { cwd: game });
  writeFileSync(join(game, "Lot716", "source.swift"), "let original = false\n");

  const result = spawnSync(
    "bash",
    [join(root.pathname, "tools/export/export.sh"), game],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /uncommitted changes under Lot716/);
});
