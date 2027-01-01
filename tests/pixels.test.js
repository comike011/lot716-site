import assert from "node:assert/strict";
import test from "node:test";
import {
  Art,
  color,
  fromRGBA,
  pack,
  Pixels,
  rgbaOf,
  textWidth,
  turned,
} from "../js/pixels.js";

const RED = pack(255, 0, 0, 255);
const GREEN = pack(0, 255, 0, 255);
const BLUE = pack(0, 0, 255, 255);
const WHITE = pack(255, 255, 255, 255);
const sprite = (width, height, data) => ({ width, height, data });

const SMALL = { A: ".X./X.X/XXX/X.X/X.X", B: "XX./X.X/XX./X.X/XX." };
const BIG = { L: "X..../X..../X..../X..../X..../X..../XXXXX" };

test('color("#rrggbb") is one opaque pixel stored as RGBA bytes', () => {
  const ink = color("#0d0b14");
  assert.deepEqual(
    [...rgbaOf(sprite(1, 1, Uint32Array.of(ink)))],
    [13, 11, 20, 255],
  );
  assert.equal(color("#0d0b14"), ink);
  assert.notEqual(color("#ff0000"), color("#00ff00"));
});

test("fromRGBA keeps solid pixels and drops anything half transparent", () => {
  const bytes = Uint8ClampedArray.from([
    255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 127, 9, 9, 9, 0,
  ]);
  assert.deepEqual(fromRGBA(bytes), Uint32Array.of(RED, GREEN, 0, 0));
  assert.equal(fromRGBA(Uint8ClampedArray.of(255, 0, 0, 255))[0], RED);
});

test("clear fills the whole buffer and rect clips at the edges", () => {
  const pixels = new Pixels(4, 3);
  assert.equal(pixels.data.length, 12);
  assert.ok(pixels.data.every((value) => value === 0));
  pixels.clear(RED);
  assert.ok(pixels.data.every((value) => value === RED));
  pixels.rect(-2, 1, 4, 10, BLUE);
  assert.deepEqual(
    [...pixels.data],
    [
      RED,
      RED,
      RED,
      RED, //
      BLUE,
      BLUE,
      RED,
      RED, //
      BLUE,
      BLUE,
      RED,
      RED,
    ],
  );
  pixels.rect(2, -1, 9, 2, GREEN);
  assert.deepEqual(
    [...pixels.data],
    [
      RED,
      RED,
      GREEN,
      GREEN, //
      BLUE,
      BLUE,
      RED,
      RED, //
      BLUE,
      BLUE,
      RED,
      RED,
    ],
  );
});

test("a rectangle wholly off an edge draws nothing", () => {
  // Snow falls over the whole lot, and the camera often leaves some of it
  // off the left: a square there must not touch a single pixel.
  const red = color("#ff0000");
  for (const [x, y] of [
    // The first row is where it went wrong: a fill that starts at 0 and is
    // told to end below it runs to the far end instead of nowhere.
    [-3, 0],
    [-3, 1],
    [6, 0],
    [6, 1],
    [1, -3],
    [1, 6],
  ]) {
    const pixels = new Pixels(4, 4);
    pixels.rect(x, y, 2, 2, red);
    assert.ok(
      pixels.data.every((value) => value === 0),
      `a 2x2 at ${x}, ${y} on a 4x4 painted something`,
    );
  }
});

test("blit skips clear pixels and clips on every side", () => {
  const pixels = new Pixels(5, 4);
  pixels.clear(RED);
  const source = sprite(
    3,
    3,
    Uint32Array.of(BLUE, 0, BLUE, 0, GREEN, 0, BLUE, 0, BLUE),
  );
  pixels.blit(source, -1, -1);
  // Only the source's bottom-right 2x2 lands: its clear pixels leave red.
  assert.deepEqual(
    [...pixels.data],
    [
      GREEN,
      RED,
      RED,
      RED,
      RED, //
      RED,
      BLUE,
      RED,
      RED,
      RED, //
      RED,
      RED,
      RED,
      RED,
      RED, //
      RED,
      RED,
      RED,
      RED,
      RED,
    ],
  );
  pixels.clear(RED);
  pixels.blit(source, 3, 2);
  // Now its top-left 2x2, cut by the right edge.
  assert.deepEqual(
    [...pixels.data],
    [
      RED,
      RED,
      RED,
      RED,
      RED, //
      RED,
      RED,
      RED,
      RED,
      RED, //
      RED,
      RED,
      RED,
      BLUE,
      RED, //
      RED,
      RED,
      RED,
      RED,
      GREEN,
    ],
  );
});

test("Art cuts each named sprite out of the atlas once", () => {
  const atlas = new Pixels(6, 3);
  atlas.rect(1, 1, 2, 1, GREEN);
  atlas.rect(4, 0, 1, 3, BLUE);
  const art = new Art({ dot: [4, 0, 1, 3], pair: [1, 1, 2, 1] }, atlas);
  const dot = art.sprite("dot");
  assert.equal(dot.width, 1);
  assert.equal(dot.height, 3);
  assert.deepEqual([...dot.data], [BLUE, BLUE, BLUE]);
  assert.deepEqual([...art.sprite("pair").data], [GREEN, GREEN]);
  assert.equal(art.sprite("dot"), dot);
  assert.throws(() => art.sprite("missing"), /no sprite named missing/);
});

test("textWidth counts a pixel between letters", () => {
  assert.equal(textWidth("A", SMALL), 3);
  assert.equal(textWidth("AB", SMALL), 7);
  assert.equal(textWidth("AB", SMALL, 2), 14);
  assert.equal(textWidth("L", BIG, 4), 20);
  assert.equal(textWidth("", SMALL), 0);
});

test("text draws glyph rows in order, top to bottom", () => {
  const pixels = new Pixels(8, 7);
  pixels.text("A", 1, 2, WHITE, { font: SMALL });
  const rows = Array.from({ length: 7 }, (_, y) =>
    Array.from(pixels.data.subarray(y * 8, y * 8 + 8))
      .map((value) => (value === WHITE ? "#" : "."))
      .join(""),
  );
  assert.deepEqual(rows, [
    "........", //
    "........",
    "..#.....", //
    ".#.#....", //
    ".###....", //
    ".#.#....", //
    ".#.#....",
  ]);
});

test("text scales by whole pixels and aligns left, center or right", () => {
  const pixels = new Pixels(12, 14);
  pixels.text("A", 0, 0, WHITE, { font: SMALL, scale: 2 });
  assert.equal(pixels.data[0 * 12 + 2], WHITE);
  assert.equal(pixels.data[0 * 12 + 3], WHITE);
  assert.equal(pixels.data[0 * 12 + 4], 0);
  assert.equal(pixels.data[9 * 12 + 1], WHITE);
  assert.equal(pixels.data[9 * 12 + 2], 0);
  const width = textWidth("AB", SMALL); // 7
  const at = (x, y, align) => {
    const target = new Pixels(20, 5);
    target.text("AB", x, 0, WHITE, { font: SMALL, align });
    let last = -1;
    target.data.forEach((value, index) => {
      if (value === WHITE) last = Math.max(last, index % 20);
    });
    return last;
  };
  assert.equal(at(3, 0, "left"), 3 + width - 1);
  assert.equal(at(10, 0, "center"), Math.round(10 - width / 2) + width - 1);
  assert.equal(at(17, 0, "right"), 17 - 1);
});

test("an outline rings every letter and a shadow sits two pixels down and right", () => {
  const pixels = new Pixels(9, 11);
  pixels.text("A", 3, 3, WHITE, {
    font: SMALL,
    outline: BLUE,
    shadow: RED,
  });
  const at = (x, y) => pixels.data[y * 9 + x];
  // The letter itself.
  assert.equal(at(4, 3), WHITE);
  assert.equal(at(3, 6), WHITE);
  // Ringing it, including the diagonals.
  assert.equal(at(3, 2), BLUE);
  assert.equal(at(5, 3), BLUE);
  assert.equal(at(2, 7), BLUE);
  assert.equal(at(4, 8), BLUE);
  // The shadow is the ring moved two pixels, and only shows beyond the ring.
  assert.equal(at(7, 10), RED);
  assert.equal(at(6, 10), RED);
  assert.equal(at(7, 9), RED);
  assert.equal(at(5, 7), WHITE);
  assert.equal(at(4, 5), WHITE);
  assert.equal(at(2, 2), 0);
  assert.equal(at(8, 8), RED);
  assert.equal(at(2, 9), 0);
});

test("turned keeps the exact sprite at angle zero", () => {
  const source = sprite(2, 2, Uint32Array.of(RED, GREEN, BLUE, WHITE));
  const rotated = turned(source, 0);
  assert.equal(rotated.width, 2);
  assert.equal(rotated.height, 2);
  assert.deepEqual(rotated.data, source.data);
});

test("a quarter turn maps pixel centers without interpolation", () => {
  const source = sprite(2, 2, Uint32Array.of(RED, GREEN, BLUE, WHITE));
  const rotated = turned(source, Math.PI / 2);
  assert.equal(rotated.width, 2);
  assert.equal(rotated.height, 2);
  assert.deepEqual(rotated.data, Uint32Array.of(GREEN, WHITE, RED, BLUE));
});

test("turned grows to hold a wide sprite tipped on end", () => {
  const source = sprite(6, 2, new Uint32Array(12).fill(RED));
  const upright = turned(source, Math.PI / 2);
  assert.equal(upright.width, 2);
  assert.equal(upright.height, 6);
  assert.ok(upright.data.every((value) => value === RED));
});

test("scaled repeats every pixel as a square", () => {
  const pixels = new Pixels(2, 2);
  pixels.rect(0, 0, 1, 1, RED);
  pixels.rect(1, 1, 1, 1, GREEN);
  const big = pixels.scaled(3);
  assert.equal(big.width, 6);
  assert.equal(big.height, 6);
  const at = (x, y) => big.data[y * 6 + x];
  assert.ok([0, 1, 2].every((y) => [0, 1, 2].every((x) => at(x, y) === RED)));
  assert.ok([3, 4, 5].every((y) => [3, 4, 5].every((x) => at(x, y) === GREEN)));
  assert.equal(at(3, 0), 0);
});
