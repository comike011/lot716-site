// The screens and the page's pictures as PNG files: how the renderer is checked
// when no browser is at hand.
//   node tools/shot.js           every screen, on five screens
//   node tools/shot.js stills    the pictures in images/ and the share image
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { cameraX, stage } from "../js/camera.js";
import { drawLot } from "../js/draw.js";
import { Effects, listen } from "../js/fx.js";
import { Game, LOCK_SECONDS } from "../js/game.js";
import { paintStage } from "../js/paint.js";
import { Art, Pixels, color } from "../js/pixels.js";
import { aimPreview, launchVelocity } from "../js/rules/aim.js";
import { idealArc } from "../js/rules/arc.js";
import { seededRandom } from "../js/throw.js";
import { readPng, writePng } from "./png.js";

const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root));

let loaded = null;
/** The exported game: its data, and its sprites cut out of the atlas by name. */
export function loadArt() {
  if (!loaded) {
    const game = JSON.parse(read("assets/game.json"));
    const places = JSON.parse(read("assets/sprites.json"));
    loaded = {
      game,
      art: new Art(places, readPng(read("assets/sprites.png"))),
    };
  }
  return loaded;
}

// Two moments from real throws in js/throw.js: part, x, y, angle.
const DIVE = [
  ["legB", 192.3, 65.8, -2.09],
  ["armB", 209.7, 57.8, 0.9],
  ["torso", 202.1, 60.6, -1.81],
  ["head", 209.5, 56.3, -2.43],
  ["legF", 195.3, 55, -0.28],
  ["armF", 205.7, 54.1, 0],
];
const LEAP = [
  ["legB", 108.4, 101.2, -1.67],
  ["armB", 126.1, 107, 1.85],
  ["torso", 119, 102.6, -0.97],
  ["head", 125.8, 108.5, -0.7],
  ["legF", 120.3, 95.5, 0.94],
  ["armF", 122.7, 99.6, -0.04],
];

// A window on the lot for each picture: where its left edge is, how big it is,
// how many rows are under the fan's feet, and the fan's pose.
const STILLS = {
  storm: { scene: "bus", left: -20, width: 240, height: 150, below: 26 },
  sunset: {
    scene: "pickup",
    left: -20,
    width: 240,
    height: 150,
    below: 26,
    pose: LEAP,
  },
  dive: {
    scene: "bus",
    left: 124,
    width: 240,
    height: 150,
    below: 26,
    pose: DIVE,
  },
  "og-image": {
    scene: "bus",
    left: 100,
    width: 240,
    height: 126,
    below: 10,
    pose: DIVE,
    title: true,
    scale: 5,
  },
};

/** The lot, with a fan standing on the vehicle or mid-throw. */
export function still(name) {
  const { game, art } = loadArt();
  const still = STILLS[name];
  if (!still) throw new Error(`no still named ${name}`);
  const scene = game.scenes.find((candidate) => candidate.id === still.scene);
  const pixels = new Pixels(still.width, still.height);
  const surface = scene.vehicle.surface;
  drawLot(pixels, {
    art,
    scene,
    tuning: game.tuning,
    colors: game.colors,
    camera: still.left,
    ground: still.height - still.below,
    fan: {
      parts: (
        still.pose ?? [
          ["legB", -1, -6],
          ["armB", -1, 4.5],
          ["torso", 0, 5],
          ["head", 0, 14],
          ["legF", 1, -6],
          ["armF", 1, 4.5],
        ]
      ).map(([part, x, y, angle]) => ({
        name: part,
        x: x + (still.pose ? 0 : 40),
        y: y + (still.pose ? 0 : surface + 12),
        angle,
      })),
    },
  });
  if (still.title)
    pixels.text("LOT 716", still.width / 2, 6, color(game.colors.white), {
      font: game.fonts.big,
      scale: 4,
      align: "center",
      outline: color(game.colors.royalDark),
      shadow: color(game.colors.red),
    });
  return still.scale ? pixels.scaled(still.scale) : pixels;
}

/** The screens the mockups were drawn for: CSS width, height, and density. */
const SIZES = [
  [390, 664, 3],
  [390, 844, 3],
  [375, 553, 2],
  [844, 340, 3],
  [1280, 720, 1],
];
const TICK = 1 / 60;

const require = createRequire(import.meta.url);

/**
 * The drag that throws at the table if nothing disturbs it: pulled back from
 * where he stands, along the ideal throw's start, as far as the launch rules
 * let. What comes back is the aim as drawLot draws it, with its velocity.
 */
export function idealDrag(
  simulation,
  tuning,
  from = simulation.centerOfMass(),
) {
  const box = tuning.grayBox;
  const arc = idealArc({
    startX: from.x,
    startY: from.y,
    targetX: box.tableX,
    targetY: box.tableHeightPx,
    apexRise: 3 * tuning.physics.pixelsPerMeter,
    gravity: simulation.ragdoll.gravityPx,
    wind: simulation.steadyWind(),
  });
  const speed = Math.hypot(arc.velocityX, arc.velocityY);
  // The drag that throws at this speed, as far as the launch rules allow.
  const length =
    Math.min(
      1,
      speed / (tuning.launch.maxSpeedMps * tuning.physics.pixelsPerMeter),
    ) * tuning.launch.maxDragPx;
  const to = {
    x: from.x - (arc.velocityX / speed) * length,
    y: from.y - (arc.velocityY / speed) * length,
  };
  const velocity = launchVelocity(from, to, tuning);
  return {
    from,
    to,
    velocity,
    dots: aimPreview(from, velocity, {
      gravity: simulation.ragdoll.gravityPx,
      groundY: 0,
      fraction: tuning.launch.previewFraction,
      count: 12,
    }),
  };
}

/** A game of the demo in progress on one stage, with the page's camera. */
class Take {
  constructor(view) {
    const { game: data, art } = loadArt();
    const config = JSON.parse(read("demo.json"));
    this.view = view;
    this.data = data;
    this.art = art;
    this.config = config;
    this.game = new Game({
      planck: require("../vendor/planck/planck.min.js"),
      tuning: data.tuning,
      config,
      scenes: data.scenes,
      results: data.results,
      labels: data.labels,
      random: seededRandom(2),
    });
    this.camera = this.follow();
    this.fx = new Effects({
      tuning: data.tuning,
      colors: data.colors,
      random: seededRandom(3),
    });
  }

  /** The camera for this tick: where the page would have it by now. A throw
   * that has not been launched, the title included, is aimed from its start. */
  follow() {
    const { game } = this;
    return cameraX({
      stage: this.view,
      mode: !game.simulation.launched
        ? "aiming"
        : game.outcome === null
          ? "flight"
          : "contact",
      previous: this.camera,
      fanX: game.simulation.centerOfMass().x,
      tableX: game.tuning.grayBox.tableX,
      platformX: 40,
      ease: this.config.cameraEase,
    });
  }

  step(seconds) {
    for (let tick = 0; tick < Math.round(seconds / TICK); tick += 1) {
      this.game.tick();
      listen(this.fx, this.game);
      this.camera = this.follow();
    }
  }

  /** Steps until `done`, or for twenty seconds. */
  until(done) {
    for (let tick = 0; tick < 1200 && !done(); tick += 1) this.step(TICK);
  }

  /** A drag under way, pulled back the way a throw at the table starts. */
  drag() {
    return idealDrag(this.game.simulation, this.data.tuning);
  }

  /** The stage as the page would paint it this frame, at device resolution. */
  frame(aim = null) {
    const { view, game } = this;
    // The page moves the camera every frame, not only every tick.
    this.camera = this.follow();
    const pixels = new Pixels(view.width, view.height);
    paintStage(pixels, {
      view,
      art: this.art,
      game,
      effects: this.fx,
      data: this.data,
      camera: view.upright ? this.camera - view.ox : this.camera,
      aim,
    });
    return pixels.scaled(view.scale);
  }
}

/**
 * The seven screens the mockups show, played from one seed: title, aim,
 * flight, result, throw 2, throw 3 and ending, each on every size in `sizes`
 * (CSS width, height and density), which default to the mockups' five.
 */
export function screens(sizes = SIZES) {
  const config = JSON.parse(read("demo.json"));
  const shots = [];
  for (const size of sizes) {
    const [width, height, dpr] = size;
    const view = stage(width, height, dpr, config.stage);
    const take = new Take(view);
    const snap = (name, aim = null) =>
      shots.push({
        name,
        size,
        scale: view.scale,
        screen: take.game.screen,
        scene: take.game.scene.id,
        card: take.game.card,
        pixels: take.frame(aim),
      });
    /** Gets past a screen's short wait for presses. */
    const settle = () => take.step(LOCK_SECONDS);
    /** Lets go of the drag under way and plays the throw to its card. */
    const throwIt = () => {
      take.game.launch(take.drag().velocity);
      take.step(TICK);
      take.until(() => take.game.screen === "card");
    };

    snap("title");
    settle();
    take.game.press("play");
    snap("aim", take.drag());
    take.game.launch(take.drag().velocity);
    take.until(() => take.game.simulation.centerOfMass().x > 150);
    snap("flight");
    take.until(() => take.game.screen === "card");
    snap("result");
    settle();
    take.game.press("next");
    snap("throw2", take.drag());
    settle();
    throwIt();
    settle();
    take.game.press("next");
    snap("throw3", take.drag());
    settle();
    throwIt();
    settle();
    take.game.press("next");
    snap("ending");
  }
  return shots;
}

/** The seven screens of one size, side by side with a seam between them. */
export function sheet(shots) {
  const first = shots[0].pixels;
  const seam = 2 * shots[0].scale;
  const wide = new Pixels(
    shots.reduce((sum, shot) => sum + shot.pixels.width + seam, seam),
    first.height,
  );
  wide.clear(color(loadArt().game.colors.ink));
  let x = seam;
  for (const shot of shots) {
    wide.blit(shot.pixels, x, 0);
    x += shot.pixels.width + seam;
  }
  return wide;
}

function main() {
  const out = fileURLToPath(new URL("build/shots/", root));
  mkdirSync(out, { recursive: true });
  if (process.argv[2] === "stills") {
    for (const name of Object.keys(STILLS))
      writeFileSync(`${out}${name}.png`, writePng(still(name)));
    console.log(`Wrote ${Object.keys(STILLS).length} stills to ${out}`);
    return;
  }
  const shots = screens();
  for (const shot of shots) {
    const [width, height] = shot.size;
    writeFileSync(
      `${out}${shot.name}-${width}x${height}.png`,
      writePng(shot.pixels),
    );
  }
  for (const [width, height] of SIZES) {
    const ofSize = shots.filter(
      (shot) => shot.size[0] === width && shot.size[1] === height,
    );
    writeFileSync(
      `${out}sheet-${width}x${height}.png`,
      writePng(sheet(ofSize)),
    );
  }
  console.log(
    `Wrote ${shots.length} screens and ${SIZES.length} sheets to ${out}`,
  );
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
)
  main();
