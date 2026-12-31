export const CATEGORY = Object.freeze({
  fan: 1,
  table: 2,
  ground: 4,
  debris: 8,
  platform: 16,
});

export const PART_SPECS = Object.freeze([
  ["legB", 3, 12, -1, -6],
  ["armB", 2, 9, -1, 4.5],
  ["torso", 5, 10, 0, 5],
  ["head", 6, 8, 0, 14],
  ["legF", 3, 12, 1, -6],
  ["armF", 2, 9, 1, 4.5],
]);

const PART_OF = {
  legB: "leg",
  legF: "leg",
  armB: "arm",
  armF: "arm",
  torso: "torso",
  head: "head",
};
const radians = (degrees) => (degrees * Math.PI) / 180;

export function createRagdollWorld(
  pl,
  { tuning, config, heightM = 1.8, platformX = 40, onContact = () => {} },
) {
  const scale = config.scale;
  const ppm = tuning.physics.pixelsPerMeter;
  const gravityPx = tuning.physics.gravityMps2 * ppm;
  const vector = (x, y) => pl.Vec2(x / scale, y / scale);
  const world = new pl.World({
    gravity: pl.Vec2(0, -gravityPx / scale),
    allowSleep: false,
  });
  pl.Settings.linearSlop = config.linearSlop;

  const groundBody = world.createBody();
  groundBody.createFixture({
    shape: pl.Edge(vector(-440, 0), vector(760, 0)),
    friction: 0.8,
    restitution: 0.2,
    filterCategoryBits: CATEGORY.ground,
  });

  const surface = Math.round(heightM * ppm);
  const platformBody = world.createBody({
    position: vector(platformX, surface / 2),
  });
  platformBody.createFixture({
    shape: pl.Box(8 / scale, surface / 2 / scale),
    friction: 0.2,
    restitution: 0.2,
    filterCategoryBits: CATEGORY.platform,
  });

  const box = tuning.grayBox;
  const tableBody = world.createBody({
    position: vector(box.tableX, box.tableHeightPx - 1.5),
  });
  tableBody.createFixture({
    shape: pl.Box(box.tableWidthPx / 2 / scale, 1.5 / scale),
    friction: box.tableFriction,
    restitution: box.tableBounce,
    filterCategoryBits: CATEGORY.table,
  });

  const hipY = surface + 12;
  const parts = {};
  const fanMask = CATEGORY.ground | CATEGORY.table;
  for (const [name, width, height, x, y] of PART_SPECS) {
    const body = world.createBody({
      type: "static",
      position: vector(platformX + x, hipY + y),
      bullet: true,
      angularDamping: 0.1,
      linearDamping: 0,
    });
    body.createFixture({
      shape: pl.Box(width / 2 / scale, height / 2 / scale),
      density: 1,
      friction: 0.2,
      restitution: 0.2,
      filterCategoryBits: CATEGORY.fan,
      filterMaskBits: fanMask,
    });
    body.partName = name;
    parts[name] = body;
  }
  const partList = Object.values(parts);
  const joints = [];
  const rules = tuning.ragdoll;
  function pin(name, x, y, lower, upper) {
    joints.push(
      world.createJoint(
        pl.RevoluteJoint(
          {
            enableLimit: true,
            lowerAngle: radians(lower),
            upperAngle: radians(upper),
          },
          parts.torso,
          parts[name],
          vector(platformX + x, hipY + y),
        ),
      ),
    );
  }
  pin("head", 0, 10, -rules.neckLimitDeg, rules.neckLimitDeg);
  pin("armB", -1, 9, -rules.shoulderLimitDeg, rules.shoulderLimitDeg);
  pin("armF", 1, 9, -rules.shoulderLimitDeg, rules.shoulderLimitDeg);
  pin("legB", -1, 0, -rules.hipBackDeg, rules.hipForwardDeg);
  pin("legF", 1, 0, -rules.hipBackDeg, rules.hipForwardDeg);

  let massX = 0,
    massY = 0,
    area = 0;
  for (const [, width, height, x, y] of PART_SPECS) {
    const mass = width * height;
    massX += (platformX + x) * mass;
    massY += (hipY + y) * mass;
    area += mass;
  }
  const standingCenter = { x: massX / area, y: massY / area };

  world.on("begin-contact", (contact) => {
    let fanFixture = contact.getFixtureA();
    let otherFixture = contact.getFixtureB();
    if (fanFixture.getFilterCategoryBits() !== CATEGORY.fan) {
      [fanFixture, otherFixture] = [otherFixture, fanFixture];
    }
    if (fanFixture.getFilterCategoryBits() !== CATEGORY.fan) return;
    const category = otherFixture.getFilterCategoryBits();
    if (category !== CATEGORY.table && category !== CATEGORY.ground) return;
    const manifold = contact.getWorldManifold();
    const point = manifold?.points[0] ?? fanFixture.getBody().getWorldCenter();
    onContact({
      onTable: category === CATEGORY.table,
      part: PART_OF[fanFixture.getBody().partName],
      point: { x: point.x * scale, y: point.y * scale },
      separations: manifold?.separations.map((gap) => gap * scale) ?? [],
    });
  });

  function floorInertia(body) {
    const mass = { mass: 0, center: pl.Vec2(0, 0), I: 0 };
    body.getMassData(mass);
    const offset =
      mass.mass *
      (mass.center.x * mass.center.x + mass.center.y * mass.center.y);
    const centerInertia = Math.max(mass.I - offset, config.inertiaFloor);
    body.setMassData({
      mass: mass.mass,
      center: mass.center,
      I: centerInertia + offset,
    });
  }

  function launch(velocity, random) {
    for (const body of partList) {
      body.setType("dynamic");
      floorInertia(body);
      body.setLinearVelocity(vector(velocity.x, velocity.y));
      body.setAngularVelocity((random() * 2 - 1) * rules.launchSpin);
    }
  }

  function centerOfMass() {
    let x = 0,
      y = 0,
      massTotal = 0;
    for (const body of partList) {
      const center = body.getWorldCenter();
      const mass = body.getMass();
      x += center.x * mass;
      y += center.y * mass;
      massTotal += mass;
    }
    return massTotal > 0
      ? { x: (x / massTotal) * scale, y: (y / massTotal) * scale }
      : { ...standingCenter };
  }

  function meanVelocity() {
    let x = 0,
      y = 0,
      massTotal = 0;
    for (const body of partList) {
      const velocity = body.getLinearVelocity();
      const mass = body.getMass();
      x += velocity.x * mass;
      y += velocity.y * mass;
      massTotal += mass;
    }
    return massTotal > 0
      ? { x: (x / massTotal) * scale, y: (y / massTotal) * scale }
      : { x: 0, y: 0 };
  }

  function steer(dt) {
    const steerRules = rules.steer;
    if (steerRules.strength <= 0) return;
    for (const [body, degrees] of [
      [parts.torso, steerRules.torsoDeg],
      [parts.armF, steerRules.armDeg],
    ]) {
      const target = radians(degrees);
      const error = Math.atan2(
        Math.sin(target - body.getAngle()),
        Math.cos(target - body.getAngle()),
      );
      body.setAngularVelocity(
        body.getAngularVelocity() +
          (steerRules.strength * error -
            steerRules.damping * body.getAngularVelocity()) *
            dt,
      );
    }
  }

  let ladderEnabled = false;
  function aabb(body) {
    return body.getFixtureList().getAABB(0);
  }
  function updateLadderContact() {
    if (ladderEnabled) return;
    const ladder = aabb(platformBody);
    const clear = partList.every((body) => {
      const bounds = aabb(body);
      return (
        bounds.lowerBound.x > ladder.upperBound.x ||
        bounds.upperBound.x < ladder.lowerBound.x ||
        bounds.lowerBound.y > ladder.upperBound.y ||
        bounds.upperBound.y < ladder.lowerBound.y
      );
    });
    if (!clear) return;
    ladderEnabled = true;
    for (const body of partList) {
      body.getFixtureList().setFilterData({
        categoryBits: CATEGORY.fan,
        maskBits: fanMask | CATEGORY.platform,
        groupIndex: 0,
      });
    }
  }

  function lowestPoint() {
    return Math.min(...partList.map((body) => aabb(body).lowerBound.y * scale));
  }

  function jointSeparation() {
    return Math.max(
      ...joints.map((joint) => {
        const a = joint.getAnchorA(),
          b = joint.getAnchorB();
        return Math.hypot(a.x - b.x, a.y - b.y) * scale;
      }),
    );
  }

  function jointLimitExcess() {
    let excess = 0;
    for (const joint of joints) {
      const angle = joint.getJointAngle();
      excess = Math.max(
        excess,
        ((angle - joint.getUpperLimit()) * 180) / Math.PI,
        ((joint.getLowerLimit() - angle) * 180) / Math.PI,
      );
    }
    return excess;
  }

  const debris = [];
  function addDebris(kind, body) {
    floorInertia(body);
    debris.push({ kind, body });
    return body;
  }

  function destroyTable() {
    if (api.tableBody) world.destroyBody(api.tableBody);
    api.tableBody = null;
  }

  function breakTable(hit, random) {
    const kept = box.throughSpeedKept;
    const carry = { x: hit.velocity.x * kept, y: hit.velocity.y * kept };
    for (const body of partList)
      body.setLinearVelocity(vector(carry.x, carry.y));
    destroyTable();
    const width = box.tableWidthPx,
      height = box.tableHeightPx,
      half = width / 2;
    const legHeight = height - 3;
    const left = box.tableX - half;
    for (const side of [-1, 1]) {
      const isLeft = side < 0;
      const columns = isLeft ? [0, half - 1] : [half, width];
      const pivot = { x: isLeft ? half / 2 : half + half / 2, y: height - 1 };
      const boardWidth = columns[1] - columns[0] + 1;
      const legX = (isLeft ? 5 : width - 6) - pivot.x;
      const x = left + pivot.x;
      const body = world.createBody({
        type: "dynamic",
        position: vector(x, pivot.y),
        angularDamping: 0.1,
        linearDamping: 0.1,
      });
      const mask = CATEGORY.ground | CATEGORY.debris;
      body.createFixture({
        shape: pl.Box(
          boardWidth / 2 / scale,
          1.5 / scale,
          vector(columns[0] - pivot.x + boardWidth / 2, -0.5),
          0,
        ),
        density: 1,
        friction: 0.2,
        restitution: 0.2,
        filterCategoryBits: CATEGORY.debris,
        filterMaskBits: mask,
      });
      body.createFixture({
        shape: pl.Box(
          0.5 / scale,
          legHeight / 2 / scale,
          vector(legX + 0.5, -2 - legHeight / 2),
          0,
        ),
        density: 1,
        friction: 0.2,
        restitution: 0.2,
        filterCategoryBits: CATEGORY.debris,
        filterMaskBits: mask,
      });
      addDebris(isLeft ? "tableLeft" : "tableRight", body);
      body.setLinearVelocity(
        vector((x - hit.point.x) * box.plankSplay, carry.y * 0.5),
      );
      body.setAngularVelocity(side * box.halfSpin);
    }
    for (let index = 0; index < box.planks; index += 1) {
      const x = hit.point.x + random() * 16 - 8;
      const body = world.createBody({
        type: "dynamic",
        position: vector(x, box.tableHeightPx),
        angularDamping: 0.1,
        linearDamping: 0.1,
      });
      body.createFixture({
        shape: pl.Box(4 / scale, 1.5 / scale, vector(0, 0.5), 0),
        density: 1,
        friction: 0.2,
        restitution: 0.2,
        filterCategoryBits: CATEGORY.debris,
        filterMaskBits: CATEGORY.ground | CATEGORY.debris,
      });
      addDebris("tableStick", body);
      body.setLinearVelocity(
        vector(
          carry.x * 0.3 + (x - hit.point.x) * box.plankSplay * 3,
          Math.abs(carry.y) * 0.3 + 20 + random() * 40,
        ),
      );
      body.setAngularVelocity((random() * 2 - 1) * box.flipSpin);
    }
  }

  function flipTable(rightSide) {
    const width = box.tableWidthPx,
      height = box.tableHeightPx,
      legHeight = height - 3;
    const body = world.createBody({
      type: "dynamic",
      position: vector(box.tableX, 0),
      angularDamping: 0.1,
      linearDamping: 0.1,
    });
    const category = CATEGORY.table;
    const mask = CATEGORY.ground | CATEGORY.fan;
    body.createFixture({
      shape: pl.Box(width / 2 / scale, 1.5 / scale, vector(0, height - 1.5), 0),
      density: 1,
      friction: box.tableFriction,
      restitution: box.tableBounce,
      filterCategoryBits: category,
      filterMaskBits: mask,
    });
    for (const x of [-width / 2 + 5, width / 2 - 6]) {
      body.createFixture({
        shape: pl.Box(
          0.5 / scale,
          legHeight / 2 / scale,
          vector(x + 0.5, legHeight / 2),
          0,
        ),
        density: 1,
        friction: box.tableFriction,
        restitution: box.tableBounce,
        filterCategoryBits: category,
        filterMaskBits: mask,
      });
    }
    destroyTable();
    addDebris("tableWhole", body);
    body.setAngularVelocity((rightSide ? -1 : 1) * box.flipSpin);
  }

  const api = {
    world,
    parts,
    partList,
    joints,
    debris,
    tableBody,
    platformBody,
    groundBody,
    standingCenter,
    gravityPx,
    scale,
    launch,
    floorInertia,
    centerOfMass,
    meanVelocity,
    steer,
    updateLadderContact,
    lowestPoint,
    jointSeparation,
    jointLimitExcess,
    breakTable,
    flipTable,
    get ladderEnabled() {
      return ladderEnabled;
    },
  };
  return api;
}
