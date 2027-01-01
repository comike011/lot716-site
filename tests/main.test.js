// The page: it loads the game into its canvas, puts a real control over each
// drawn button, turns a drag into a throw, and says what happened. It runs
// here on a stand-in page, since no browser is at hand.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { LOCK_SECONDS } from "../js/game.js";
import { Drag, start, statusLine, toLot } from "../js/main.js";
import { seededRandom } from "../js/throw.js";

import { idealDrag } from "../tools/shot.js";
import { FakeAudio, fakePage } from "./fake-page.js";

const words = (list) => list.map((element) => element.textContent);

test("a pointer on the canvas is a point in the lot, wherever the camera is", () => {
  // A 195 by 422 stage drawn 390 by 844, its ground line on row 318.
  const view = { width: 195, height: 422, groundY: 318 };
  const box = { left: 10, top: 20, width: 390, height: 844 };
  assert.deepEqual(toLot(10, 20, box, view, -25), { x: -25, y: 318 });
  assert.deepEqual(toLot(400, 864, box, view, -25), { x: 170, y: -104 });
  assert.deepEqual(toLot(205, 442, box, view, 60), { x: 157.5, y: 107 });
});

test("a drag follows one pointer, shows its aim, and throws if it is long enough", () => {
  const tuning = {
    launch: {
      minDragPx: 6,
      maxDragPx: 60,
      maxSpeedMps: 13.5,
      previewFraction: 1 / 3,
    },
    physics: { pixelsPerMeter: 17 },
  };
  const center = { x: 40, y: 50 };
  const drag = new Drag(7, { x: 80, y: 60 });
  assert.equal(drag.length, 0);
  // Another finger moves nothing.
  drag.move(8, { x: 10, y: 10 });
  assert.equal(drag.length, 0);
  drag.move(7, { x: 76, y: 57 });
  assert.equal(drag.release(tuning), null, "too short to be a throw");

  drag.move(7, { x: 50, y: 40 });
  assert.ok(Math.abs(drag.length - Math.hypot(30, 20)) < 1e-9);
  const aim = drag.aim(center, tuning, 166.6);
  assert.deepEqual(
    [aim.from, aim.to],
    [
      { x: 80, y: 60 },
      { x: 50, y: 40 },
    ],
  );
  // Twelve dots of the arc, setting out from where he stands and climbing.
  assert.equal(aim.dots.length, 12);
  const [first, last] = [aim.dots[0], aim.dots.at(-1)];
  assert.ok(
    first.x > center.x && first.x < center.x + 10,
    `first at ${first.x}`,
  );
  assert.ok(
    first.y > center.y && first.y < center.y + 10,
    `first at ${first.y}`,
  );
  assert.ok(last.x > first.x && last.y > first.y, "toward the table, rising");
  const thrown = drag.release(tuning);
  // A drag this long is three fifths of the longest, so three fifths of the
  // top speed, up and toward the table.
  const speed = Math.hypot(thrown.x, thrown.y);
  assert.ok(
    Math.abs(speed - (drag.length / 60) * 13.5 * 17) < 1e-9,
    `${speed} px/s`,
  );
  assert.ok(thrown.x > 0 && thrown.y > 0, "up and toward the table");
});

test("the status line says which throw, each result with its score, and the total", () => {
  const say = (fields) => statusLine({ scenes: [1, 2, 3], ...fields });
  assert.equal(say({ screen: "title" }), "Lot 716. Play 3 throws.");
  assert.equal(
    say({ screen: "ready", number: 1, prompt: true }),
    "Throw 1 of 3. Drag back and let go.",
  );
  assert.equal(
    say({ screen: "ready", number: 2, prompt: false }),
    "Throw 2 of 3.",
  );
  assert.equal(say({ screen: "flying", number: 3 }), "Throw 3 of 3.");
  assert.equal(
    say({ screen: "card", card: { headline: "BREAK!", total: 1090 } }),
    "BREAK! 1,090 points.",
  );
  assert.equal(
    say({ screen: "card", card: { headline: "MISSED", total: 0 } }),
    "MISSED. No points.",
  );
  assert.equal(
    say({ screen: "ending", broken: 2, total: 4805 }),
    "3 throws down. 2 of 3 tables broken. Total 4,805 points.",
  );
});

/** Opens the page on a stand-in browser, with a seed that repeats.
 *  A fresh screen ignores presses for 0.4 s, so the tests wait that out. */

async function opened(options = {}) {
  const page = fakePage(options);
  const app = await start({
    document: page.document,
    window: page.window,
    random: seededRandom(2),
  });
  const { document } = page;
  return {
    page,
    app,
    document,
    game: app.game,
    box: document.getElementById("game"),
    canvas: document.querySelector("canvas"),
    controls: () => [...document.getElementById("controls").children],
    labels: () => words(document.getElementById("controls").children),
  };
}
/** The control whose words start with `text`. */
function control(open, text) {
  const found = open.controls().find((el) => el.textContent.startsWith(text));
  assert.ok(found, `no control "${text}" among ${open.labels().join(" | ")}`);
  return found;
}
/** Presses it, once the screen's short wait for presses is over. */
function press(open, text) {
  open.app.advance(LOCK_SECONDS);
  control(open, text).click();
}
/** Drags the ideal throw with the pointer and lets go. Returns its aim. */
function dragIt(open) {
  const aim = idealDrag(open.game.simulation, open.game.tuning);
  const { app, canvas } = open;
  const { css } = app.view();
  const left = app.left();
  const client = ({ x, y }) => ({
    pointerId: 1,
    isPrimary: true,
    clientX: (x - left) * css,
    clientY: (app.view().groundY - y) * css,
  });
  canvas.dispatch("pointerdown", client(aim.from));
  canvas.dispatch("pointermove", client(aim.to));
  return { aim, up: () => canvas.dispatch("pointerup", client(aim.to)) };
}
/** Plays the throw under way to its card, and gets past the card's pause. */
function toCard(open) {
  open.app.advance(10);
  assert.equal(open.game.screen, "card", open.game.screen);
  open.app.advance(0.5);
}

test("the page loads into its canvas and puts a real control over each drawn button", async () => {
  const open = await opened();
  const { box, canvas, app, page } = open;
  assert.ok(box.classList.contains("ready"), "the game is up");
  assert.equal(box.dataset.screen, "title");
  assert.deepEqual(
    [canvas.width, canvas.height],
    [app.view().width, app.view().height],
    "the canvas is the stage, in device pixels",
  );
  assert.equal(canvas.style.width, `${app.view().cssWidth}px`);
  assert.equal(canvas.style.height, `${app.view().cssHeight}px`);
  // In the order they stand on the stage, top to bottom, as a keyboard meets them.
  assert.equal(open.controls().length, 4);
  assert.deepEqual(open.labels(), [
    "Turn sound off",
    "Play 3 throws",
    "Get the game, $1.99",
    "See the full game",
  ]);
  assert.deepEqual(
    open.controls().map((el) => el.tagName),
    ["BUTTON", "BUTTON", "A", "A"],
  );
  // The store's address is the page's own link's, copied, not written again.
  const store = open.document.querySelector(".buy").getAttribute("href");
  assert.equal(control(open, "Get the game").getAttribute("href"), store);
  assert.equal(
    control(open, "See the full game").getAttribute("href"),
    "#more",
  );
  // Each is big enough to press, and on the stage.
  const { cssWidth, cssHeight } = app.view();
  for (const element of open.controls()) {
    const [left, top, width, height] = ["left", "top", "width", "height"].map(
      (rule) => Number.parseFloat(element.style[rule]),
    );
    const least = element.textContent === "See the full game" ? 30 : 44;
    assert.ok(height >= least, `"${element.textContent}" is ${height} px tall`);
    assert.ok(
      left >= 0 &&
        top >= 0 &&
        left + width <= cssWidth &&
        top + height <= cssHeight,
      `"${element.textContent}" at ${left}, ${top} ${width}x${height}`,
    );
  }
  assert.ok(!open.document.querySelector("body").classList.contains("playing"));
  assert.equal(
    open.document.getElementById("status").textContent,
    "Lot 716. Play 3 throws.",
  );
  assert.equal(FakeAudio.made.length, 0, "no sound before a tap");
  // Nothing is waited for: every file was asked for once.
  assert.deepEqual(page.asked.sort(), [
    "./assets/game.json",
    "./assets/sprites.json",
    "./demo.json",
  ]);
});

test("the loop follows the clock and paints the stage once a frame", async () => {
  const open = await opened();
  const before = open.canvas.paints;
  const ticks = open.game.ticks;
  await open.page.frames(5);
  assert.equal(open.canvas.paints, before + 5);
  // The first frame has no time behind it, so the four after it tick.
  assert.equal(open.game.ticks, ticks + 4);
  const painted = open.canvas.painted;
  assert.equal(
    painted.width * painted.height,
    open.app.view().width * open.app.view().height,
  );
  // The lot is on it: every pixel painted, and more colors than a sky.
  const paintedPixels = new Uint32Array(painted.data.buffer);
  assert.ok(paintedPixels.every((value) => value !== 0));
  assert.ok(new Set(paintedPixels).size > 20);
});

test("PLAY starts the first throw and holds the page still until the ending", async () => {
  const open = await opened();
  press(open, "Play 3 throws");
  assert.equal(open.game.screen, "ready");
  assert.equal(open.game.number, 1);
  assert.equal(open.box.dataset.screen, "ready");
  assert.ok(open.document.querySelector("body").classList.contains("playing"));
  assert.deepEqual(open.labels(), ["Turn sound off"]);
  // Sound starts with that first tap: every effect is asked for, none waited for.
  assert.deepEqual(open.page.played(), [], "nothing has had time to load");
  await open.page.settle();
  assert.equal(open.app.sound.buffers.size, 10);
  assert.equal(
    open.document.getElementById("status").textContent,
    "Throw 1 of 3. Drag back and let go.",
  );
});

test("a drag back shows its aim and, let go, throws the fan", async () => {
  const open = await opened();
  press(open, "Play 3 throws");
  await open.page.settle();
  const { aim, up } = dragIt(open);
  open.app.draw();
  const shown = open.app.shown().aim;
  const close = (a, b) =>
    assert.ok(
      Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9,
      `${a.x}, ${a.y}`,
    );
  close(shown.from, aim.from);
  close(shown.to, aim.to);
  assert.equal(shown.dots.length, 12);
  assert.equal(open.game.simulation.launched, false, "not until he lets go");
  up();
  assert.equal(open.game.simulation.launched, true);
  assert.equal(open.box.dataset.screen, "flying");
  // The page reads what happened on its next tick, and sounds it.
  assert.deepEqual(open.page.played(), []);
  open.app.advance(1 / 60);
  assert.deepEqual(open.page.played(), ["launch"]);
  open.app.draw();
  assert.equal(open.app.shown().aim, null, "the aim goes with the throw");
});

test("a drag too short to be a throw lets nothing fly", async () => {
  const open = await opened();
  press(open, "Play 3 throws");
  const { canvas } = open;
  canvas.dispatch("pointerdown", {
    pointerId: 1,
    isPrimary: true,
    clientX: 100,
    clientY: 400,
  });
  canvas.dispatch("pointermove", { pointerId: 1, clientX: 101, clientY: 400 });
  canvas.dispatch("pointerup", { pointerId: 1, clientX: 101, clientY: 400 });
  assert.equal(open.game.simulation.launched, false);
  assert.equal(open.game.screen, "ready");
  // Nor does a second finger, or a drag begun while he flies.
  canvas.dispatch("pointerdown", {
    pointerId: 1,
    isPrimary: false,
    clientX: 100,
    clientY: 400,
  });
  open.app.draw();
  assert.equal(open.app.shown().aim, null);
});

test("a thrown fan flies, the lot reacts, the card says its score and sounds its jingle", async () => {
  const open = await opened();
  press(open, "Play 3 throws");
  await open.page.settle();
  dragIt(open).up();
  // Mid-flight he is off the vehicle, and the camera has not moved left.
  open.app.advance(0.3);
  assert.ok(open.game.simulation.centerOfMass().x > 60);
  assert.ok(open.app.left() >= -25);
  toCard(open);
  const card = open.game.card;
  assert.ok(card, "the card is up");
  assert.match(
    open.document.getElementById("status").textContent,
    /^BREAK! [\d,]+ points\.$/,
  );
  assert.deepEqual(open.labels(), ["Turn sound off", "Next throw"]);
  // What the throw sounded, in order: the hit, the crowd, and the card's jingle.
  const sounded = open.page.played();
  const at = (name) => sounded.indexOf(name);
  assert.ok(at("smash") > at("launch"), sounded.join(", "));
  assert.ok(at("cheer") > at("smash"), sounded.join(", "));
  assert.equal(sounded.at(-1), "goodJingle", sounded.join(", "));
  assert.equal(sounded.filter((name) => name === "launch").length, 1);
});

test("three throws reach the ending, which hands the page back and starts over", async () => {
  const open = await opened();
  press(open, "Play 3 throws");
  for (let number = 1; number <= 3; number += 1) {
    assert.equal(open.game.number, number);
    dragIt(open).up();
    toCard(open);
    // The third card's button finishes the demo rather than starting another.
    press(open, number < 3 ? "Next throw" : "Finish");
  }
  assert.equal(open.game.screen, "ending");
  const body = open.document.querySelector("body").classList;
  assert.ok(!body.contains("playing"), "the page below is back");
  assert.equal(open.box.dataset.screen, "ending");
  assert.deepEqual(open.labels(), [
    "Turn sound off",
    "Get the game, $1.99",
    "Play again",
    "See the full game",
  ]);
  const store = open.document.querySelector(".buy").getAttribute("href");
  assert.equal(control(open, "Get the game").getAttribute("href"), store);
  assert.match(
    open.document.getElementById("status").textContent,
    /^3 throws down\. [0-3] of 3 tables broken\. Total [\d,]+ points\.$/,
  );
  // Snow still falls over the third throw's lot behind the ending.
  open.app.draw();
  assert.ok(open.app.shown().snow.length > 300);

  press(open, "Play again");
  assert.equal(open.game.screen, "ready");
  assert.equal(open.game.number, 1);
  assert.equal(open.game.total, 0);
  assert.ok(body.contains("playing"));
});

test("the sound button silences the lot and says so; on again, it sounds again", async () => {
  const open = await opened();
  press(open, "Turn sound off");
  await open.page.settle();
  assert.equal(open.game.sound, false);
  assert.equal(open.app.sound.on, false);
  assert.equal(open.app.sound.master.gain.value, 0);
  assert.deepEqual(open.labels(), [
    "Turn sound on",
    "Play 3 throws",
    "Get the game, $1.99",
    "See the full game",
  ]);
  await open.page.settle();
  press(open, "Turn sound on");
  assert.equal(open.game.sound, true);
  assert.equal(open.app.sound.master.gain.value, 0.7);
  // This press blips: its sound is in by now.
  assert.deepEqual(open.page.played(), ["blip"]);
});

test("a hidden page hushes the sound and lets go of a drag under way", async () => {
  const open = await opened();
  press(open, "Play 3 throws");
  const { up } = dragIt(open);
  const { document } = open;
  document.hidden = true;
  document.dispatch("visibilitychange");
  assert.equal(open.app.sound.context.state, "suspended");
  up();
  assert.equal(
    open.game.simulation.launched,
    false,
    "the drag was let go first",
  );
  document.hidden = false;
  document.dispatch("visibilitychange");
  assert.equal(open.app.sound.context.state, "running");
});

test("asked for less motion, the lot still gets its effects but does not shake", async () => {
  const still = await opened({ reduced: true });
  const moving = await opened();
  for (const open of [still, moving]) {
    press(open, "Play 3 throws");
    dragIt(open).up();
    open.app.advance(1);
    open.app.draw();
  }
  assert.ok(moving.app.shown().shake !== undefined);
  assert.ok(
    still.app.shown().shake === undefined || still.app.shown().shake === null,
  );
  // Everything else is the same throw.
  assert.deepEqual(
    still.game.card ?? still.game.outcome,
    moving.game.card ?? moving.game.outcome,
  );
});

test("the stage follows the box the game is given, not the window", async () => {
  const open = await opened();
  assert.equal(
    open.page.window.observers.length,
    1,
    "it watches for the box changing",
  );
  open.document.getElementById("stage").clientWidth = 667;
  open.document.getElementById("stage").clientHeight = 375;
  open.app.resize();
  assert.equal(open.app.view().upright, false);
  assert.deepEqual(
    [open.canvas.width, open.canvas.height],
    [open.app.view().width, open.app.view().height],
  );
  assert.equal(open.controls().length, 4, "the controls are laid out again");
});

test("a page that cannot load says so, and leaves the way onward", async () => {
  const page = fakePage({ missing: ["./assets/game.json"] });
  const app = await start({ document: page.document, window: page.window });
  assert.equal(app, null, "there is no game to drive");
  assert.ok(
    !page.document.getElementById("game").classList.contains("ready"),
    "nothing is shown as a game",
  );
  const wait = page.document.getElementById("wait");
  assert.match(wait.textContent, /could not load/);
  assert.equal(wait.querySelector("a").getAttribute("href"), "#more");
});

test("a keyboard keeps its place among the controls; a pointer's focus is left alone", async () => {
  const open = await opened();
  // By pointer: nothing is focused to begin with, and pressing keeps it that way.
  press(open, "Play 3 throws");
  assert.equal(open.document.activeElement, null);
  // By keyboard: the rebuilt controls take the focus back, on the same button.
  const sound = control(open, "Turn sound off");
  sound.byKeyboard = true;
  sound.focus();
  press(open, "Turn sound off");
  const again = control(open, "Turn sound on");
  assert.equal(open.document.activeElement, again, "still on the sound button");
  assert.ok(again !== sound, "a new element, the old one being gone");
});

/** What the big pixel font draws for `words`, `scale` times over, as RGBA
 *  bytes: worked out from the exported letter rows by hand. */
function letteringOf(words, scale, [red, green, blue]) {
  const { big } = JSON.parse(
    readFileSync(new URL("../assets/game.json", import.meta.url)),
  ).fonts;
  // A letter is five wide with a pixel between letters; seven rows.
  const width = (words.length * 6 - 1) * scale;
  const bytes = new Uint8ClampedArray(width * 7 * scale * 4);
  const drop = (at, row, column) => {
    const from = ((row + at) * width + column) * 4;
    bytes.set([red, green, blue, 255], from);
  };
  [...words].forEach((letter, at) =>
    (big[letter] ?? "").split("/").forEach((line, y) =>
      [...line].forEach((dot, x) => {
        if (dot !== "X") return;
        for (let down = 0; down < scale; down += 1)
          for (let across = 0; across < scale; across += 1)
            drop(down, y * scale, (at * 6 + x) * scale + across);
      }),
    ),
  );
  return bytes;
}

test("a heading below the game is lettered in the game's own font, over its words", async () => {
  const page = fakePage();
  const heading = page.document.getElementById("more").querySelector("h2");
  const said = heading.textContent;
  // The column an iPhone 15 leaves beside its margins.
  heading.clientWidth = 350;
  const app = await start({ document: page.document, window: page.window });
  const [lettering, words] = heading.children;
  assert.equal(lettering.tagName, "CANVAS");
  assert.equal(
    lettering.getAttribute("aria-hidden"),
    "true",
    "the lettering is not read aloud",
  );
  assert.ok(words.classList.contains("unseen"), "its words are");
  assert.equal(words.textContent, said);
  // 113 game pixels wide: nineteen letters and spaces, six pixels each, less
  // one. Three times over is the most that fits whole.
  assert.deepEqual(
    [lettering.width, lettering.height, lettering.style.width],
    [339, 21, "339px"],
  );
  assert.deepEqual(
    [...lettering.painted.data],
    [...letteringOf("THE REST OF THE LOT", 3, [0xfa, 0xcc, 0x3c])],
  );

  // A wide page gets it five times over; a narrow one, once.
  heading.clientWidth = 1000;
  app.resize();
  const wide = heading.querySelector("canvas");
  assert.deepEqual(
    [wide.width, wide.height, wide.style.width],
    [565, 35, "565px"],
  );
  heading.clientWidth = 80;
  app.resize();
  const narrow = heading.querySelector("canvas");
  assert.deepEqual([narrow.width, narrow.height], [113, 7]);
  assert.equal(heading.children.length, 2, "the words are not doubled");
  assert.equal(heading.querySelector("span").textContent, said);
});

test("a heading hidden while the demo is played keeps its lettering, and fits the column again after", async () => {
  const open = await opened();
  const canvas = () =>
    open.document.getElementById("more").querySelector("h2 canvas");
  const heading = open.document.getElementById("more").querySelector("h2");
  heading.clientWidth = 350;
  open.app.resize();
  assert.equal(canvas().width, 339);

  // From PLAY until the ending the page below is hidden, and a hidden element
  // has no room.
  press(open, "Play 3 throws");
  heading.clientWidth = 0;
  open.app.resize();
  assert.equal(canvas().width, 339, "not lettered again, to nothing");
  // The page is turned sideways meanwhile: shown again at the ending, in a
  // column twice as wide.
  for (let thrown = 1; thrown <= 3; thrown += 1) {
    dragIt(open).up();
    toCard(open);
    if (thrown === 3) heading.clientWidth = 700;
    press(open, thrown < 3 ? "Next throw" : "Finish");
  }
  assert.equal(open.game.screen, "ending");
  assert.equal(canvas().width, 565, "as large as whole pixels allow");
});

test("the atlas is asked for before the browser is told to decode it", async () => {
  // An image that has no src yet has nothing to decode: a browser rejects,
  // and every visitor would read that the demo could not load.
  const page = fakePage();
  const app = await start({ document: page.document, window: page.window });
  assert.ok(app, "the atlas loaded");
  assert.deepEqual(page.imageCalls, ["src", "decode"]);
});

test("an atlas the browser will not decode still loads, so long as it arrived", async () => {
  // A browser short of memory refuses to decode an image it has. Its pixels
  // are read back off a canvas later anyway, so what arrived is enough.
  const page = fakePage({ undecodable: true });
  const app = await start({ document: page.document, window: page.window });
  assert.ok(app, "the page is up");
  // Nothing was said about it: the page waits as it always does.
  assert.doesNotMatch(
    page.document.getElementById("wait").textContent,
    /could not load/,
  );
});

test("an atlas that never arrives says so", async () => {
  const page = fakePage({ missing: ["./assets/sprites.png"] });
  const app = await start({ document: page.document, window: page.window });
  assert.equal(app, null, "there is no game to drive");
  assert.match(
    page.document.getElementById("wait").textContent,
    /could not load/,
  );
});

test("a phone turned in mid-throw keeps the throw in view, and a window that only changes shape keeps its place", async () => {
  const open = await opened();
  const stage = open.document.getElementById("stage");
  const shape = (width, height) => {
    stage.clientWidth = width;
    stage.clientHeight = height;
    open.app.resize();
  };
  const sees = (what) => {
    const { width } = open.app.view();
    const left = open.app.left();
    const x = what().x;
    return x >= left && x <= left + width;
  };
  press(open, "Play 3 throws");
  dragIt(open).up();
  // Just after the hit, and with the camera where it comes to rest.
  for (let i = 0; i < 100 && open.game.outcome === null; i += 1)
    open.app.advance(0.1);
  assert.notEqual(open.game.outcome, null);
  for (let i = 0; i < 60; i += 1) open.app.draw();
  assert.ok(
    sees(() => open.game.simulation.centerOfMass()),
    "upright",
  );
  shape(667, 375);
  assert.equal(open.app.view().upright, false);
  assert.ok(
    sees(() => open.game.simulation.centerOfMass()),
    "sideways",
  );
  shape(390, 664);
  assert.equal(open.app.view().upright, true);
  assert.ok(
    sees(() => open.game.simulation.centerOfMass()),
    "upright again: in view at once, not after a pan from the far left",
  );
  // The same way up in another shape: where it was, a step nearer where it goes.
  const before = open.app.left();
  shape(430, 932);
  assert.ok(
    Math.abs(open.app.left() - before) <= 2,
    `from ${before} to ${open.app.left()}`,
  );
});
