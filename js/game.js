// The flow of the demo: the title; three throws, each aimed, flown and scored;
// then the ending. It says which screen is up, which throw it is and what each
// was worth. It draws nothing and touches no page, so Node plays it too.
import { broke } from "./rules/judge.js";
import { card, grouped } from "./rules/score.js";
import { ThrowSimulation } from "./throw.js";

/** A screen the player didn't ask for ignores presses for this long. */
export const LOCK_SECONDS = 0.4;

const TICK = 1 / 60;
/** The vehicle's x in the lot: distance is measured from it. */
const PLATFORM_X = 40;

const pick = (choices, random) =>
  choices.length
    ? choices[Math.floor(random() * choices.length) % choices.length]
    : "";

export class Game {
  /**
   *   tuning, config   game.json's tuning and the page's demo.json
   *   scenes           game.json's scenes, in the order they are thrown
   *   results, labels  the exported words
   *   random           the source of chance, so a test repeats
   */
  constructor({
    planck,
    tuning,
    config,
    scenes,
    results,
    labels,
    random = Math.random,
  }) {
    this.planck = planck;
    this.tuning = tuning;
    this.config = config;
    this.scenes = scenes;
    this.results = results;
    this.labels = labels;
    this.random = random;
    /** "title", "ready", "flying", "card" or "ending". */
    this.screen = "title";
    /** Zero-based: which of the scenes is being thrown. */
    this.index = 0;
    this.scene = null;
    this.simulation = null;
    this.sound = true;
    /** Ticks spent on the current screen, and the scene's own seconds, which
     * run from the moment it begins. */
    this.ticks = 0;
    this.clock = 0;
    /** What the page reacts to; the page empties it every frame. */
    this.events = [];
    this.cards = [];
    this.everThrown = false;
    // The first throw's lot, with the fan on his vehicle, stands behind the
    // title.
    this.begin(0);
    this.enter("title");
  }

  /** True while presses are still ignored on this screen. */
  get locked() {
    return this.ticks < Math.round(LOCK_SECONDS / TICK);
  }
  get sec() {
    return this.ticks * TICK;
  }
  get number() {
    return this.index + 1;
  }
  get total() {
    return this.cards.reduce((sum, thrown) => sum + thrown.total, 0);
  }
  get broken() {
    return this.cards.filter((thrown) =>
      thrown.lines.some((line) => line.key === "break"),
    ).length;
  }
  /** The prompt shows until the first throw is ever made. */
  get prompt() {
    return this.screen === "ready" && !this.everThrown;
  }

  /** Resets everything that belongs to one throw. */
  clearThrow() {
    this.outcome = null;
    this.line = "";
    this.crowd = "waiting";
    this.card = null;
    this.hitTicks = 0;
    this.cheerAt = 0;
    this.hitAt = null;
    this.plantedAt = null;
    this.sootHead = false;
  }

  enter(screen) {
    this.screen = screen;
    this.ticks = 0;
  }

  /** A button on the screen: "play", "next" or "again". */
  press(name) {
    if (this.locked) return false;
    if (name === "play" && this.screen === "title") return this.begin(0);
    if (name === "next" && this.screen === "card") return this.next();
    if (name === "again" && this.screen === "ending") return this.begin(0);
    return false;
  }

  setSound(on) {
    this.sound = Boolean(on);
  }

  toggleSound() {
    this.sound = !this.sound;
  }

  /** Starts the `index`-th throw from scratch; PLAY AGAIN starts the first. */
  begin(index) {
    this.index = index;
    this.scene = this.scenes[index];
    const wind = this.scene.windMph;
    this.simulation = new ThrowSimulation(this.planck, {
      tuning: this.tuning,
      config: this.config,
      random: this.random,
      heightM: this.scene.heightM,
      solid: this.scene.vehicle.solid,
      strength: this.scene.strength,
      windMph: wind,
      // The gusts start anywhere in their cycle, as they would on a real throw.
      windTime: wind
        ? this.random() * this.tuning.weatherFx.gustPeriodSeconds
        : 0,
    });
    if (index === 0) this.cards = [];
    this.clearThrow();
    this.clock = 0;
    this.enter("ready");
    return true;
  }

  /** The third card's button ends the demo. */
  next() {
    if (this.index < this.scenes.length - 1) return this.begin(this.index + 1);
    this.enter("ending");
    return true;
  }

  /** Lets go of the fan. Only while a throw is ready. */
  launch(velocity) {
    if (this.screen !== "ready") return false;
    this.simulation.launch(velocity);
    this.everThrown = true;
    this.enter("flying");
    return true;
  }

  /** The throw that lands on the table if nothing disturbs it; for tests. */
  launchIdeal(k = 1) {
    if (this.screen !== "ready") return false;
    this.simulation.launchIdeal(k);
    this.everThrown = true;
    this.enter("flying");
    return true;
  }

  /** One sixtieth of a second. */
  tick() {
    this.ticks += 1;
    // The scene's time runs from the moment it begins, thrown or not: the snow
    // falls and the flames flicker while he waits on his vehicle.
    this.clock += TICK;
    if (this.screen === "title") return;
    const simulation = this.simulation;
    if (!simulation.launched) return;
    simulation.tick();
    this.events.push(...simulation.events);
    simulation.events.length = 0;
    if (simulation.stuck && this.plantedAt === null)
      this.plantedAt = this.clock;
    // The announcer's line and the crowd come at the hit, and never change.
    if (simulation.result && this.outcome === null) this.announce();
    if (this.outcome === null) return;
    this.hitTicks += 1;
    // The card comes a beat later, and is scored then, so a late slide into
    // the snowbank counts.
    const beat = Math.round(this.tuning.grayBox.resetDelaySeconds / TICK);
    if (this.screen === "flying" && this.hitTicks >= beat) this.showCard();
  }

  announce() {
    const { result } = this.simulation.result;
    const stuck = this.simulation.stuck !== null;
    // Bringing the table down is the headline even if he ends up in the bank.
    this.outcome = stuck && !broke(result) ? "snowbank" : result;
    this.line = pick(this.scene.lines[this.outcome] ?? [], this.random);
    this.crowd = broke(result) ? "cheering" : "gutted";
    this.cheerAt = this.clock;
    this.hitAt = this.clock;
    // After any table hit on the burning table he has a dirty face.
    if (this.scene.onFire && this.simulation.contact?.onTable)
      this.sootHead = true;
    this.events.push({ type: "judged", outcome: this.outcome });
  }

  showCard() {
    this.card = this.scoreThrow();
    this.cards[this.index] = this.card;
    // Now the total is final: a later slide into the bank no longer counts.
    this.simulation.showCard = true;
    this.enter("card");
    this.events.push({
      type: "card",
      broke: this.card.lines.some((line) => line.key === "break"),
    });
  }

  /** What the throw is worth, as the card shows it. */
  scoreThrow() {
    const simulation = this.simulation;
    const verdict = simulation.result;
    const results = verdict
      ? [
          {
            result: verdict.result,
            force: verdict.force,
            needed: verdict.needed,
          },
        ]
      : [];
    const snowbank = simulation.stuck !== null;
    const landingX = simulation.landingX ?? simulation.centerOfMass().x;
    const scored = card({
      results,
      distanceM: (landingX - PLATFORM_X) / this.tuning.physics.pixelsPerMeter,
      wingPoints: 0,
      combo: false,
      snowbank,
      multiplier: this.scene.multiplier,
      rules: this.tuning.score,
    });
    return {
      headline: this.results[this.outcome],
      lines: scored.lines,
      multiplier: this.scene.multiplier,
      total: scored.total,
      button: this.index < this.scenes.length - 1 ? "NEXT THROW" : "FINISH",
    };
  }

  /** Seconds since the hit; null before it. */
  get sinceHit() {
    return this.outcome === null ? null : this.hitTicks * TICK;
  }

  /** The part of the lot that moves: what drawLot is given besides the view. */
  lot() {
    const simulation = this.simulation;
    if (!simulation) return null;
    const { scale } = this.config;
    const ragdoll = simulation.ragdoll;
    return {
      scene: this.scene,
      crowd: this.crowd,
      cheerAt: this.cheerAt,
      table: ragdoll.tableBody !== null,
      // Each piece's frames are cut around its body's own place: the pivot
      // it turns on, at its feet. Not its center of mass, which is up in the
      // board: drawn there, a flipped table hangs in the air.
      debris: ragdoll.debris.map((piece) => {
        const at = piece.body.getPosition();
        return {
          kind: piece.kind,
          x: at.x * scale,
          y: at.y * scale,
          angle: piece.body.getAngle(),
        };
      }),
      fan: {
        parts: ragdoll.partList.map((body) => {
          const at = body.getPosition();
          return {
            name: body.partName,
            x: at.x * scale,
            y: at.y * scale,
            angle: body.getAngle(),
          };
        }),
        sootHead: this.sootHead,
      },
      stuck: simulation.stuck
        ? { ...simulation.stuck, at: this.plantedAt }
        : null,
    };
  }

  /** What the screen says over the lot, for drawScreen and controls. */
  overlay() {
    return {
      screen: this.screen,
      number: this.number,
      scene: this.scene,
      sound: this.sound,
      line: this.line,
      prompt: this.prompt,
      card: this.screen === "card" ? this.card : null,
      ending:
        this.screen === "ending"
          ? {
              broken: this.broken,
              of: this.scenes.length,
              total: grouped(this.total),
            }
          : null,
    };
  }
}
