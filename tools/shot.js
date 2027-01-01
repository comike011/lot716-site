// The screens and the page's pictures as PNG files: how the renderer is checked
// when no browser is at hand.
//   node tools/shot.js           every screen, on five screens
//   node tools/shot.js stills    the pictures in images/ and the share image
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { Art, Pixels, color } from "../js/pixels.js";
import { drawLot } from "../js/draw.js";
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

function main() {
  const out = fileURLToPath(new URL("build/shots/", root));
  mkdirSync(out, { recursive: true });
  if (process.argv[2] === "stills") {
    for (const name of Object.keys(STILLS))
      writeFileSync(`${out}${name}.png`, writePng(still(name)));
    console.log(`Wrote ${Object.keys(STILLS).length} stills to ${out}`);
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]) &&
  process.argv[2]
)
  main();
