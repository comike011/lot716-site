// The page: it loads the game, paces it by the clock, draws each frame into
// the canvas and listens to the player. The clock and the drag are plain
// functions and classes, so Node tests them; start() is given its page the
// same way, and runs on a stand-in in tests.
import { cameraX, stage } from "./camera.js";
import { Effects, listen } from "./fx.js";
import { Game } from "./game.js";
import { paintStage } from "./paint.js";
import { Art, Pixels, color, fromRGBA, textWidth } from "./pixels.js";
import { aimPreview, launchVelocity } from "./rules/aim.js";
import { grouped } from "./rules/score.js";
import { controls, layout } from "./screens.js";
import { Sound } from "./sound.js";
import { seededRandom } from "./throw.js";

const TICK = 1 / 60;
/** How many dots of the arc the aim shows. */
const AIM_DOTS = 12;

/** How many ticks to run for a frame `delta` seconds long, and what is left. */
export function advanceFrame(delta, accumulator, rules) {
  const tick = 1 / 60;
  if (Math.abs(delta - tick) <= tick * rules.frameTolerance + Number.EPSILON)
    return { ticks: 1, accumulator: Math.max(0, accumulator) };
  const total = Math.max(0, accumulator) + Math.max(0, delta);
  const available = Math.floor(total / tick);
  const ticks = Math.min(rules.maxTicks, available);
  return {
    ticks,
    accumulator: available > rules.maxTicks ? 0 : total - ticks * tick,
  };
}

/**
 * A pointer on the canvas, as a point in the lot: x from the design area's
 * left edge and y up from the ground. `box` is the canvas's rectangle on the
 * page and `camera` the lot's x at the canvas's left edge.
 */
export function toLot(clientX, clientY, box, view, camera) {
  return {
    x: ((clientX - box.left) * view.width) / box.width + camera,
    y: view.groundY - ((clientY - box.top) * view.height) / box.height,
  };
}

/** A drag under way on the lot: where the pointer went down and where it is. */
export class Drag {
  constructor(id, at) {
    this.id = id;
    this.from = at;
    this.to = at;
  }

  /** Follows the pointer that went down; any other pointer moves nothing. */
  move(id, at) {
    if (id === this.id) this.to = at;
  }

  /** How far it has come, in game pixels. */
  get length() {
    return Math.hypot(this.from.x - this.to.x, this.from.y - this.to.y);
  }

  /** What drawLot draws for it: the arc's dots from `center`, and the finger. */
  aim(center, tuning, gravity) {
    const velocity = launchVelocity(this.from, this.to, tuning);
    return {
      from: this.from,
      to: this.to,
      dots: aimPreview(center, velocity, {
        gravity,
        groundY: 0,
        fraction: tuning.launch.previewFraction,
        count: AIM_DOTS,
      }),
    };
  }

  /** The throw it makes, or null while it is too short to count. */
  release(tuning) {
    return this.length < tuning.launch.minDragPx
      ? null
      : launchVelocity(this.from, this.to, tuning);
  }
}

/** What the status line says for the screen that is up. */
export function statusLine(game) {
  const of = game.scenes.length;
  switch (game.screen) {
    case "title":
      return `Lot 716. Play ${of} throws.`;
    case "ready":
      return `Throw ${game.number} of ${of}.${game.prompt ? " Drag back and let go." : ""}`;
    case "flying":
      return `Throw ${game.number} of ${of}.`;
    case "card":
      return game.card?.total > 0
        ? `${game.card.headline} ${grouped(game.card.total)} points.`
        : `${game.card?.headline ?? ""}. No points.`;
    case "ending":
      return `${of} throws down. ${game.broken} of ${of} tables broken. Total ${grouped(game.total)} points.`;
  }
  return "";
}

async function json(window, url) {
  const response = await window.fetch(url);
  if (!response.ok) throw new Error(`could not load ${url}`);
  return response.json();
}

function image(window, url) {
  return new Promise((resolve, reject) => {
    const picture = new window.Image();
    const failed = () => reject(new Error(`could not load ${url}`));
    const hasSize = () => (picture.naturalWidth ?? picture.width) > 0;
    // decode() refused, or there is none. A browser short of memory refuses an
    // image it has; the pixels are read back off a canvas later anyway, so
    // what arrived is enough. What never came is a failed load.
    const refused = () => {
      if (picture.complete) {
        if (hasSize()) resolve(picture);
        else failed();
      } else {
        picture.onload = () => resolve(picture);
        picture.onerror = failed;
      }
    };
    // Asked for first: until it has its address, an image has nothing to
    // decode, and a browser says so by refusing.
    picture.src = url;
    if (picture.decode) picture.decode().then(() => resolve(picture), refused);
    else refused();
  });
}

/**
 * How many times over a line `width` game pixels wide is drawn in a column
 * `room` pixels wide: the most that fits whole, and never more than five.
 */
export function headingScale(width, room) {
  return Math.max(1, Math.min(5, Math.floor(room / width)));
}

/**
 * Letters a heading below the game in the game's own font, in the color
 * `fill`. A picture goes over the words; the words stay, out of sight, for
 * whoever has the page read aloud. Asked again after a resize, it is drawn
 * again, to fit the column it is in.
 */
function letterHeading(document, heading, font, fill) {
  const words = heading.textContent.trim().toUpperCase();
  const width = textWidth(words, font);
  if (width <= 0) return;
  // Hidden, as the page below is while the demo is played, it has no room: it
  // keeps the lettering it has until it is shown again.
  if (heading.clientWidth <= 0) return;
  const scale = headingScale(width, heading.clientWidth);
  let lettering = heading.querySelector("canvas");
  if (!lettering) {
    lettering = document.createElement("canvas");
    lettering.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.className = "unseen";
    text.textContent = heading.textContent;
    heading.replaceChildren(lettering, text);
  }
  const rows = Object.values(font)[0].split("/").length;
  lettering.width = width * scale;
  lettering.height = rows * scale;
  // Its height follows from the picture's own shape.
  lettering.style.width = `${lettering.width}px`;
  const pixels = new Pixels(lettering.width, lettering.height);
  pixels.text(words, 0, 0, fill, { font, scale });
  const context = lettering.getContext("2d");
  const image = context.createImageData(pixels.width, pixels.height);
  new Uint32Array(image.data.buffer).set(pixels.data);
  context.putImageData(image, 0, 0);
}

/** The atlas as pixels: read back off a scratch canvas. */
function pixelsOf(document, picture) {
  const scratch = document.createElement("canvas");
  scratch.width = picture.naturalWidth ?? picture.width;
  scratch.height = picture.naturalHeight ?? picture.height;
  const context = scratch.getContext("2d", { willReadFrequently: true });
  context.drawImage(picture, 0, 0);
  const { data } = context.getImageData(0, 0, scratch.width, scratch.height);
  return new Pixels(scratch.width, scratch.height, fromRGBA(data));
}

/**
 * Starts the page and runs it until the tab closes.
 *
 *   document, window   the page; a test passes stand-ins
 *   random             the game's source of chance, so a test repeats
 *
 * It puts the game on the page and returns what a test drives it by: the
 * game, the sound and the effects, the view and the camera, and `tick`,
 * `draw`, `advance` and `resize`. If the game cannot be
 * loaded, `#wait` says so and nothing is returned; anything else that goes
 * wrong is thrown, for the console and the tests to show.
 */
export async function start({
  document,
  window,
  random = seededRandom(Date.now()),
} = {}) {
  let loaded;
  try {
    if (!window.planck) throw new Error("Planck did not load");
    loaded = await Promise.all([
      json(window, "./demo.json"),
      json(window, "./assets/game.json"),
      json(window, "./assets/sprites.json"),
      image(window, "./assets/sprites.png"),
    ]);
    // The store's address is written once, in the page: here it is only read.
    if (!document.querySelector(".buy"))
      throw new Error("no link to the store");
  } catch {
    // Slow or failed: the page below still says what the game is.
    const wait = document.getElementById("wait");
    const onward = wait.querySelector("a");
    wait.textContent = "The demo could not load. ";
    if (onward) wait.append(onward);
    return null;
  }
  const [config, data, places, atlas] = loaded;
  const art = new Art(places, pixelsOf(document, atlas));
  return run({ document, window, random, config, data, art });
}

function run({ document, window, random, config, data, art }) {
  const box = document.getElementById("game");
  const canvas = box.querySelector("canvas");
  const controlsBox = document.getElementById("controls");
  const status = document.getElementById("status");
  const store = document.querySelector(".buy").getAttribute("href");
  const body = document.querySelector("body");
  const { tuning, colors, fonts, scenes, results, labels } = data;
  const still = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const game = new Game({
    planck: window.planck,
    tuning,
    config,
    scenes,
    results,
    labels,
    random,
  });
  // The effects draw their own numbers, so what they do never moves the fan.
  const effects = new Effects({ tuning, colors, random: Math.random });
  const sound = new Sound(tuning.sound.volume, {
    Context: window.AudioContext ?? window.webkitAudioContext,
    fetch: window.fetch?.bind(window),
  });

  const context = canvas.getContext("2d");
  let view = null;
  let imageData = null;
  let words = null;
  let pixels = null;
  /** The lot's x at the left edge of the lot's window. */
  let camera = 0;
  let drag = null;
  let shownScreen = null;
  /** The screen the controls were last built for. */
  let builtFor = null;
  /** The last lot drawn, for whoever wants to look at it. */
  let shown = null;

  /** Where the camera is this frame: the page moves it every frame. */
  function follow(ease = config.cameraEase) {
    const simulation = game.simulation;
    camera = cameraX({
      stage: view,
      mode: !simulation.launched
        ? "aiming"
        : game.outcome === null
          ? "flight"
          : "contact",
      previous: camera,
      fanX: simulation.centerOfMass().x,
      tableX: tuning.grayBox.tableX,
      platformX: 40,
      ease,
    });
    return camera;
  }

  function resize() {
    const wasUpright = view?.upright;
    // The box the game is given, with the safe area already taken out.
    view = stage(
      document.getElementById("stage").clientWidth,
      document.getElementById("stage").clientHeight,
      window.devicePixelRatio || 1,
      config.stage,
    );
    canvas.width = view.width;
    canvas.height = view.height;
    canvas.style.width = `${view.cssWidth}px`;
    canvas.style.height = `${view.cssHeight}px`;
    pixels = new Pixels(view.width, view.height);
    imageData = context.createImageData(view.width, view.height);
    words = new Uint32Array(imageData.data.buffer);
    drag = null;
    // A phone turned over is shown at once where it should be looking; a box
    // that only changed shape keeps its place and goes on from there.
    follow(wasUpright === view.upright ? config.cameraEase : 1);
    putControls();
    letterHeadings();
  }

  /** The headings below the game, lettered to fit the column they are in. */
  function letterHeadings() {
    for (const heading of document.querySelectorAll("[data-pixels]"))
      letterHeading(document, heading, fonts.big, color(colors.gold));
  }

  /** The buttons: drawn on the canvas, with real ones over them to press. */
  function putControls() {
    // The controls are rebuilt. Someone using a keyboard must not lose their
    // place with them; a pointer's focus is left where the browser put it.
    const focused = document.activeElement;
    const held = [...controlsBox.children].indexOf(focused);
    const byKeyboard =
      held >= 0 && Boolean(focused.matches?.(":focus-visible"));
    const css = view.css;
    const place = (element, { x, y, w, h }) => {
      element.style.left = `${x * css}px`;
      element.style.top = `${y * css}px`;
      element.style.width = `${w * css}px`;
      element.style.height = `${h * css}px`;
      return element;
    };
    const over = overlay();
    const list = controls({ ...over, layout: layout(view, over) });
    controlsBox.replaceChildren(
      ...list.map((control) => {
        const link = control.action === "buy" || control.action === "more";
        const element = document.createElement(link ? "a" : "button");
        element.textContent = control.label;
        if (control.action === "buy") element.href = store;
        if (control.action === "more") element.href = "#more";
        if (!link) element.addEventListener("click", () => act(control.action));
        return place(element, control);
      }),
    );
    // They stay on the one they were on, or move to the new screen's first.
    const to =
      controlsBox.children[builtFor === game.screen ? Math.max(held, 0) : 0];
    builtFor = game.screen;
    if (byKeyboard) to?.focus({ preventScroll: true });
  }

  /** A control was pressed: every one is a tap, so it may start the sound. */
  function act(action) {
    sound.unlock();
    sound.effect("blip");
    if (action === "sound") {
      sound.toggle();
      game.setSound(sound.on);
      // The button's own words change with it.
      putControls();
    } else game.press(action);
    sync();
  }

  function overlay() {
    return { ...game.overlay(), data };
  }

  /** Keeps the page and the lot's words in step with the game. */
  function sync() {
    if (game.screen !== shownScreen) {
      shownScreen = game.screen;
      box.dataset.screen = game.screen;
      // From PLAY until the ending the page holds still and the rest is hidden.
      const playing = game.screen !== "title" && game.screen !== "ending";
      body.classList.toggle("playing", playing);
      putControls();
      // Shown again, the headings are lettered for the column they now have.
      if (!playing) letterHeadings();
    }
    const line = statusLine(game);
    if (status.textContent !== line) status.textContent = line;
  }

  /** One sixtieth of a second of the game. */
  function tick() {
    game.tick();
    listen(effects, game, (name) => sound.effect(name));
    sync();
  }

  /** Paints the stage as it is now. */
  function draw() {
    follow();
    shown = paintStage(pixels, {
      view,
      art,
      game,
      effects,
      data,
      camera: view.upright ? camera - view.ox : camera,
      aim: drag
        ? drag.aim(
            game.simulation.centerOfMass(),
            tuning,
            game.simulation.ragdoll.gravityPx,
          )
        : null,
      still: still(),
    });
    words.set(pixels.data);
    context.putImageData(imageData, 0, 0);
  }

  // The clock: fixed ticks, and a stall only ever catches up three of them.
  let last = null;
  let accumulator = 0;
  function frame(now) {
    window.requestAnimationFrame(frame);
    if (document.hidden) {
      last = null;
      return;
    }
    const delta = last === null ? 0 : (now - last) / 1000;
    last = now;
    const advanced = advanceFrame(delta, accumulator, config.clock);
    accumulator = advanced.accumulator;
    for (let count = 0; count < advanced.ticks; count += 1) tick();
    draw();
  }

  // Fingers
  const point = (event) =>
    toLot(
      event.clientX,
      event.clientY,
      canvas.getBoundingClientRect(),
      view,
      follow(),
    );
  canvas.addEventListener("pointerdown", (event) => {
    sound.unlock();
    if (game.screen !== "ready" || drag || !event.isPrimary || event.button > 0)
      return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    drag = new Drag(event.pointerId, point(event));
  });
  canvas.addEventListener("pointermove", (event) =>
    drag?.move(event.pointerId, point(event)),
  );
  canvas.addEventListener("pointerup", (event) => {
    sound.unlock();
    if (!drag || event.pointerId !== drag.id) return;
    drag.move(event.pointerId, point(event));
    const velocity = drag.release(tuning);
    drag = null;
    if (velocity) {
      game.launch(velocity);
      // At once, not at the next tick: the canvas stops taking the gesture now.
      sync();
    }
  });
  const cancel = (event) => {
    if (drag && event.pointerId === drag.id) drag = null;
  };
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("lostpointercapture", cancel);
  // Holding the lot must never bring up a menu.
  for (const type of ["contextmenu", "gesturestart"])
    canvas.addEventListener(type, (event) => event.preventDefault(), {
      passive: false,
    });
  document.addEventListener("visibilitychange", () => {
    drag = null;
    last = null;
    accumulator = 0;
    sound.hide(document.hidden);
  });

  function advance(seconds) {
    for (let count = Math.round(seconds / TICK); count > 0; count -= 1) tick();
  }

  if (window.ResizeObserver) new window.ResizeObserver(resize).observe(box);
  else window.addEventListener("resize", resize);
  resize();
  sync();
  box.classList.add("ready");
  window.requestAnimationFrame(frame);

  return {
    game,
    sound,
    effects,
    view: () => view,
    /** The lot's x at the canvas's left edge, as last drawn. */
    left: () => (view.upright ? camera - view.ox : camera),
    shown: () => shown,
    tick,
    draw,
    advance,
    resize,
  };
}

if (typeof document !== "undefined")
  start({ document, window }).catch((error) =>
    console.error("The demo could not start.", error),
  );
