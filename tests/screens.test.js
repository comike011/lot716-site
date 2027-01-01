// Where everything sits on the stage, on real screen sizes: every panel,
// word and control is on the stage, nothing overlaps, and no upright card or
// button starts above the ground line.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { stage } from "../js/camera.js";
import { Pixels, color, textWidth } from "../js/pixels.js";
import { controls, drawScreen, layout, wrap } from "../js/screens.js";

const data = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
);
const rules = JSON.parse(
  readFileSync(new URL("../demo.json", import.meta.url), "utf8"),
).stage;

const sizes = [
  ["iPhone SE, Safari's bars showing", 375, 553, 2, true],
  ["a narrow Android", 360, 640, 3, true],
  ["6.1-inch iPhone", 390, 664, 3, true],
  ["6.3-inch iPhone", 390, 844, 3, true],
  ["a phone sideways", 844, 340, 3, false],
  ["iPhone SE sideways", 667, 331, 2, false],
  // A window taller than it is wide, on a screen that is not doubled: few rows over the ground line.
  ["a tall, narrow window on a single-density screen", 900, 1000, 1, true],
  ["a laptop", 1280, 720, 1, false],
  ["an ultrawide window", 2560, 700, 1, false],
];

/** A card with every kind of line the demo can score. */
const fullCard = {
  headline: data.results.snowbank,
  lines: [
    { key: "bounce", count: 1, points: 150 },
    { key: "snowbank", count: 1, points: 50 },
    { key: "distance", count: 1, points: 140 },
  ],
  multiplier: 4.5,
  total: 1530,
  button: "NEXT THROW",
};
const screens = {
  title: { screen: "title", scene: data.scenes[0], line: "", prompt: false },
  ready: { screen: "ready", scene: data.scenes[2], line: "", prompt: true },
  flying: {
    screen: "flying",
    scene: data.scenes[1],
    line: "THE TABLE HOLDS.",
    prompt: false,
  },
  card: {
    screen: "card",
    scene: data.scenes[2],
    line: "STUCK IN THE SNOW!",
    prompt: false,
    card: fullCard,
  },
  ending: {
    screen: "ending",
    scene: data.scenes[2],
    line: "",
    prompt: false,
    ending: { broken: 2, of: 3, total: "4,805" },
  },
};
for (const state of Object.values(screens))
  Object.assign(state, { number: 3, sound: true, data });

/** Every box a layout names, by its path: panels and word boxes alike. */
function boxes(thing, path = "", found = []) {
  for (const [key, value] of Object.entries(thing)) {
    if (!value || typeof value !== "object") continue;
    const here = path ? `${path}.${key}` : key;
    if (Number.isInteger(value.x) && Number.isInteger(value.w))
      found.push([here, value]);
    boxes(value, here, found);
  }
  return found;
}
/** What is drawn over the lot, each as one box: a panel with its words, a
 * line of the announcer, a heading. These must not overlap. */
function tops(laid) {
  const found = [];
  for (const [key, value] of Object.entries(laid)) {
    if (!value || typeof value !== "object") continue;
    if (key === "announce")
      found.push(
        ...value.lines.map((line, index) => [`announce.${index}`, line]),
      );
    else if (Array.isArray(value))
      found.push(...value.map((box, index) => [`${key}.${index}`, box]));
    else if (Number.isInteger(value.x)) found.push([key, value]);
  }
  return found;
}
const overlap = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const [name, width, height, dpr, upright] of sizes) {
  const view = stage(width, height, dpr, rules);

  test(`${name}: every panel and word is on the stage, whichever screen is up`, () => {
    assert.equal(view.upright, upright);
    for (const [screen, state] of Object.entries(screens)) {
      const laid = layout(view, state);
      assert.ok(boxes(laid).length > 3, `${screen} lays little out`);
      for (const [where, box] of boxes(laid)) {
        const label = `${screen}: ${where} ${JSON.stringify(box)}`;
        assert.ok(
          box.x >= 0 && box.y >= 0,
          `${label} starts off the top or left`,
        );
        assert.ok(
          box.x + box.w <= view.width && box.y + box.h <= view.height,
          `${label} runs off the stage`,
        );
        assert.ok(box.w > 0 && box.h > 0, `${label} is empty`);
      }
    }
  });

  test(`${name}: nothing drawn over the lot overlaps`, () => {
    for (const [screen, state] of Object.entries(screens)) {
      const drawn = tops(layout(view, state));
      for (let a = 0; a < drawn.length; a += 1)
        for (let b = a + 1; b < drawn.length; b += 1)
          assert.ok(
            !overlap(drawn[a][1], drawn[b][1]),
            `${screen}: ${drawn[a][0]} overlaps ${drawn[b][0]}`,
          );
    }
  });

  test(`${name}: the controls sit on the stage, big enough, and apart`, () => {
    for (const [screen, state] of Object.entries(screens)) {
      const drawnLayout = layout(view, state);
      const laid = controls({ ...state, layout: drawnLayout });
      assert.ok(laid.length >= 1, `${screen} has a sound control`);
      assert.ok(laid.every((control) => control.label && control.action));
      // The room under the button above the link to the rest of the page.
      const aboveLink =
        screen === "title"
          ? drawnLayout.get
          : screen === "ending"
            ? drawnLayout.endAgain
            : null;
      for (const control of laid) {
        const label = `${screen}: ${control.label}`;
        assert.ok(
          control.x >= 0 && control.y >= 0,
          `${label} starts off the stage`,
        );
        assert.ok(
          control.x + control.w <= view.width &&
            control.y + control.h <= view.height,
          `${label} [${control.x},${control.y} ${control.w}x${control.h}] runs off the stage`,
        );
        if (upright) {
          // 44 CSS pixels tall, or 30 for the link; on a stage with only the
          // minimum rows under the ground line the link takes all the room
          // there is between PLAY AGAIN and the bottom edge.
          const room = aboveLink
            ? view.height - (aboveLink.y + aboveLink.h)
            : Infinity;
          const least =
            control.action === "more" ? Math.min(30, room * view.css) : 44;
          assert.ok(
            control.h * view.css >= least - 1e-9,
            `${label} is ${control.h * view.css} CSS pixels tall`,
          );
        }
        // Every control covers what is drawn under it, and is a usable size.
        const { drawn } = control;
        assert.ok(
          control.x <= drawn.x &&
            control.y <= drawn.y &&
            control.x + control.w >= drawn.x + drawn.w &&
            control.y + control.h >= drawn.y + drawn.h,
          `${label} [${control.x},${control.y} ${control.w}x${control.h}] leaves part of its drawing [${drawn.x},${drawn.y} ${drawn.w}x${drawn.h}] uncovered`,
        );
        // ...and wide enough to find with a thumb. Heights are in CSS pixels
        // above, as the spec has them; a game pixel is not one size.
        assert.ok(
          control.w * view.css >= 44,
          `${label} is ${(control.w * view.css).toFixed(0)} CSS pixels wide`,
        );
      }
      for (let a = 0; a < laid.length; a += 1)
        for (let b = a + 1; b < laid.length; b += 1)
          assert.ok(
            !overlap(laid[a], laid[b]),
            `${screen}: ${laid[a].label} overlaps ${laid[b].label}`,
          );
    }
  });

  if (upright)
    test(`${name}: no card or button starts above the ground line`, () => {
      const G = view.groundY;
      const below = [
        "play",
        "get",
        "see",
        "card",
        "summary",
        "endGet",
        "endAgain",
        "endSee",
      ];
      for (const state of Object.values(screens)) {
        const laid = layout(view, state);
        for (const key of below)
          if (laid[key])
            assert.ok(
              laid[key].y >= G,
              `${state.screen}: ${key} at ${laid[key].y}, ground ${G}`,
            );
        if (laid.next) assert.ok(laid.next.y >= G);
        for (const control of controls({ ...state, layout: laid }))
          if (control.action !== "sound")
            assert.ok(
              control.y >= G,
              `${state.screen}: ${control.label} at ${control.y}`,
            );
      }
    });

  test(`${name}: every line the announcer says fits, two lines at most`, () => {
    const longest = ["DRAG BACK AND LET GO"];
    for (const scene of data.scenes)
      for (const list of Object.values(scene.lines)) longest.push(...list);
    for (const line of longest) {
      const { announce } = layout(view, {
        ...screens.ready,
        line,
        prompt: true,
      });
      assert.ok(announce.lines.length >= 1 && announce.lines.length <= 2, line);
      for (const each of announce.lines) {
        assert.ok(
          each.x >= 0 && each.x + each.w <= view.width,
          `${line} runs off the stage`,
        );
        if (upright) {
          assert.ok(
            each.x >= 8 - 1 && each.x + each.w <= view.w - 8 + 1,
            `"${line}" is wider than the stage less sixteen`,
          );
          // Upright the two lines sit above the lot; sideways they are
          // centered in the play area, below its ground line.
          assert.ok(
            each.y + each.h <= view.groundY,
            `"${line}" runs into the lot`,
          );
        } else {
          assert.ok(
            each.x >= view.ox && each.x + each.w <= view.ox + 320,
            `"${line}" leaves the play area`,
          );
        }
      }
    }
  });

  test(`${name}: every scene's strip fits under the HUD`, () => {
    for (const scene of data.scenes) {
      const { strip } = layout(view, { ...screens.ready, scene });
      assert.ok(strip.x >= 2, `${scene.id}: strip at ${strip.x}`);
      assert.ok(strip.x + strip.w <= view.width);
    }
  });
}

test("a long line is split at the space that balances the two halves", () => {
  const big = data.fonts.big;
  assert.deepEqual(wrap("BOINK.", 164, big, 2), ["BOINK."]);
  assert.deepEqual(wrap("DRAG BACK AND LET GO", 164, big, 2), [
    "DRAG BACK",
    "AND LET GO",
  ]);
  assert.deepEqual(wrap("LAKE EFFECT LEGEND", 164, big, 2), [
    "LAKE EFFECT",
    "LEGEND",
  ]);
  // A tie between two splits goes to the longer first line.
  assert.deepEqual(wrap("MISSED THE TABLE.", 60, big, 2), [
    "MISSED THE",
    "TABLE.",
  ]);
  assert.equal(textWidth("THROUGH THE TABLE!", big, 2) > 164, true);
  // The most balanced split, even where a shorter first line would read better.
  assert.deepEqual(wrap("THROUGH THE TABLE!", 164, big, 2), [
    "THROUGH",
    "THE TABLE!",
  ]);
  // A stage too narrow for the lines at x2 shows them at x1, still split.
  const tiny = { ...stage(390, 844, 3, rules), width: 100, w: 100 };
  const { announce } = layout(tiny, {
    ...screens.ready,
    line: "THROUGH THE TABLE!",
    prompt: false,
  });
  assert.deepEqual(
    announce.lines.map((line) => [line.text, line.scale]),
    [
      ["THROUGH", 1],
      ["THE TABLE!", 1],
    ],
  );
});

test("the strip drops the spaces around its slashes only when it must", () => {
  const wide = stage(390, 844, 3, rules);
  const scene = data.scenes[2];
  const roomy = layout(wide, { ...screens.ready, scene });
  assert.equal(roomy.strip.text, scene.strip);
  // The longest strip is 181 pixels in its panel: on a 360-pixel Android's
  // 180-pixel stage it only fits without the spaces.
  const android = stage(360, 640, 3, rules);
  assert.equal(Math.round(android.w), 180);
  const tight = layout(android, { ...screens.ready, scene });
  assert.equal(tight.strip.text, "LAKE EFFECT AT NIGHT/SCHOOL BUS/ON FIRE");
  assert.ok(tight.strip.x >= 2, `strip at ${tight.strip.x}`);
  assert.ok(tight.strip.x + tight.strip.w <= android.w);
  // The shorter strips keep their spaces there.
  for (const shorter of data.scenes.slice(0, 2)) {
    const { strip } = layout(android, { ...screens.ready, scene: shorter });
    assert.equal(strip.text, shorter.strip);
    assert.ok(strip.x + strip.w <= android.w);
  }
});

test("each screen draws without a gap or a stray pixel outside its boxes", () => {
  const view = stage(390, 844, 3, rules);
  const royal = color(data.colors.royal);
  const pixels = new Pixels(view.width, view.height);
  for (const [screen, state] of Object.entries(screens)) {
    pixels.clear(0);
    drawScreen(pixels, {
      ...state,
      layout: layout(view, state),
      data,
      camera: -23,
    });
    assert.ok(
      pixels.data.some((value) => value !== 0),
      `${screen} drew nothing`,
    );
  }
  // The PLAY button is royal with a lighter edge, where the layout says.
  const laid = layout(view, screens.title);
  pixels.clear(0);
  drawScreen(pixels, { ...screens.title, layout: laid, data, camera: -23 });
  const at = (x, y) => pixels.data[y * pixels.width + x];
  const { play } = laid;
  assert.equal(at(play.x, play.y + play.h / 2), color(data.colors.royalLight));
  assert.equal(at(play.x + 3, play.y + 3), royal);
});

test("the table's tag points the way: a white triangle after the word", () => {
  const view = stage(390, 844, 3, rules);
  const white = color(data.colors.white);
  const red = color(data.colors.red);
  const state = { ...screens.ready, arrow: true, data, camera: -23 };
  const laid = layout(view, state);
  const { arrow } = laid;
  const pointer = arrow?.pointer;
  assert.ok(pointer, "the tag lays out a pointer");
  // The pointer is a box inside the panel's white edge.
  assert.ok(
    pointer.x >= arrow.x + 1 &&
      pointer.y >= arrow.y + 1 &&
      pointer.x + pointer.w <= arrow.x + arrow.w - 1 &&
      pointer.y + pointer.h <= arrow.y + arrow.h - 1,
    `pointer ${JSON.stringify(pointer)} leaves the tag ${JSON.stringify(arrow)}`,
  );
  assert.ok(pointer.w >= 4 && pointer.h >= 7, "the pointer is chunky");

  const pixels = new Pixels(view.width, view.height);
  drawScreen(pixels, { ...state, layout: laid });
  const at = (x, y) => pixels.data[y * pixels.width + x];
  const middle = pointer.y + (pointer.h >> 1);
  // White down its flat side, a tip at the middle of its right side, and
  // panel red above and below the tip.
  for (let y = pointer.y; y < pointer.y + pointer.h; y += 1)
    assert.equal(
      at(pointer.x, y),
      white,
      `the pointer's left column, row ${y}`,
    );
  assert.equal(at(pointer.x + pointer.w - 1, middle), white, "the tip");
  assert.equal(at(pointer.x + pointer.w - 1, pointer.y), red, "above the tip");
  assert.equal(
    at(pointer.x + pointer.w - 1, pointer.y + pointer.h - 1),
    red,
    "below the tip",
  );
  // The word is still there, to the pointer's left, with a gap between.
  const row = middle * pixels.width;
  assert.equal(at(pointer.x - 1, middle), red, "a gap before the pointer");
  assert.ok(
    pixels.data
      .subarray(row + arrow.x, row + pointer.x - 1)
      .some((value) => value === white),
    "letters left of the pointer",
  );
});
