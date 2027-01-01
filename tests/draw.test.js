import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { debrisFrame, drawLot, skyBand } from "../js/draw.js";
import { Pixels, pack, turned } from "../js/pixels.js";
import { readPng, writePng } from "../tools/png.js";
import { screens, still } from "../tools/shot.js";

const red = pack(255, 0, 0, 255),
  green = pack(0, 255, 0, 255),
  blue = pack(0, 0, 255, 255),
  white = pack(255, 255, 255, 255);
const INK = pack(13, 11, 20, 255);
const GOLD = pack(250, 204, 60, 255);

test("nearest-pixel rotation preserves the exact sprite at angle zero", () => {
  const source = {
    width: 2,
    height: 2,
    data: Uint32Array.of(red, green, blue, white),
  };
  const rotated = turned(source, 0);
  assert.equal(rotated.width, 2);
  assert.equal(rotated.height, 2);
  assert.deepEqual(rotated.data, source.data);
});

test("a quarter turn maps pixel centers without interpolation", () => {
  const source = {
    width: 2,
    height: 2,
    data: Uint32Array.of(red, green, blue, white),
  };
  const rotated = turned(source, Math.PI / 2);
  assert.deepEqual(rotated.data, Uint32Array.of(green, white, red, blue));
  for (const pixel of rotated.data)
    assert.ok([red, green, blue, white].includes(pixel));
});

test("debris snaps to the nearest of sixteen frames and wraps", () => {
  assert.equal(debrisFrame(0), 0);
  assert.equal(debrisFrame(Math.PI / 16), 1);
  assert.equal(debrisFrame(-Math.PI / 16), 0);
  assert.equal(debrisFrame(-Math.PI / 8), 15);
  assert.equal(debrisFrame(Math.PI * 2 + Math.PI / 4), 2);
});

const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url));

test("a written PNG is a well-formed file: every chunk carries its own checksum", () => {
  // The format's checksum, figured the slow way, with no table and nothing
  // shared with the writer.
  const checksum = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1)
        crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  // The standard test vector, so the check itself is known to be right.
  assert.equal(checksum(Buffer.from("123456789", "latin1")), 0xcbf43926);

  const written = writePng(new Pixels(3, 2));
  const types = [];
  for (let at = 8; at < written.length;) {
    const size = written.readUInt32BE(at);
    const type = written.toString("latin1", at + 4, at + 8);
    assert.equal(
      written.readUInt32BE(at + 8 + size),
      checksum(written.subarray(at + 4, at + 8 + size)),
      `the ${type} chunk's checksum`,
    );
    types.push(type);
    at += size + 12;
  }
  assert.deepEqual(types, ["IHDR", "IDAT", "IEND"]);
  // IEND covers only its own name, so its checksum is the same in every PNG.
  assert.equal(
    written.subarray(written.length - 4).toString("hex"),
    "ae426082",
  );
});

test("a written PNG reads back as the same picture, at any whole scale", () => {
  const picture = new Pixels(3, 2);
  picture.rect(0, 0, 2, 1, red);
  picture.rect(2, 0, 1, 2, green);
  picture.rect(0, 1, 1, 1, blue);
  for (const scale of [1, 3]) {
    const back = readPng(writePng(picture, scale));
    assert.equal(back.width, 3 * scale);
    assert.equal(back.height, 2 * scale);
    assert.deepEqual(back.data, picture.scaled(scale).data);
  }
});

test("the atlas and the page's pictures decode to their stated sizes", () => {
  const atlas = readPng(file("assets/sprites.png"));
  assert.equal(atlas.width, 1024);
  assert.equal(atlas.height, 1069);
  for (const [name, width, height] of [
    ["images/storm.png", 240, 150],
    ["og-image.png", 1200, 630],
  ]) {
    const image = readPng(file(name));
    assert.equal(image.width, width, name);
    assert.equal(image.height, height, name);
    assert.ok(
      image.data.every((value) => value !== 0),
      `${name} is solid`,
    );
  }
});

test("the stills are the pictures drawn from the exported art, pixel for pixel", () => {
  for (const [name, path] of [
    ["sunset", "images/sunset.png"],
    ["dive", "images/dive.png"],
    ["og-image", "og-image.png"],
  ]) {
    const ours = still(name);
    const theirs = readPng(file(path));
    assert.equal(ours.width, theirs.width, `${name} width`);
    assert.equal(ours.height, theirs.height, `${name} height`);
    const wrong = [];
    for (let index = 0; index < ours.data.length; index += 1)
      if (ours.data[index] !== theirs.data[index] && wrong.length < 5)
        wrong.push(
          `(${index % ours.width},${Math.floor(index / ours.width)}) ours ${ours.data[index].toString(16)} theirs ${theirs.data[index].toString(16)}`,
        );
    assert.equal(wrong.length, 0, `${name} differs: ${wrong.join(", ")}`);
  }
});

// The rest of the lot, on a small stage with plain-colored sprites so every
// test can say exactly which picture should be where. With nothing drawn, a
// stage row shows the sky's lowest band (AIR) above the horizon at row 42, and
// flat SNOW below it.
const tint = (n) => pack(n, 255 - n, (n * 37) % 256, 255);
/** The same colors the way game.json holds them. */
const hex = (n) =>
  `#${[n, 255 - n, (n * 37) % 256].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const BASE = tint(200);
const AIR = tint(4);
const SNOW = tint(9);
const TUNING = {
  grayBox: { tableX: 230, tableWidthPx: 44, tableHeightPx: 13 },
  snowbank: { gapPx: 6, kickSeconds: 0.25 },
  lot: { cheerHopSeconds: 0.15 },
  fire: { frameSeconds: 0.12 },
};

/** A stage with the lot on it. `sprites` are name: [width, height, color]. */
function lot(state, options = {}) {
  const {
    width = 200,
    height = 120,
    camera = 0,
    ground = 90,
    scene = {},
    sprites = {},
  } = options;
  const pictures = Object.fromEntries(
    Object.entries({
      "ladder.ground": [4, 2, SNOW],
      "ladder.vehicle": [2, 2, tint(8)],
      "ladder.vehicleOutline": [4, 4, tint(7)],
      "light.table": [44, 14, tint(190)],
      bankOutline: [87, 26, tint(191)],
      "ladder.bank": [85, 24, tint(192)],
      ...sprites,
    }).map(([name, [w, h, fill]]) => [
      name,
      { width: w, height: h, data: new Uint32Array(w * h).fill(fill) },
    ]),
  );
  const art = {
    sprite(name) {
      if (!pictures[name]) throw new Error(`no sprite named ${name}`);
      return pictures[name];
    },
  };
  const pixels = new Pixels(width, height);
  pixels.clear(BASE);
  drawLot(pixels, {
    art,
    tuning: TUNING,
    colors: { ink: "#0d0b14", white: "#ffffff", gold: "#facc3c" },
    scene: {
      id: "ladder",
      set: "light",
      onFire: false,
      look: { sky: [1, 2, 3, 4].map(hex), splinter: "#ffffff" },
      vehicle: { x: -500, surface: 31 },
      far: [],
      near: [],
      ...scene,
    },
    camera,
    ground,
    ...state,
  });
  return pixels;
}
const at = (pixels, x, y) => pixels.data[y * pixels.width + x];

test("skyBand counts three 31-row bands up from the horizon, then the top color", () => {
  assert.equal(skyBand(151, 152), 3);
  assert.equal(skyBand(121, 152), 3);
  assert.equal(skyBand(120, 152), 2);
  assert.equal(skyBand(90, 152), 2);
  assert.equal(skyBand(89, 152), 1);
  assert.equal(skyBand(59, 152), 1);
  assert.equal(skyBand(58, 152), 0);
  assert.equal(skyBand(0, 152), 0);
  assert.equal(skyBand(0, 40), 2, "a short sky never reaches the top band");
});

test("the sky shows four bands, the lower three 31 rows each", () => {
  const pixels = lot({}, { width: 10, height: 152, ground: 200 });
  // Column 2 is never a tooth: the teeth fall on the other pairs of columns.
  assert.deepEqual(
    [0, 58, 59, 89, 90, 120, 121, 151].map((row) => at(pixels, 2, row)),
    [tint(1), tint(1), tint(2), tint(2), tint(3), tint(3), tint(4), tint(4)],
  );
});

test("the last two rows of each band are teeth of the color below, two pixels wide", () => {
  const [s2, s3] = [tint(3), tint(4)];
  const row = (pixels, y) =>
    Array.from({ length: pixels.width }, (_, x) => at(pixels, x, y));
  const pixels = lot({}, { width: 8, height: 42 });
  // Rows 9 and 10 end the second band; on every other pair of lot pixels the
  // third band's color shows through.
  assert.deepEqual(row(pixels, 10), [s3, s3, s2, s2, s3, s3, s2, s2]);
  assert.deepEqual(row(pixels, 9), [s3, s3, s2, s2, s3, s3, s2, s2]);
  assert.deepEqual(row(pixels, 8), Array(8).fill(s2));
  assert.deepEqual(
    row(pixels, 41),
    Array(8).fill(s3),
    "no band below the last",
  );
  // The teeth count from the lot's edge, not the stage's.
  assert.deepEqual(row(lot({}, { width: 6, height: 42, camera: 3 }), 10), [
    s2,
    s3,
    s3,
    s2,
    s2,
    s3,
  ]);
});

test("the ground picture's top row is the horizon and flat snow follows it", () => {
  const [a, b] = [tint(10), tint(11)];
  const picture = {
    width: 4,
    height: 2,
    data: Uint32Array.of(a, b, a, a, a, a, b, a),
  };
  const draw = (camera) => {
    const pixels = new Pixels(6, 120);
    pixels.clear(BASE);
    drawLot(pixels, {
      art: {
        sprite: (name) =>
          name === "ladder.ground"
            ? picture
            : { width: 1, height: 1, data: Uint32Array.of(0) },
      },
      tuning: TUNING,
      colors: { ink: "#0d0b14" },
      scene: {
        id: "ladder",
        set: "light",
        look: { sky: [1, 2, 3, 4].map(hex) },
        vehicle: { x: -500 },
        far: [],
        near: [],
      },
      camera,
      ground: 90,
    });
    return pixels;
  };
  const pixels = draw(-120);
  assert.equal(at(pixels, 1, 41), tint(4), "the sky ends on the row above");
  assert.equal(at(pixels, 1, 42), b, "the picture's top row");
  assert.equal(at(pixels, 2, 43), b, "its second row");
  assert.equal(at(pixels, 1, 44), a, "flat snow, its most common color");
  assert.equal(at(pixels, 5, 119), a);
  const moved = draw(-119);
  assert.equal(at(moved, 0, 42), b, "the picture moves with the camera");
  assert.equal(at(moved, 3, 42), BASE, "and the column it leaves is bare");
});

test("the far side is drawn in list order, each picture on its bottom-left corner", () => {
  const [car, truck] = [tint(20), tint(21)];
  const pixels = lot(
    {},
    {
      camera: 30,
      scene: {
        far: [
          { s: "car", x: 40, y: 20 },
          { s: "truck", x: 44, y: 20 },
        ],
      },
      sprites: { car: [8, 4, car], truck: [8, 4, truck] },
    },
  );
  assert.equal(
    at(pixels, 10, 69),
    car,
    "its bottom row is just above the ground",
  );
  assert.equal(at(pixels, 11, 66), car);
  assert.equal(
    at(pixels, 17, 66),
    truck,
    "a later picture covers an earlier one",
  );
  assert.equal(at(pixels, 14, 69), truck);
  assert.equal(at(pixels, 22, 66), SNOW);
});

test("the headlight beam lies over the far side and under the crowd", () => {
  const [beam, near] = [tint(30), tint(31)];
  const pixels = lot(
    {},
    {
      camera: 80,
      scene: {
        beam: { x: 114, y: 0 },
        near: [
          { x: 118, y: 8, waiting: "near", cheering: "near", gutted: "near" },
        ],
      },
      sprites: {
        "ladder.beam": [10, 6, beam],
        near: [4, 4, near],
        "near.waitingOutline": [6, 6, near],
      },
    },
  );
  assert.equal(at(pixels, 43, 85), beam);
  assert.equal(at(pixels, 38, 81), near, "the near fan stands in front of it");
});

test("the crowd waits, is gutted by anything else, and cheers a break", () => {
  const [waiting, cheering, gutted, edge, other] = [
    tint(40),
    tint(41),
    tint(42),
    tint(43),
    tint(44),
  ];
  const options = {
    scene: {
      near: [{ x: 60, y: 8, waiting: "w", cheering: "c", gutted: "g" }],
    },
    sprites: {
      w: [14, 20, waiting],
      c: [14, 20, cheering],
      g: [14, 20, gutted],
      "near.waitingOutline": [16, 22, edge],
      "near.cheeringOutline": [16, 22, other],
      "near.guttedOutline": [16, 22, other],
    },
  };
  const idle = lot({}, options);
  assert.equal(at(idle, 60, 81), waiting);
  assert.equal(at(idle, 73, 62), waiting);
  assert.equal(at(idle, 59, 82), edge, "the outline shows a pixel beyond");
  assert.equal(at(idle, 74, 61), edge);
  assert.equal(at(idle, 58, 82), SNOW);
  const sad = lot({ crowd: "gutted" }, options);
  assert.equal(at(sad, 60, 81), gutted);
  assert.equal(at(sad, 59, 82), other);
  const glad = lot({ crowd: "cheering", time: 0.05 }, options);
  assert.equal(at(glad, 60, 80), cheering, "up one pixel");
  assert.equal(at(glad, 59, 81), other);
  assert.equal(at(glad, 59, 82), SNOW, "the outline lifted too");
});

test("cheering fans hop a pixel at a time, the near ones half a beat apart", () => {
  const [fill, edge] = [tint(50), tint(51)];
  const options = {
    scene: {
      near: [
        { x: 60, y: 8, waiting: "n", cheering: "n", gutted: "n" },
        { x: 80, y: 8, waiting: "n", cheering: "n", gutted: "n" },
      ],
    },
    sprites: {
      n: [4, 10, fill],
      "near.waitingOutline": [6, 12, edge],
      "near.cheeringOutline": [6, 12, edge],
      "near.guttedOutline": [6, 12, edge],
    },
  };
  // Standing, the fill's top row is 72; up on its toes it is 71.
  const up = (pixels, x) => at(pixels, x, 71) === fill;
  const hop = (time) => {
    const pixels = lot({ crowd: "cheering", cheerAt: 2, time }, options);
    return [up(pixels, 60), up(pixels, 80)];
  };
  assert.deepEqual(hop(2), [true, false], "the second starts half a beat late");
  assert.deepEqual(hop(2.08), [true, true]);
  assert.deepEqual(hop(2.16), [false, true]);
  assert.deepEqual(hop(2.22), [false, true]);
  assert.deepEqual(hop(2.31), [true, false]);
  assert.deepEqual(hop(2.46), [false, true]);
});

test("a cheering crowd swaps far people to arms up, each on its own beat", () => {
  const [stand, armsUp] = [tint(60), tint(61)];
  const options = {
    scene: {
      far: [
        { s: "person", cheer: "cheer", x: 100, y: 20, hop: 0.5 },
        { s: "person", cheer: "cheer", x: 120, y: 20, hop: 0 },
      ],
    },
    sprites: { person: [4, 6, stand], cheer: [4, 8, armsUp] },
  };
  assert.equal(at(lot({}, options), 101, 69), stand);
  assert.equal(at(lot({}, options), 101, 63), SNOW, "standing is shorter");
  const sad = lot({ crowd: "gutted" }, options);
  assert.equal(at(sad, 101, 69), stand, "gutted, they only stand");
  const glad = (time) => lot({ crowd: "cheering", time }, options);
  // Eight rows tall: 62 to 69 standing on its picture, 61 to 68 up a pixel.
  assert.equal(at(glad(0.1), 101, 62), armsUp, "arms up");
  assert.equal(at(glad(0.1), 101, 61), SNOW, "the first waits half a beat");
  assert.equal(at(glad(0.1), 121, 61), armsUp, "the second hops at once");
  assert.equal(at(glad(0.1), 121, 69), SNOW);
  assert.equal(at(glad(0.2), 101, 61), armsUp, "up on its own beat");
  assert.equal(at(glad(0.2), 121, 61), SNOW, "while the second is down");
  assert.equal(at(glad(0.2), 121, 62), armsUp);
});

test("a grill's smoke swaps between its two pictures every 0.4 s", () => {
  const [first, second] = [tint(70), tint(71)];
  const options = {
    scene: { far: [{ s: "curl0", smoke: "curl1", x: 70, y: 30 }] },
    sprites: { curl0: [2, 2, first], curl1: [2, 2, second] },
  };
  const shown = (time) => at(lot({ time }, options), 70, 59);
  assert.deepEqual([0, 0.39, 0.4, 0.79, 0.8, 1.2].map(shown), [
    first,
    first,
    second,
    second,
    first,
    first,
  ]);
});

test("the vehicle is outlined, one pixel beyond it", () => {
  const [outline, fill] = [tint(7), tint(8)];
  const pixels = lot({}, { scene: { vehicle: { x: 30, surface: 31 } } });
  assert.equal(
    at(pixels, 29, 90),
    outline,
    "its outline starts a row underground",
  );
  assert.equal(at(pixels, 29, 87), outline);
  assert.equal(at(pixels, 32, 90), outline);
  assert.equal(at(pixels, 30, 89), fill);
  assert.equal(at(pixels, 31, 88), fill);
  assert.equal(at(pixels, 32, 88), outline);
  assert.equal(at(pixels, 28, 90), SNOW);
  assert.equal(at(pixels, 30, 86), SNOW);
});

test("the table stands one pixel of outline left of the tabletop, with flames on a burning one", () => {
  const [table, hot, hotter] = [tint(90), tint(91), tint(92)];
  const options = {
    camera: 200,
    scene: { onFire: true },
    sprites: {
      "light.table": [44, 14, table],
      flame0: [45, 12, hot],
      flame1: [45, 12, hotter],
    },
  };
  const burning = (time) => lot({ time }, options);
  assert.equal(at(burning(0), 7, 76), table);
  assert.equal(at(burning(0), 6, 76), SNOW);
  assert.equal(at(burning(0), 50, 89), table);
  // Flames stand on the tabletop at x 208, y 14, and flicker between two pictures.
  assert.equal(at(burning(0), 8, 64), hot);
  assert.equal(at(burning(0), 52, 75), hot);
  assert.equal(at(burning(0.119), 8, 64), hot);
  assert.equal(at(burning(0.12), 8, 64), hotter);
  assert.equal(at(burning(0.24), 8, 64), hot);
  const cold = lot({}, { ...options, scene: { onFire: false } });
  assert.equal(at(cold, 8, 64), SNOW);
});

test("the flames go when the table breaks or flips", () => {
  const options = {
    camera: 200,
    scene: { onFire: true },
    sprites: {
      "light.table": [44, 14, tint(90)],
      flame0: [45, 12, tint(91)],
    },
  };
  const gone = lot({ table: false }, options);
  assert.equal(at(gone, 8, 64), SNOW);
  assert.equal(at(gone, 7, 76), SNOW);
});

test("a broken table's pieces snap to sixteen angles and sit centered on their bodies", () => {
  const [flat, tipped] = [tint(100), tint(101)];
  const pixels = lot(
    {
      table: false,
      debris: [
        { kind: "tableLeft", x: 100, y: 20, angle: 0 },
        { kind: "tableStick", x: 160.4, y: 20.6, angle: (3 * Math.PI) / 8 },
      ],
    },
    {
      sprites: {
        "light.tableLeft0": [38, 38, flat],
        "light.tableStick3": [14, 14, tipped],
      },
    },
  );
  assert.equal(at(pixels, 81, 51), flat);
  assert.equal(at(pixels, 118, 88), flat);
  assert.equal(at(pixels, 80, 51), SNOW);
  assert.equal(
    at(pixels, 153, 62),
    tipped,
    "160.4, 20.6 is the pixel at 160, 21",
  );
  assert.equal(at(pixels, 166, 75), tipped);
  assert.equal(at(pixels, 152, 62), SNOW);
  assert.equal(at(pixels, 153, 61), SNOW);
});

test("the snowbank is outlined, past the table and its gap", () => {
  const [outline, fill] = [tint(110), tint(111)];
  const pixels = lot(
    {},
    {
      camera: 200,
      sprites: {
        bankOutline: [87, 26, outline],
        "ladder.bank": [85, 24, fill],
      },
    },
  );
  assert.equal(at(pixels, 57, 90), outline);
  assert.equal(at(pixels, 57, 65), outline);
  assert.equal(at(pixels, 58, 89), fill);
  assert.equal(at(pixels, 142, 66), fill);
  assert.equal(at(pixels, 143, 66), outline);
  assert.equal(at(pixels, 56, 80), SNOW);
});

test("the fan is all six outlines, then all six parts, each turned to its angle", () => {
  const [leg, legEdge, head, headEdge, soot] = [
    tint(120),
    tint(121),
    tint(122),
    tint(123),
    tint(124),
  ];
  const fan = {
    parts: [
      { name: "legB", x: 40, y: 30, angle: 0 },
      { name: "head", x: 41, y: 36, angle: 0 },
    ],
  };
  const options = {
    sprites: {
      "light.legB": [3, 12, leg],
      legBOutline: [5, 14, legEdge],
      "light.head": [6, 8, head],
      headOutline: [8, 10, headEdge],
      "light.sootHead": [6, 8, soot],
    },
  };
  const pixels = lot({ fan }, options);
  // A part's middle sits on its x, y: the leg is rows 54 to 65, columns 39
  // to 41, and the head covers its top half.
  assert.equal(at(pixels, 39, 65), leg);
  assert.equal(at(pixels, 41, 65), leg);
  assert.equal(at(pixels, 38, 60), legEdge);
  assert.equal(at(pixels, 42, 60), legEdge);
  assert.equal(at(pixels, 40, 66), legEdge);
  assert.equal(at(pixels, 37, 60), SNOW);
  assert.equal(at(pixels, 43, 60), SNOW);
  assert.equal(at(pixels, 40, 67), SNOW);
  assert.equal(at(pixels, 37, 49), headEdge);
  assert.equal(at(pixels, 38, 50), head);
  assert.equal(at(pixels, 43, 50), head);
  assert.equal(
    at(pixels, 43, 54),
    head,
    "a part covers an earlier part's outline",
  );
  assert.equal(at(pixels, 41, 57), head);
  assert.equal(at(pixels, 41, 58), leg, "the leg covers the head's outline");
  assert.equal(at(pixels, 44, 58), headEdge, "which shows beyond the leg");
  assert.equal(at(pixels, 41, 59), leg, "the leg again below the head");
  const dirty = lot({ fan: { ...fan, sootHead: true } }, options);
  assert.equal(at(dirty, 38, 50), soot);
  assert.equal(at(dirty, 43, 54), soot);
  assert.equal(at(dirty, 37, 49), headEdge, "under the same outline");
  assert.equal(at(dirty, 41, 59), leg);
});

test("a turned part is drawn about its middle", () => {
  const [leg, edge] = [tint(130), tint(131)];
  const pixels = lot(
    {
      fan: { parts: [{ name: "legB", x: 50.4, y: 40.6, angle: Math.PI / 2 }] },
    },
    { sprites: { "light.legB": [3, 12, leg], legBOutline: [5, 14, edge] } },
  );
  // On end it is 12 wide and 3 tall, its middle on the pixel corner at 50, 41.
  assert.equal(at(pixels, 44, 48), leg);
  assert.equal(at(pixels, 55, 50), leg);
  assert.equal(at(pixels, 43, 47), edge);
  assert.equal(at(pixels, 56, 51), edge);
  assert.equal(at(pixels, 42, 47), SNOW);
  assert.equal(at(pixels, 43, 52), SNOW);
  assert.equal(at(pixels, 44, 46), SNOW);
});

test("the fan is in front of the snowbank", () => {
  const [bank, leg] = [tint(140), tint(141)];
  const pixels = lot(
    { fan: { parts: [{ name: "legB", x: 280, y: 20, angle: 0 }] } },
    {
      camera: 200,
      sprites: {
        bankOutline: [87, 26, bank],
        "ladder.bank": [85, 24, bank],
        "light.legB": [3, 12, leg],
        legBOutline: [5, 14, leg],
      },
    },
  );
  assert.equal(at(pixels, 80, 70), leg);
  assert.equal(at(pixels, 77, 70), bank, "the snowbank on either side of him");
});

test("a fan stuck in the snowbank kicks between two pictures, buried four rows", () => {
  const [edge0, edge1, legs0, legs1, bank] = [
    tint(150),
    tint(151),
    tint(152),
    tint(153),
    tint(154),
  ];
  const options = {
    camera: 200,
    sprites: {
      stuckOutline0: [14, 14, edge0],
      stuckOutline1: [14, 14, edge1],
      "light.stuck0": [12, 12, legs0],
      "light.stuck1": [12, 12, legs1],
      bankOutline: [87, 26, bank],
      "ladder.bank": [85, 24, bank],
      "light.legB": [3, 12, legs0],
      legBOutline: [5, 14, legs0],
    },
  };
  const stuck = (time) =>
    lot(
      {
        time,
        stuck: { x: 280.4, surface: 12.4, at: 1 },
        fan: { parts: [{ name: "legB", x: 60, y: 30, angle: 0 }] },
      },
      options,
    );
  // The camera is at 200, so the fan at 280.4 stands on column 80.
  const first = stuck(1.1);
  assert.equal(at(first, 74, 70), legs0, "bottom at round(12.4) - 4 = 8");
  assert.equal(at(first, 85, 81), legs0);
  assert.equal(at(first, 73, 82), edge0);
  assert.equal(at(first, 86, 69), edge0);
  assert.equal(at(first, 74, 82), edge0, "the outline one row below him");
  assert.equal(at(first, 80, 80), legs0, "over the bank, not behind it");
  assert.equal(at(first, 72, 82), bank);
  assert.equal(at(first, 60, 59), SNOW, "the ragdoll is hidden once stuck");
  assert.equal(at(stuck(1.24), 74, 70), legs0);
  assert.equal(at(stuck(1.25), 74, 70), legs1);
  assert.equal(at(stuck(1.25), 73, 82), edge1);
  assert.equal(at(stuck(1.5), 74, 70), legs0);
  assert.equal(at(stuck(0.9), 74, 70), legs0, "not kicking before it lands");
});

test("particles are single solid pixels", () => {
  const spark = tint(160);
  const pixels = lot({
    particles: [
      { x: 10.4, y: 5.4, color: spark },
      { x: 11.6, y: 30, color: spark },
      { x: 500, y: 10, color: spark },
    ],
  });
  assert.equal(at(pixels, 10, 84), spark);
  assert.equal(at(pixels, 11, 84), SNOW);
  assert.equal(at(pixels, 10, 85), SNOW);
  assert.equal(at(pixels, 12, 59), spark, "11.6 rounds to 12");
});

test("aim dots are a 2x2 white square on a 4x4 ink one", () => {
  // The dots come straight from aimPreview, each on a half pixel.
  const pixels = lot({ aim: { dots: [{ x: 100.5, y: 50.5 }] } });
  assert.equal(at(pixels, 100, 38), white);
  assert.equal(at(pixels, 101, 39), white);
  assert.equal(at(pixels, 99, 37), INK);
  assert.equal(at(pixels, 102, 40), INK);
  assert.equal(at(pixels, 103, 37), AIR);
  assert.equal(at(pixels, 98, 40), AIR);
  assert.equal(at(pixels, 100, 37), INK);
});

test("the drag leaves a line of gold dots from its start, ending short of the grip", () => {
  const pixels = lot({
    aim: { from: { x: 20, y: 20 }, to: { x: 44.6, y: 44.6 } },
  });
  // The first gold dot sits on the start; the rest follow every six pixels.
  assert.equal(at(pixels, 20, 68), GOLD);
  assert.equal(at(pixels, 21, 69), GOLD);
  assert.equal(at(pixels, 19, 67), INK);
  assert.equal(at(pixels, 22, 70), INK);
  assert.equal(at(pixels, 23, 66), INK, "under the second dot's edge");
  assert.equal(at(pixels, 24, 65), GOLD, "the second, six along");
  assert.equal(at(pixels, 33, 55), GOLD, "the fourth, eighteen along");
  assert.equal(at(pixels, 37, 51), SNOW, "a fifth would touch the grip");
  assert.equal(at(pixels, 37, 52), SNOW);
});

test("the grip is four discs in two-pixel steps, centered on the finger", () => {
  const pixels = lot({
    aim: { from: { x: 20, y: 20 }, to: { x: 44.6, y: 44.6 } },
  });
  // Centered on the lot pixel corner at (45, 45).
  assert.equal(at(pixels, 44, 44), GOLD);
  assert.equal(at(pixels, 45, 45), GOLD);
  assert.equal(at(pixels, 49, 44), GOLD, "a two-pixel arm each way");
  assert.equal(at(pixels, 44, 40), GOLD);
  assert.equal(at(pixels, 49, 42), INK, "a ring of ink out to radius 5");
  assert.equal(at(pixels, 50, 42), white);
  assert.equal(at(pixels, 44, 38), white);
  assert.equal(at(pixels, 44, 36), white, "white out to radius 8");
  assert.equal(at(pixels, 50, 38), INK, "ink shows past it at the corners");
  assert.equal(at(pixels, 52, 40), INK, "and beside them");
  assert.equal(at(pixels, 53, 36), AIR);
  assert.equal(at(pixels, 44, 35), AIR);
});

test("snow is drawn last, over everything, and moves with the lot", () => {
  const flake = tint(170);
  const pixels = lot(
    {
      aim: { dots: [{ x: 10.5, y: 6.5 }] },
      snow: [
        { x: 9, y: 5, size: 1 },
        { x: 20, y: 10, size: 2 },
        { x: 30, y: 20, sprite: "bus.flake" },
      ],
    },
    { camera: 5, sprites: { "bus.flake": [3, 3, flake] } },
  );
  assert.equal(at(pixels, 4, 84), white, "over the aim dot's ink");
  assert.equal(at(pixels, 5, 81), INK, "the dot itself is still there");
  assert.equal(at(pixels, 15, 78), white);
  assert.equal(at(pixels, 16, 79), white);
  assert.equal(at(pixels, 17, 80), SNOW);
  assert.equal(at(pixels, 25, 67), flake);
  assert.equal(at(pixels, 27, 69), flake);
  assert.equal(at(pixels, 28, 69), SNOW);
});

test("the shake moves the whole lot by whole pixels", () => {
  const [car, table] = [tint(180), tint(181)];
  const pixels = lot(
    { shake: { x: 3, y: -2 } },
    {
      camera: 200,
      scene: { far: [{ s: "car", x: 240, y: 20 }] },
      sprites: { car: [8, 4, car], "light.table": [44, 14, table] },
    },
  );
  assert.equal(at(pixels, 43, 64), car, "three left, two up");
  assert.equal(at(pixels, 50, 67), car);
  assert.equal(at(pixels, 51, 67), SNOW);
  assert.equal(at(pixels, 10, 74), table);
  assert.equal(at(pixels, 53, 87), table);
  assert.equal(at(pixels, 10, 73), SNOW);
});

test("every screen of the demo can be drawn as a picture at every size", () => {
  const shots = screens();
  const names = [...new Set(shots.map((shot) => shot.name))];
  assert.deepEqual(names, [
    "title",
    "aim",
    "flight",
    "result",
    "throw2",
    "throw3",
    "ending",
  ]);
  const sizes = [...new Set(shots.map((shot) => shot.size))];
  assert.deepEqual(sizes, [
    [390, 664, 3],
    [390, 844, 3],
    [375, 553, 2],
    [844, 340, 3],
    [1280, 720, 1],
  ]);
  assert.equal(shots.length, names.length * sizes.length);
  for (const shot of shots) {
    const [cssWidth, cssHeight, dpr] = shot.size;
    assert.equal(shot.pixels.width % 1, 0, shot.name);
    // A device pixel exactly: the picture fills the window, to within the
    // rounding up of the last game pixel.
    assert.ok(shot.pixels.width >= cssWidth * dpr);
    assert.ok(shot.pixels.width <= cssWidth * dpr + shot.scale - 1);
    assert.ok(shot.pixels.height >= cssHeight * dpr);
    assert.ok(shot.pixels.height <= cssHeight * dpr + shot.scale - 1);
  }
  // Each picture shows its own screen.
  const one = (name) =>
    shots.find((shot) => shot.name === name && shot.size[1] === 844);
  assert.equal(one("title").screen, "title");
  assert.equal(one("aim").screen, "ready");
  assert.equal(one("flight").screen, "flying");
  assert.equal(one("result").screen, "card");
  assert.match(one("result").card.headline, /BREAK/);
  assert.equal(one("throw2").scene, "pickup");
  assert.equal(one("throw3").scene, "bus");
  assert.equal(one("ending").screen, "ending");
});
