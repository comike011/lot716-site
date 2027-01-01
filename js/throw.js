import { idealArc } from "./rules/arc.js";
import { judge } from "./rules/judge.js";
import { bodyFactorKey, tiltDeg } from "./rules/landing.js";
import { feetFirst, height, plants, snowbankX } from "./rules/snowbank.js";
import { createRagdollWorld } from "./ragdoll.js";

export function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/**
 * One throw, a sixtieth of a second at a time.
 *
 * Besides `tuning` and `config`, the options say where he jumps from and what
 * the weather is: `heightM` and `solid` (the vehicle's box, solid from the
 * start), `strength` (the table's, the base table's by default), and `windMph`
 * with `windTime`, the seconds already gone by on the gust's clock so a test
 * repeats.
 *
 * `events` collects what the page reacts to; the page empties it every frame:
 *   { type: "launch" }
 *   { type: "hit", verdict, point, velocity, force, onTable }
 *                              the first touch of table or ground
 *   { type: "resume" }                           the hit pause has ended
 *   { type: "puff", point }                      the first touch of the ground
 *   { type: "plant", x, surface, at }            he stuck in the snowbank
 *
 * `stuck` is `{ x, surface }` once he is in the snowbank and null before.
 * `landingX` is where the throw landed: his body at the hit, or his head in
 * the bank. `showCard` is the page's to set once the score card is up, after
 * which a late slide into the bank no longer counts.
 */
export class ThrowSimulation {
  constructor(
    pl,
    {
      tuning,
      config,
      seed = 1,
      random,
      heightM = 1.8,
      riseM = 3,
      platformX = 40,
      solid,
      strength,
      windMph = 0,
      windTime = 0,
      breaking = true,
      slowMotion = true,
      hitPause = true,
    },
  ) {
    this.tuning = tuning;
    this.config = config;
    this.random = random ?? seededRandom(seed);
    this.heightM = heightM;
    this.riseM = riseM;
    this.breaking = breaking;
    this.slowMotion = slowMotion;
    this.hitPause = hitPause;
    this.windMph = windMph;
    this.windTime = windTime;
    const base = tuning.tables.find(
      (candidate) => candidate.id === tuning.baseTable,
    );
    this.strength = strength ?? base.strength;
    this.bankX = snowbankX(tuning.grayBox, tuning.snowbank);
    this.launched = false;
    this.result = null;
    this.contact = null;
    this.pendingHit = null;
    this.lastVelocity = { x: 0, y: 0 };
    this.flightSeconds = 0;
    this.elapsed = 0;
    this.hitstopRemaining = 0;
    this.landedAt = null;
    this.landingDampingApplied = false;
    this.justJudged = false;
    this.maxSep = 0;
    this.air = 0;
    this.maxLim = 0;
    this.settle = null;
    this.quietTicks = 0;
    this.events = [];
    this.stuck = null;
    this.plantedAt = null;
    this.landingX = null;
    this.showCard = false;
    this.ragdoll = createRagdollWorld(pl, {
      tuning,
      config,
      heightM,
      platformX,
      solid,
      onContact: (hit) => this.noteContact(hit),
      onPuff: (point) => this.events.push({ type: "puff", point }),
    });
  }

  /** The wind with its gusts averaged out, in pixels a second a second. */
  steadyWind() {
    const fx = this.tuning.weatherFx;
    return (
      this.windMph * fx.windAccelPerMph * this.tuning.physics.pixelsPerMeter
    );
  }

  /** The wind right now, gusting. */
  gust() {
    const fx = this.tuning.weatherFx;
    return (
      this.windMph *
      (1 +
        fx.gustVariation *
          Math.sin((2 * Math.PI * this.windTime) / fx.gustPeriodSeconds)) *
      fx.windAccelPerMph *
      this.tuning.physics.pixelsPerMeter
    );
  }

  /** An ideal throw, aimed for the wind's average, at `k` times its speed. */
  launchIdeal(k = 1) {
    const start = this.ragdoll.standingCenter;
    const box = this.tuning.grayBox;
    const arc = idealArc({
      startX: start.x,
      startY: start.y,
      targetX: box.tableX,
      targetY: box.tableHeightPx,
      apexRise: this.riseM * this.tuning.physics.pixelsPerMeter,
      gravity: this.ragdoll.gravityPx,
      wind: this.steadyWind(),
    });
    if (!arc) throw new Error("no ideal arc for this launch setup");
    this.launch({ x: arc.velocityX * k, y: arc.velocityY * k });
  }

  launch(velocity) {
    this.ragdoll.launch(velocity, this.random);
    this.launched = true;
    this.lastVelocity = { ...velocity };
    this.events.push({ type: "launch" });
  }

  noteContact(hit) {
    if (!this.launched || this.result || this.pendingHit) return;
    const tilt = tiltDeg(this.ragdoll.parts.torso.getAngle());
    this.pendingHit = {
      ...hit,
      tilt,
      velocity: { ...this.lastVelocity },
      landing: bodyFactorKey(hit.part, tilt, this.tuning.ragdoll),
      bodyX: this.ragdoll.centerOfMass().x,
    };
  }

  isAboutToHitTable() {
    const box = this.tuning.grayBox;
    const bottom = this.ragdoll.lowestPoint();
    if (bottom > box.tableHeightPx) {
      const velocity = this.ragdoll.meanVelocity();
      const gravity = this.ragdoll.gravityPx;
      const t =
        (velocity.y +
          Math.sqrt(
            velocity.y * velocity.y +
              2 * gravity * (bottom - box.tableHeightPx),
          )) /
        gravity;
      const landingX = this.ragdoll.centerOfMass().x + velocity.x * t;
      return (
        t <= this.tuning.slowMotion.leadSeconds &&
        Math.abs(landingX - box.tableX) <= box.tableWidthPx / 2
      );
    }
    return false;
  }

  tick() {
    if (!this.launched) return;
    this.justJudged = false;
    let speed = 1;
    if (this.hitPause && this.hitstopRemaining > 0) speed = 0;
    else if (!this.result && this.slowMotion && this.isAboutToHitTable())
      speed = this.tuning.slowMotion.speed;
    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining = Math.max(0, this.hitstopRemaining - 1 / 60);
      if (this.hitstopRemaining === 0) this.events.push({ type: "resume" });
    }
    // Wind is a sideways part of gravity, and only blows while he is unjudged.
    if (this.windMph) this.ragdoll.setWind(this.result ? 0 : this.gust());
    this.pendingHit = null;
    const substeps = this.config.halfSteps ? 2 : 1;
    for (let step = 0; step < substeps; step += 1) {
      const subSpeed =
        speed === 0 || (this.hitPause && this.hitstopRemaining > 0)
          ? 0
          : this.result
            ? 1
            : speed;
      if (!this.result) this.ragdoll.steer(subSpeed / (60 * substeps));
      this.ragdoll.world.step(
        subSpeed / (60 * substeps),
        this.config.velocityIterations,
        this.config.positionIterations,
      );
      if (this.pendingHit) {
        this.judgeContact(this.pendingHit);
        this.pendingHit = null;
      }
      this.lastVelocity = this.ragdoll.meanVelocity();
    }
    this.elapsed += 1 / 60;
    if (!this.result) {
      this.flightSeconds += 1 / 60;
      this.windTime += 1 / 60;
    }
    if (
      !this.landingDampingApplied &&
      this.config.landingDamping != null &&
      this.landedAt !== null &&
      this.elapsed - this.landedAt >= 1
    ) {
      for (const body of this.ragdoll.partList) {
        body.setAngularDamping(this.config.landingDamping);
        body.setLinearDamping(this.config.landingDamping);
      }
      this.landingDampingApplied = true;
    }

    this.maxSep = Math.max(this.maxSep, this.ragdoll.jointSeparation());
    this.maxLim = Math.max(this.maxLim, this.ragdoll.jointLimitExcess());
    if (!this.contact) this.air = this.maxSep;
    const fastest = Math.max(
      ...this.ragdoll.partList.map(
        (body) => body.getLinearVelocity().length() * this.config.scale,
      ),
    );
    this.quietTicks = fastest < 4 ? this.quietTicks + 1 : 0;
    if (this.quietTicks >= 20 && this.settle === null)
      this.settle = this.elapsed;

    this.checkForSnowbank();
    if (this.result) return;
    // Off the side of the lot, in the air too long, or at rest having hit
    // nothing that counts (back on the vehicle, say): all misses.
    const center = this.ragdoll.centerOfMass();
    if (
      center.x < -20 ||
      center.x > 362 ||
      this.flightSeconds > this.tuning.ragdoll.maxFlightSeconds ||
      this.quietTicks >= 20
    ) {
      this.result = {
        result: "miss",
        force: 0,
        needed: null,
        part: null,
        x: center.x,
        onTable: false,
      };
    }
  }

  judgeContact(hit) {
    const box = this.tuning.grayBox;
    const fromCenter = hit.onTable
      ? Math.max(
          -1,
          Math.min(1, (hit.bodyX - box.tableX) / (box.tableWidthPx / 2)),
        )
      : 2;
    const verdict = judge({
      fallSpeed:
        Math.max(0, -hit.velocity.y) / this.tuning.physics.pixelsPerMeter,
      bodyFactor: this.tuning.bodyFactor[hit.landing] ?? 1,
      strength: this.strength,
      fromCenter,
      bands: this.tuning.spotFactor,
      forcePerMps: this.tuning.smash.forcePerMps,
    });
    this.contact = hit;
    this.landedAt = this.elapsed;
    this.landingX ??= hit.bodyX;
    this.result = {
      ...verdict,
      part: hit.part,
      landing: hit.landing,
      x: hit.bodyX,
      fallSpeed: -hit.velocity.y,
      tilt: hit.tilt,
      onTable: hit.onTable,
      fromCenter,
    };
    this.justJudged = true;
    if (hit.onTable && this.hitPause)
      this.hitstopRemaining = this.tuning.juice.hitstopSeconds;
    if (this.breaking && verdict.result === "break")
      this.ragdoll.breakTable(hit, this.random);
    if (this.breaking && verdict.result === "flip")
      this.ragdoll.flipTable(fromCenter > 0);
    // A miss that comes down in the snowbank, head first, sticks there.
    if (
      verdict.result === "miss" &&
      Math.abs(hit.bodyX - this.bankX) < this.tuning.snowbank.widthPx / 2 &&
      !feetFirst(this.ragdoll.headPosition(), this.ragdoll.centerOfMass())
    )
      this.plant(hit.bodyX);
    this.events.push({
      type: "hit",
      verdict: verdict.result,
      point: hit.point,
      velocity: hit.velocity,
      force: verdict.force,
      onTable: hit.onTable,
    });
  }

  /**
   * Whatever carried him there, if his head goes into the snowbank he sticks
   * in it head first, until the score card is up.
   */
  checkForSnowbank() {
    if (this.stuck || this.showCard) return;
    const head = this.ragdoll.headPosition();
    if (
      !plants(
        head,
        this.ragdoll.centerOfMass(),
        this.bankX,
        this.tuning.snowbank,
      )
    )
      return;
    this.plant(head.x);
    if (this.result) return;
    // Straight into the bank without touching anything else: that's the miss.
    this.result = {
      result: "miss",
      force: 0,
      needed: null,
      part: null,
      x: head.x,
      onTable: false,
    };
    this.landingX = head.x;
  }

  /** He sticks in the mound at `x`: every part stops, and stays where it is. */
  plant(x) {
    const surface = Math.round(height(x - this.bankX, this.tuning.snowbank));
    this.ragdoll.freeze();
    this.stuck = { x, surface };
    this.plantedAt = this.elapsed;
    this.events.push({ type: "plant", x, surface, at: this.elapsed });
  }

  centerOfMass() {
    return this.ragdoll.centerOfMass();
  }
}

export function simulateThrow(pl, options) {
  const simulation = new ThrowSimulation(pl, options);
  if (options.velocity) simulation.launch(options.velocity);
  else simulation.launchIdeal(options.k ?? 1);
  const maxFrames = options.maxFrames ?? 600;
  for (
    let frame = 0;
    frame < maxFrames && simulation.settle === null;
    frame += 1
  )
    simulation.tick();
  return {
    air: simulation.air,
    hit: simulation.contact,
    result: simulation.result?.result ?? "none",
    maxSep: simulation.maxSep,
    maxLim: simulation.maxLim,
    settle: simulation.settle,
    planted: simulation.stuck !== null,
    plantedAt: simulation.plantedAt,
    under: simulation.ragdoll.partList.filter(
      (body) => body.getWorldCenter().y * simulation.config.scale < -1,
    ).length,
    simulation,
  };
}
