import { idealArc } from "./rules/arc.js";
import { judge } from "./rules/judge.js";
import { bodyFactorKey, tiltDeg } from "./rules/landing.js";
import { createRagdollWorld } from "./ragdoll.js";

export function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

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
    this.ragdoll = createRagdollWorld(pl, {
      tuning,
      config,
      heightM,
      platformX,
      onContact: (hit) => this.noteContact(hit),
    });
  }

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
      wind: 0,
    });
    if (!arc) throw new Error("no ideal arc for this launch setup");
    this.launch({ x: arc.velocityX * k, y: arc.velocityY * k });
  }

  launch(velocity) {
    this.ragdoll.launch(velocity, this.random);
    this.launched = true;
    this.lastVelocity = { ...velocity };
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
    if (this.hitstopRemaining > 0)
      this.hitstopRemaining = Math.max(0, this.hitstopRemaining - 1 / 60);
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
      this.ragdoll.updateLadderContact();
      if (this.pendingHit) {
        this.judgeContact(this.pendingHit);
        this.pendingHit = null;
      }
      this.lastVelocity = this.ragdoll.meanVelocity();
    }
    this.elapsed += 1 / 60;
    if (!this.result) this.flightSeconds += 1 / 60;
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

    if (!this.result) {
      const center = this.ragdoll.centerOfMass();
      if (
        center.x < -20 ||
        center.x > 340 ||
        this.flightSeconds > this.tuning.ragdoll.maxFlightSeconds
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
  }

  judgeContact(hit) {
    const box = this.tuning.grayBox;
    const table = this.tuning.tables.find(
      (candidate) => candidate.id === this.tuning.baseTable,
    );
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
      strength: table.strength,
      fromCenter,
      bands: this.tuning.spotFactor,
      forcePerMps: this.tuning.smash.forcePerMps,
    });
    this.contact = hit;
    this.landedAt = this.elapsed;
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
    under: simulation.ragdoll.partList.filter(
      (body) => body.getWorldCenter().y * simulation.config.scale < -1,
    ).length,
    simulation,
  };
}
