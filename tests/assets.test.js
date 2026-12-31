import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const root = new URL("../", import.meta.url);
const json = (name) => JSON.parse(readFileSync(new URL(name, root), "utf8"));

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

test("the atlas contains every exported sprite and sixteen debris frames", () => {
  const sprites = json("assets/sprites.json");
  const png = readFileSync(new URL("assets/sprites.png", root));
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  const atlasWidth = png.readUInt32BE(16);
  const atlasHeight = png.readUInt32BE(20);

  const fanParts = ["legB", "armB", "torso", "head", "legF", "armF"];
  const names = [
    ...fanParts,
    ...fanParts.map((name) => `${name}Outline`),
    "ladder",
    "ladderOutline",
    "table",
    ...Array.from({ length: 6 }, (_, i) => `snow${i}`),
  ];
  for (const kind of ["tableLeft", "tableRight", "tableWhole", "tableStick"]) {
    for (let frame = 0; frame < 16; frame += 1) names.push(`${kind}${frame}`);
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
  assert.deepEqual(sprites.legB.slice(2), [3, 12]);
  assert.deepEqual(sprites.headOutline.slice(2), [8, 10]);
  assert.deepEqual(sprites.tableLeft0.slice(2), [38, 38]);
  assert.deepEqual(sprites.tableWhole0.slice(2), [58, 58]);
  assert.deepEqual(sprites.tableStick0.slice(2), [14, 14]);
});

test("game metadata preserves the game tuning and ladder geometry", () => {
  const game = json("assets/game.json");
  assert.match(game.commit, /^[0-9a-f]{40}$/);
  assert.equal(game.tuning.physics.pixelsPerMeter, 17);
  assert.equal(game.tuning.grayBox.tableX, 230);
  assert.equal(game.tuning.grayBox.tableWidthPx, 44);
  assert.equal(game.tuning.grayBox.tableHeightPx, 13);
  assert.equal(game.tuning.ragdoll.launchSpin, 6);
  assert.deepEqual(game.ladder, { surface: 31, stand: 10, solid: [2, 17] });
  assert.equal(game.look.sky.length, 4);
  for (const color of [
    ...game.look.sky,
    game.look.ground,
    game.look.groundHigh,
    game.look.groundLow,
    game.look.ink,
    game.look.white,
    game.look.red,
  ]) {
    assert.match(color, /^#[0-9a-f]{6}$/);
  }
  assert.equal(game.look.ink, "#0d0b14");
  assert.equal(game.look.red, "#d62434");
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
