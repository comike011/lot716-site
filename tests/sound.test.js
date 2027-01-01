// Sound on the page: nothing before a tap, nothing waited for, the game's
// own ten effects at the game's own volume.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { EFFECTS, Sound } from "../js/sound.js";

const volume = JSON.parse(
  readFileSync(new URL("../assets/game.json", import.meta.url), "utf8"),
).tuning.sound.volume;

/** What the browser's audio looks like to this page, with nothing behind it. */
class FakeContext {
  static made = [];
  constructor() {
    this.state = "suspended";
    this.destination = {};
    this.decoded = [];
    FakeContext.made.push(this);
  }
  createGain() {
    return {
      gain: { value: 1 },
      to: null,
      connect(to) {
        return (this.to = to);
      },
    };
  }
  createBufferSource() {
    const source = {
      buffer: null,
      started: 0,
      to: null,
      connect(to) {
        return (this.to = to);
      },
      start() {
        this.started += 1;
      },
    };
    FakeContext.started.push(source);
    return source;
  }
  decodeAudioData(data, done) {
    this.decoded.push(data.name);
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
/** A fetch that hands back a named stand-in for each file it is asked for. */
function fakeFetch({ fail = [] } = {}) {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    if (fail.includes(url)) throw new Error(`404 ${url}`);
    return { arrayBuffer: async () => ({ name: url }) };
  };
  return { fetch, asked };
}
const make = (options = {}) => {
  FakeContext.made = [];
  FakeContext.started = [];
  const files = fakeFetch(options);
  const sound = new Sound(volume, { Context: FakeContext, fetch: files.fetch });
  return {
    sound,
    files,
    played: () => FakeContext.started.filter((s) => s.started),
  };
};
/** Lets every file that was asked for arrive. */
const settle = async () => {
  for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
};

test("the ten effects are the ten files in assets/", () => {
  const files = readdirSync(new URL("../assets/", import.meta.url))
    .filter((name) => name.startsWith("sfx_"))
    .map((name) => name.slice(4, -4))
    .sort();
  assert.deepEqual([...EFFECTS].sort(), files);
});

test("nothing loads and nothing plays before a tap", async () => {
  const { sound, files, played } = make();
  sound.effect("launch");
  sound.toggle();
  sound.hide(true);
  assert.equal(FakeContext.made.length, 0, "no audio context yet");
  assert.deepEqual(files.asked, []);
  assert.equal(played().length, 0);
});

test("the first tap starts the audio at the game's volume and asks for every effect", () => {
  const { sound, files } = make();
  sound.unlock();
  const [context] = FakeContext.made;
  assert.equal(context.state, "running", "unlocked");
  assert.equal(sound.master.gain.value, volume);
  assert.equal(sound.master.to, context.destination);
  assert.deepEqual(
    [...files.asked].sort(),
    EFFECTS.map((name) => `./assets/sfx_${name}.wav`).sort(),
  );
  assert.equal(volume > 0 && volume <= 1, true);
});

test("an effect plays once its file is in, through the master and nothing else", async () => {
  const { sound, played } = make();
  sound.unlock();
  await settle();
  assert.equal(played().length, 0, "unlocking plays nothing");
  sound.effect("smash");
  const [one] = played();
  assert.equal(one.buffer.name, "./assets/sfx_smash.wav");
  assert.equal(one.started, 1);
  assert.equal(one.to, sound.master);
  // Nothing waits: an effect with no file is skipped, not held.
  sound.effect("noSuchSound");
  assert.equal(played().length, 1);
});

test("nothing waits for sound: an effect asked for before its file is in is skipped", async () => {
  const { sound, played } = make();
  sound.unlock();
  sound.effect("launch");
  assert.equal(played().length, 0);
  await settle();
  assert.equal(played().length, 0, "and it is not played late");
  sound.effect("launch");
  assert.equal(played().length, 1);
});

test("sound off silences at once and on again brings back the game's volume", async () => {
  const { sound, played } = make();
  sound.unlock();
  sound.toggle();
  assert.equal(sound.on, false);
  assert.equal(sound.master.gain.value, 0);
  await settle();
  sound.effect("cheer");
  assert.equal(played().length, 1, "off is a closed gate, not a skipped sound");
  sound.toggle();
  assert.equal(sound.on, true);
  assert.equal(sound.master.gain.value, volume);
});

test("a hidden page suspends the sound, and a shown one resumes it", () => {
  const { sound } = make();
  sound.hide(true);
  sound.hide(false);
  assert.equal(FakeContext.made.length, 0, "nothing to suspend before a tap");
  sound.unlock();
  const [context] = FakeContext.made;
  sound.hide(true);
  assert.equal(context.state, "suspended");
  // A tap while hidden must not wake it.
  sound.unlock();
  assert.equal(context.state, "suspended");
  sound.hide(false);
  assert.equal(context.state, "running");
});

test("every tap tries the unlock again, and only the first makes the context", () => {
  const { sound, files } = make();
  sound.unlock();
  const [context] = FakeContext.made;
  context.state = "suspended";
  sound.unlock();
  assert.equal(FakeContext.made.length, 1);
  assert.equal(context.state, "running");
  assert.equal(
    files.asked.length,
    EFFECTS.length,
    "the files are asked for once",
  );
});

test("with no audio at all, or a blocked context, the lot plays on in silence", () => {
  const none = new Sound(volume, {});
  none.unlock();
  none.effect("launch");
  none.hide(true);
  assert.equal(none.context, null);
  const Blocked = class {
    constructor() {
      throw new Error(
        "The number of hardware contexts provided (6) is greater than or equal to the maximum bound",
      );
    }
  };
  const blocked = new Sound(volume, { Context: Blocked });
  assert.doesNotThrow(() => blocked.unlock());
  assert.equal(blocked.context, null);
});

test("a file that fails to load is silent, and the rest still play", async () => {
  const { sound, played } = make({ fail: ["./assets/sfx_thud.wav"] });
  sound.unlock();
  await settle();
  sound.effect("thud");
  assert.equal(played().length, 0);
  sound.effect("plant");
  assert.equal(played().length, 1);
});
