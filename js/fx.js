// The game's impact effects and its snow, ported from Juice.swift and
// WeatherFX.swift: splinters, embers, puffs of snow, smoke off his hat, the
// shake, and which sound each moment calls for. Nothing here touches the page,
// so Node runs it in tests and screenshots.
import { broke } from "./rules/judge.js";
import { color } from "./pixels.js";

const TICK = 1 / 60;
/** Straight up: the angle every burst is thrown around. */
const UP = Math.PI / 2;

/** The stage area, in square pixels, that the game's snow counts are for. */
const COUNTED_AREA = 85827;

/**
 * The snow's four kinds, as the game draws them. Over `COUNTED_AREA` square
 * pixels of stage there are `rate` times `per` of the first two and
 * `chunkRate` times `per` of the last two; `fall` and `drift` are in pixels a
 * second, down and to the right.
 */
const KINDS = [
  { of: "rate", per: 5.7, fall: 22, drift: 43, size: 1 },
  { of: "rate", per: 0.82, fall: 38, drift: 38, size: 2 },
  { of: "chunkRate", per: 1.94, fall: 45, drift: 32, sprite: "flake" },
  { of: "chunkRate", per: 0.61, fall: 60, drift: 32, sprite: "bigFlake" },
];

/** Two irrational strides, so no two of a kind's flakes set out together. */
const LANE = 0.6180339887498949;
const PHASE = 1.4142135623730951;
const frac = (value) => value - Math.floor(value);

/**
 * Where the snow is at `time`, from the scene, the field and the time alone.
 *
 * The field is the piece of the lot it falls over, `{ left, right, bottom,
 * top }` in game pixels, y up from the ground. It has as much snow as its area
 * calls for, so the flakes are as thick on a big field as on a small one.
 * Each falls and drifts at its kind's speed and wraps at the field's edges,
 * which is what keeps it a function of the time: nothing is remembered.
 *
 * What comes back is what drawLot's `snow` takes: `{ x, y, size }` for the
 * white squares and `{ x, y, sprite }` for the two flakes, by the scene's own
 * name. A scene without snow gives an empty list.
 */
export function snowfall(scene, field, time) {
  const weather = scene.snow;
  if (!weather) return [];
  const { left, right, bottom, top } = field;
  const width = right - left;
  const height = top - bottom;
  const flakes = [];
  for (const [index, kind] of KINDS.entries()) {
    const count = Math.round(
      (weather[kind.of] * kind.per * width * height) / COUNTED_AREA,
    );
    const across = (kind.drift * time) / width;
    const down = (kind.fall * time) / height;
    for (let n = 0; n < count; n += 1) {
      // The offset keeps the kinds off each other's lanes.
      const lane = frac(n * LANE + index * 0.37);
      const phase = frac(n * PHASE + index * 0.61);
      const flake = {
        x: left + frac(lane + across) * width,
        y: top - frac(phase + down) * height,
      };
      if (kind.sprite) flake.sprite = `${scene.id}.${kind.sprite}`;
      else flake.size = kind.size;
      flakes.push(flake);
    }
  }
  return flakes;
}

/**
 * One tick of the game, as the page and the screenshot tool both read it:
 * the effects move on by the tick first, so their clock and the game's keep
 * step; then every event the game's last tick left is heard, the sounds it
 * calls for go to `sound` one at a time, and none of them is left over. It is
 * called after `game.tick()`, and clears the air on a new throw's first tick.
 */
export function listen(effects, game, sound = () => {}) {
  // A new throw: nothing of the last one is left in the air.
  if (game.screen === "ready" && game.ticks === 1) effects.clear();
  effects.step(TICK, game.simulation.ragdoll.headPosition());
  const stuck = game.simulation.stuck !== null;
  for (const event of game.events)
    for (const name of effects.hear(event, game.scene, stuck)) sound(name);
  game.events.length = 0;
}

/** A number from 0 up to 1 that follows from `seed` and `salt` alone. */
function draw(seed, salt) {
  let value =
    (Math.imul(seed, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  value ^= value >>> 15;
  return value >>> 0;
}
const unit = (seed, salt) => draw(seed, salt) / 4294967296;

/**
 * What one throw leaves in the air and in the ear. It is told what happened,
 * a tick at a time, and keeps the particles; the page draws them and plays
 * the sounds it names. With no `random` given it uses any numbers it likes.
 */
export class Effects {
  /**
   *   tuning, colors  game.json's
   *   random           the source of chance, so a test repeats
   */
  constructor({ tuning, colors, random = Math.random }) {
    this.tuning = tuning;
    this.colors = colors;
    this.random = random;
    this.particles = [];
    this.clock = 0;
    /** The shake under way: how hard, from when, and which of its own. */
    this.shake = null;
    /** The table hit whose pause has not ended: its splinters and embers wait. */
    this.hit = null;
    /** The smoke under way: since when, for how long, and how much has risen. */
    this.smoking = null;
    this.embers = false;
    this.gravity = tuning.physics.gravityMps2 * tuning.physics.pixelsPerMeter;
    this.fill = {
      snow: color(colors.snow),
      smoke: color(colors.smoke),
      ember: [color(colors.ember1), color(colors.ember2)],
    };
  }

  /**
   * A burst of particles: solid squares thrown up around the vertical, each
   * a solid square that flies straight, pulled by gravity. A burst's speed is
   * `speed` give or take half of it and its life `lifetime` give or take a
   * quarter, as the game's are, unless the ranges are given.
   */
  burst(
    at,
    {
      fill,
      count,
      speed,
      speedRange = speed,
      spread,
      lifetime,
      lifetimeRange = lifetime / 2,
      gravity = 0,
    },
  ) {
    for (let n = 0; n < count; n += 1) {
      const angle = UP + (this.random() - 0.5) * spread;
      const pace = speed + (this.random() - 0.5) * speedRange;
      const life = lifetime + (this.random() - 0.5) * lifetimeRange;
      this.particles.push({
        x: at.x,
        y: at.y,
        dx: Math.cos(angle) * pace,
        dy: Math.sin(angle) * pace,
        age: 0,
        life,
        gravity,
        color: fill,
      });
    }
  }

  /**
   * What the throw just did, as the page reads it from the game's events.
   * `scene` is the one being thrown, which says whether its table burns and
   * what color its splinters are; `stuck` is true once he is in the snowbank.
   * Returns the sounds the moment calls for, by name.
   */
  hear(event, scene = null, stuck = false) {
    const { juice, fire, snowbank } = this.tuning;
    const sounds = [];
    const onFire = Boolean(scene?.onFire);
    switch (event.type) {
      case "launch":
        sounds.push("launch");
        break;
      case "hit": {
        if (event.verdict === "break") sounds.push("smash");
        else if (event.verdict === "flip") sounds.push("flip");
        else if (event.verdict === "bounce" || event.verdict === "collapse")
          sounds.push("boink");
        if (!event.onTable) break;
        // The hit pause: the lot jolts on the frozen frame, and the splinters
        // and embers wait for the world to move again.
        const strength = Math.min(
          1,
          Math.max(0, event.force / juice.fullForce),
        );
        this.shake = {
          strength,
          from: this.clock,
          seed: Math.floor(this.random() * 4294967296),
        };
        this.hit = {
          ...event,
          // The splinters are the table top's color; with no scene, nothing shows.
          splinter: color(scene?.look.splinter ?? "#00000000"),
        };
        this.embers =
          onFire && (event.verdict === "break" || event.verdict === "flip");
        if (onFire)
          this.smoking = {
            from: this.clock,
            long: fire.smokeSeconds,
            born: 0,
          };
        break;
      }
      case "resume": {
        const hit = this.hit;
        this.hit = null;
        if (!hit) break;
        if (hit.verdict === "break")
          this.burst(hit.point, {
            fill: hit.splinter,
            count: juice.splinters,
            speed: juice.splinterSpeedPx,
            spread: 0.8 * Math.PI,
            lifetime: 0.9,
            gravity: this.gravity,
          });
        if (this.embers)
          for (const fill of this.fill.ember)
            this.burst(hit.point, {
              fill,
              count: fire.embers / 2,
              speed: fire.emberSpeedPx,
              spread: 0.7 * Math.PI,
              lifetime: 1,
              gravity: this.gravity,
            });
        this.embers = false;
        break;
      }
      case "puff":
        this.burst(event.point, {
          fill: this.fill.snow,
          count: juice.snowPuff,
          speed: juice.snowPuffSpeedPx,
          spread: 0.9 * Math.PI,
          lifetime: 0.5,
        });
        // In the bank the plant has its own sound.
        if (!stuck) sounds.push("thud");
        break;
      case "plant":
        this.burst(
          { x: event.x, y: event.surface },
          {
            fill: this.fill.snow,
            count: snowbank.puff,
            speed: 70,
            spread: 0.8 * Math.PI,
            lifetime: 0.8,
            gravity: this.gravity,
          },
        );
        sounds.push("plant");
        break;
      case "judged":
        // The crowd cheers a broken table.
        if (broke(event.outcome)) sounds.push("cheer");
        break;
      case "card":
        sounds.push(event.broke ? "goodJingle" : "sadJingle");
        break;
    }
    return sounds;
  }

  /**
   * Moves everything on by `seconds`, a tick at a time. `head` is where the
   * top of his hat is, in game pixels, for the smoke to rise from.
   */
  step(seconds, head = null) {
    let left = Math.max(0, seconds);
    while (left > 1e-9) {
      const by = Math.min(TICK, left);
      left -= by;
      this.clock += by;
      this.#move(by);
      this.#smoke(head);
    }
  }

  #move(by) {
    const alive = [];
    for (const particle of this.particles) {
      particle.age += by;
      if (particle.age >= particle.life) continue;
      particle.x += particle.dx * by;
      particle.y += particle.dy * by;
      particle.dy -= particle.gravity * by;
      alive.push(particle);
    }
    this.particles = alive;
  }

  #smoke(head) {
    const smoke = this.smoking;
    if (!smoke) return;
    // `smokeRate` a second, the first at once, until `smokeSeconds` are up.
    const rate = this.tuning.fire.smokeRate;
    const elapsed = this.clock - smoke.from;
    const want = Math.ceil(rate * Math.min(elapsed, smoke.long) - 1e-9);
    while (smoke.born < want && head) {
      this.burst(
        { x: head.x + (this.random() - 0.5) * 3, y: head.y + 4 },
        // The emitter's own ranges: 14 give or take 3 px/s, 1.2 give or
        // take 0.2 s, within three pixels along his hat.
        {
          fill: this.fill.smoke,
          count: 1,
          speed: 14,
          speedRange: 6,
          spread: 0.4,
          lifetime: 1.2,
          lifetimeRange: 0.4,
        },
      );
      smoke.born += 1;
    }
    if (elapsed >= smoke.long - 1e-9) this.smoking = null;
  }

  /**
   * How far the lot is jolted this frame, in whole pixels. A new offset every
   * thirtieth of a second, within a reach that shrinks to nothing.
   */
  jolt() {
    const shake = this.shake;
    if (!shake) return { x: 0, y: 0 };
    const { shakeSeconds, shakeMaxPx } = this.tuning.juice;
    const since = this.clock - shake.from;
    if (since < 0 || since >= shakeSeconds) return { x: 0, y: 0 };
    const frame = 1 / 30;
    const steps = Math.max(1, Math.trunc(shakeSeconds / frame));
    const step = Math.min(steps, Math.floor(since / frame + 1e-9));
    const reach = Math.round(
      (shakeMaxPx * shake.strength * (steps - step)) / steps,
    );
    if (reach === 0) return { x: 0, y: 0 };
    const jolt = (axis) =>
      Math.round((unit(shake.seed, step * 2 + axis) * 2 - 1) * reach);
    return { x: jolt(0), y: jolt(1) };
  }

  /** A new throw begins: nothing of the last one is left in the air. */
  clear() {
    this.particles = [];
    this.shake = null;
    this.hit = null;
    this.smoking = null;
    this.embers = false;
  }
}
