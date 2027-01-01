// Sound on the page: the game's own effects and nothing else, each an 8-bit
// WAV in assets/, at the volume the game's tuning sets. After the model of
// twoforfive-site's sound.js.

/** The effects, by name: `assets/sfx_<name>.wav`. */
export const EFFECTS = [
  "launch",
  "smash",
  "boink",
  "flip",
  "thud",
  "plant",
  "cheer",
  "goodJingle",
  "sadJingle",
  "blip",
];

/**
 * Sound, once a tap allows it. Nothing waits for it: on a bad signal, or
 * with audio blocked, the lot simply plays silently.
 */
export class Sound {
  /**
   *   volume   tuning.sound.volume, from 0 to 1
   *   Context  the browser's audio constructor; a test passes a stand-in
   *   fetch    a test's stand-in for the page's fetch
   */
  constructor(volume, { Context = null, fetch: load = null } = {}) {
    this.volume = volume;
    this.Context = Context;
    this.load = load;
    this.on = true;
    this.hidden = false;
    this.context = null;
    this.buffers = new Map();
  }

  /** Call from every tap: browsers only let sound start from one. */
  unlock() {
    if (!this.context) {
      const Context =
        this.Context ??
        globalThis.AudioContext ??
        globalThis.webkitAudioContext;
      if (!Context) return;
      try {
        this.context = new Context();
      } catch {
        // Too many contexts, or audio blocked: the lot goes on without it.
        return;
      }
      this.master = this.context.createGain();
      this.master.gain.value = this.on ? this.volume : 0;
      this.master.connect(this.context.destination);
      for (const name of EFFECTS) this.#load(name);
    }
    if (this.context.state !== "running" && !this.hidden)
      Promise.resolve(this.context.resume()).catch(() => {});
  }

  toggle() {
    this.on = !this.on;
    if (this.master) this.master.gain.value = this.on ? this.volume : 0;
  }

  /** The page went to the background, or came back. */
  hide(hidden) {
    this.hidden = hidden;
    if (!this.context) return;
    const change = hidden ? this.context.suspend() : this.context.resume();
    Promise.resolve(change).catch(() => {});
  }

  /** Plays one of `EFFECTS`, if its sound is in; otherwise nothing. */
  effect(name) {
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.start();
  }

  async #load(name) {
    try {
      const file = await (this.load ?? globalThis.fetch)(
        `./assets/sfx_${name}.wav`,
      );
      const data = await file.arrayBuffer();
      // The callback form: older Safari has no promise here.
      const buffer = await new Promise((done, fail) =>
        this.context.decodeAudioData(data, done, fail)?.catch(fail),
      );
      this.buffers.set(name, buffer);
    } catch {
      // No sound for this one; the lot goes on without it.
    }
  }
}
