// A stand-in for the browser, just enough page for js/main.js to run in Node.
// It reads the real index.html, serves the real files, and holds real pixels;
// what it lacks is a screen. Tests drive it by hand, a frame at a time.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { rgbaOf } from "../js/pixels.js";
import { readPng } from "../tools/png.js";

const require = createRequire(import.meta.url);
const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root));
/** Tags that close themselves. */
const VOID = new Set(["meta", "link", "img", "br", "input", "hr", "source"]);
const attr = (text) =>
  Object.fromEntries(
    [...text.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value]) => [
      name,
      value ?? "",
    ]),
  );

/** An element: what main.js uses of one, and no more. */
export class Element {
  constructor(tag, document) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = document;
    this.style = {
      setProperty: (name, value) => {
        this.style[name] = value;
      },
    };
    this.attributes = Object.create(null);
    this.listeners = Object.create(null);
    this.children = [];
    this.parentNode = null;
    this.dataset = Object.create(null);
    this.className = "";
    this.textContent = "";
    this.clientWidth = 0;
    this.clientHeight = 0;
    this.width = 0;
    this.height = 0;
    this.paints = 0;
  }
  get id() {
    return this.attributes.id ?? "";
  }
  get href() {
    return this.attributes.href ?? "";
  }
  set href(value) {
    this.attributes.href = String(value);
  }
  get hidden() {
    return "hidden" in this.attributes;
  }
  get classList() {
    const element = this;
    const names = () => new Set(element.className.split(" ").filter(Boolean));
    const write = (next) => {
      element.className = [...next].join(" ");
    };
    return {
      toggle(name, on) {
        const next = names();
        const want = on ?? !next.has(name);
        if (want) next.add(name);
        else next.delete(name);
        write(next);
        return want;
      },
      contains: (name) => names().has(name),
      add: (...list) => write(new Set([...names(), ...list])),
      remove: (...list) =>
        write(new Set([...names()].filter((name) => !list.includes(name)))),
    };
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  addEventListener(type, handler) {
    (this.listeners[type] ??= []).push(handler);
  }
  /** Calls what listens for `type`, as the browser would. */
  dispatch(type, event = {}) {
    const sent = { type, defaultPrevented: false, ...event };
    sent.preventDefault = () => {
      sent.defaultPrevented = true;
    };
    for (const handler of this.listeners[type] ?? []) handler(sent);
    return sent;
  }
  /** A press: what a tap on a real button ends as. */
  click() {
    return this.dispatch("click");
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node.parentNode)
        node.parentNode.children.splice(
          node.parentNode.children.indexOf(node),
          1,
        );
      node.parentNode = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes) {
    for (const old of this.children) old.parentNode = null;
    this.children = [];
    this.append(...nodes);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  /** Tags, classes and ids, down the tree. */
  querySelectorAll(selector) {
    const found = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (matches(child, selector)) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }
  getElementById(id) {
    return this.querySelector(`#${id}`);
  }
  /** Where the canvas sits: at the stage's corner, as big as its style says. */
  getBoundingClientRect() {
    const size = (rule) => Number.parseFloat(rule) || 0;
    return {
      left: 0,
      top: 0,
      width: size(this.style.width),
      height: size(this.style.height),
    };
  }
  setPointerCapture(id) {
    this.captured = id;
  }
  releasePointerCapture() {
    this.captured = null;
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  /** The browser says this only of a focus a keyboard gave, or that was asked for. */
  matches(selector) {
    return selector === ":focus-visible" && Boolean(this.byKeyboard);
  }
  getContext(kind) {
    if (kind !== "2d") return null;
    const canvas = this;
    return {
      createImageData: (width, height) => ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
      }),
      putImageData: (image) => {
        canvas.painted = image;
        canvas.paints += 1;
      },
      drawImage: (image) => {
        canvas.image = image;
      },
      getImageData: (_x, _y, width, height) => ({
        width,
        height,
        data: canvas.image.pixels.subarray(0, width * height * 4),
      }),
    };
  }
}
function matches(element, selector) {
  const parts = selector.trim().split(/\s+/);
  const last = parts.at(-1);
  const tag = last.match(/^[a-z][\w-]*/i)?.[0];
  const id = last.match(/#([\w-]+)/)?.[1];
  const classes = [...last.matchAll(/\.([\w-]+)/g)].map(([, name]) => name);
  if (tag && element.tagName !== tag.toUpperCase()) return false;
  // An attribute, set or equal to a value.
  for (const [, name, value] of last.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) {
    if (!(name in element.attributes)) return false;
    if (value !== undefined && element.attributes[name] !== value) return false;
  }
  if (id && element.id !== id) return false;
  const own = new Set(element.className.split(" ").filter(Boolean));
  if (!classes.every((name) => own.has(name))) return false;
  // Ancestors, if the selector names any.
  let above = element.parentNode;
  for (const part of parts.slice(0, -1).reverse()) {
    while (above && !matches(above, part)) above = above.parentNode;
    if (!above) return false;
    above = above.parentNode;
  }
  return true;
}

/** Reads index.html into a document: tags, attributes and words. */
function parse(html) {
  const document = new Element("#document", null);
  document.ownerDocument = document;
  let node = document;
  for (const piece of html.matchAll(
    /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)([^>]*)>|([^<]+)/g,
  )) {
    const [, closing, opening, attributes, text] = piece;
    if (closing) {
      if (node.tagName === closing.toUpperCase()) node = node.parentNode;
    } else if (opening) {
      const child = new Element(opening, document);
      Object.assign(child.attributes, attr(attributes));
      child.className = child.attributes.class ?? "";
      node.append(child);
      if (!VOID.has(opening.toLowerCase())) node = child;
    } else if (text && node.children.length === 0) {
      node.textContent += text;
    }
  }
  return document;
}

/** The browser's audio, with nothing behind it: it remembers what played. */
export class FakeAudio {
  static made = [];
  static played = [];
  constructor() {
    this.state = "suspended";
    this.destination = {};
    FakeAudio.made.push(this);
  }
  createGain() {
    return {
      gain: { value: 1 },
      connect(to) {
        this.to = to;
        return to;
      },
    };
  }
  createBufferSource() {
    const source = {
      buffer: null,
      connect(to) {
        this.to = to;
        return to;
      },
      start() {
        FakeAudio.played.push(bufferName(this.buffer));
      },
    };
    return source;
  }
  decodeAudioData(data, done) {
    queueMicrotask(() => done({ name: data.name }));
    return { catch() {} };
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  suspend() {
    this.state = "suspended";
    return Promise.resolve();
  }
}
const bufferName = (buffer) =>
  String(buffer?.name ?? "")
    .replace(/^.*sfx_/, "")
    .replace(/\.wav$/, "");

/**
 * The page and what hangs off it, sized `width` by `height` CSS pixels on a
 * screen of `dpr` device pixels to one. `missing` lists files the network
 * fails to deliver; `reduced` asks for less motion; `undecodable` is a browser
 * that refuses to decode the atlas though it arrived.
 */
export function fakePage({
  width = 390,
  height = 844,
  dpr = 3,
  missing = [],
  reduced = false,
  undecodable = false,
} = {}) {
  // Each page's sounds are its own.
  FakeAudio.made = [];
  FakeAudio.played = [];
  const document = parse(read("index.html").toString("utf8"));
  Object.defineProperty(document, "hidden", { value: false, writable: true });
  document.activeElement = null;
  document.createElement = (tag) => new Element(tag, document);
  document.getElementById = (id) => document.querySelector(`#${id}`);
  // The box the game is given, safe-area padding already taken out.
  document.getElementById("stage").clientWidth = width;
  document.getElementById("stage").clientHeight = height;

  /** Files on disk, by the address the page asks for. */
  const files = new Map([
    ["./demo.json", "demo.json"],
    ["./assets/game.json", "assets/game.json"],
    ["./assets/sprites.json", "assets/sprites.json"],
    ["./assets/sprites.png", "assets/sprites.png"],
  ]);
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    if (missing.includes(url)) return { ok: false, status: 404 };
    if (/^\.\/assets\/sfx_\w+\.wav$/.test(url))
      return { ok: true, arrayBuffer: async () => ({ name: url }) };
    const file = files.get(url);
    if (!file) throw new Error(`no file for ${url}`);
    return {
      ok: true,
      json: async () => JSON.parse(read(file).toString("utf8")),
      arrayBuffer: async () => read(file),
    };
  };
  /** What the page has asked of the atlas's image, in order. */
  const imageCalls = [];
  /**
   * The atlas as an image: the real picture's pixels. As in a browser, it has
   * nothing to decode until it has been asked for: decode() before src fails.
   */
  class Image {
    source = null;
    arrived = false;
    set src(url) {
      this.source = url;
      imageCalls.push("src");
    }
    get src() {
      return this.source;
    }
    /** True once the browser has all it will get of the image. */
    get complete() {
      return this.arrived;
    }
    decode = async () => {
      imageCalls.push("decode");
      if (!this.source) throw new Error("decode() on an image with no src");
      this.arrived = true;
      if (missing.includes(this.source)) {
        // Nothing came: a browser gives up, then says so.
        queueMicrotask(() => this.onerror?.());
        throw new Error(`no file for ${this.source}`);
      }
      const picture = readPng(read("assets/sprites.png"));
      this.naturalWidth = picture.width;
      this.naturalHeight = picture.height;
      this.pixels = rgbaOf(picture);
      if (undecodable) throw new Error("decoding refused");
    };
  }

  let now = 0;
  let queued = [];
  const window = {
    planck: require("../vendor/planck/planck.min.js"),
    Image,
    fetch,
    devicePixelRatio: dpr,
    AudioContext: FakeAudio,
    matchMedia: (query) => ({
      matches: reduced && /reduced-motion/.test(query),
    }),
    performance: { now: () => now },
    requestAnimationFrame: (callback) => {
      queued.push(callback);
      return queued.length;
    },
    ResizeObserver: class {
      constructor(callback) {
        this.callback = callback;
        window.observers.push(this);
      }
      observe() {}
    },
    observers: [],
  };
  const settle = async () => {
    for (let turn = 0; turn < 12; turn += 1) await Promise.resolve();
  };
  return {
    document,
    window,
    fetch,
    asked,
    imageCalls,
    settle,
    /** What has sounded so far, by name. */
    played: () => [...FakeAudio.played],
    /** Runs `count` display frames of the page's own loop, 60 to a second. */
    async frames(count = 1) {
      const before = FakeAudio.played.length;
      for (let frame = 0; frame < count; frame += 1) {
        now += 1000 / 60;
        const due = queued;
        queued = [];
        for (const callback of due) callback(now);
        await settle();
      }
      return FakeAudio.played.slice(before);
    },
  };
}
