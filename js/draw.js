// The lot: everything behind the words. Game pixels throughout: x from the
// design area's left edge, y up from the ground, and a sprite stands on its
// bottom-left corner. Nothing here touches the page, so Node draws with it too.
import { color, turned } from "./pixels.js";

/** The nearest whole pixel. A half rounds to an even number, as the page's
 *  pictures were drawn, so the two agree to the pixel. */
export function nearest(value) {
  const down = Math.floor(value);
  const up = value === down ? down : down + 1;
  return value - down < 0.5
    ? down
    : value - down > 0.5
      ? up
      : up % 2 === 0
        ? up
        : down;
}

/** Which of the sixteen pre-drawn angles a tumbling piece is closest to. */
export function debrisFrame(angle) {
  const turn = angle / (2 * Math.PI);
  return Math.floor((turn - Math.floor(turn)) * 16 + 0.5) % 16;
}

/** Which of the sky's bands a stage row is in, counting from the top. */
export function skyBand(row, horizon) {
  return Math.max(0, 3 - Math.floor((horizon - 1 - row) / 31));
}

const plainSnow = new WeakMap();
/** The scene's flat snow: the most common color in its ground picture. */
function plainGround(art, scene) {
  let plain = plainSnow.get(art);
  if (!plain) plainSnow.set(art, (plain = new Map()));
  if (!plain.has(scene.id)) {
    const counts = new Map();
    for (const pixel of art.sprite(`${scene.id}.ground`).data)
      if (pixel) counts.set(pixel, (counts.get(pixel) ?? 0) + 1);
    plain.set(scene.id, [...counts].sort((a, b) => b[1] - a[1])[0][0]);
  }
  return plain.get(scene.id);
}

/**
 * Draws the lot into `pixels`, back to front: sky, ground, the far side of the
 * lot, the beam, the near fans, the vehicle, the table, its flames, the pieces
 * of a broken table, the snowbank, the fan, the fan stuck in the snowbank,
 * particles, the aim and the snow.
 *
 * `state` holds, in game pixels:
 *   art       the sprites, by name
 *   scene     one of game.json's scenes
 *   tuning    game.json's tuning
 *   colors    game.json's colors
 *   camera    the lot's x at the stage's left edge
 *   ground    the stage row the ground line is on
 *   time      seconds on the clock, for what flickers, swaps and hops
 *   shake     how far the lot is jolted, { x, y } in whole pixels
 *   crowd     "waiting", "cheering" or "gutted"; cheerAt is when it began
 *   table     false once the table has broken or flipped
 *   debris    the broken table's pieces: { kind, x, y, angle }
 *   fan       the ragdoll: { parts: [{ name, x, y, angle }], sootHead }
 *   stuck     the fan planted in the snowbank: { x, surface, at }
 *   particles { x, y, color }
 *   aim       { dots, from, to }: the arc's dots as aimPreview lays them out
 *             and the finger on it
 *   snow      { x, y, size } white squares and { x, y, sprite } flakes
 */
export function drawLot(pixels, state) {
  const { art, scene, tuning, colors, fan = null, time = 0 } = state;
  const shake = state.shake ?? { x: 0, y: 0 };
  const camera = nearest(state.camera) - Math.round(shake.x);
  const ground = nearest(state.ground) + Math.round(shake.y);
  const clock = Math.max(0, time);
  /** A sprite by its bottom-left corner. */
  const put = (name, x, y) => {
    const sprite = art.sprite(name);
    pixels.blit(
      sprite,
      nearest(x) - camera,
      ground - nearest(y) - sprite.height,
    );
  };
  /** A sprite with its middle on a point. */
  const center = (sprite, x, y) =>
    pixels.blit(
      sprite,
      nearest(x) - camera - Math.floor(sprite.width / 2),
      ground - nearest(y) - Math.floor(sprite.height / 2),
    );
  /** A sprite with its middle over a point and its bottom on another. */
  const astride = (sprite, x, y) =>
    pixels.blit(
      sprite,
      nearest(x) - camera - Math.floor(sprite.width / 2),
      ground - nearest(y) - sprite.height,
    );
  /** A filled square by its bottom-left corner. */
  const square = (x, y, size, fill) =>
    pixels.rect(
      nearest(x) - camera,
      ground - nearest(y) - size,
      size,
      size,
      fill,
    );

  // Sky: four bands, the lower three 31 rows each above the horizon, with teeth
  // of the color below along the bottom two rows of each.
  const horizon = ground - 48;
  const sky = scene.look.sky.map(color);
  for (let row = 0; row < Math.min(horizon, pixels.height); row += 1) {
    const band = skyBand(row, horizon);
    pixels.rect(0, row, pixels.width, 1, sky[band]);
    const next = skyBand(Math.min(horizon - 1, row + 2), horizon);
    if (next === band) continue;
    // Teeth on every other pair of lot pixels: x ≡ 0 and 1 (mod 4).
    const first = camera + ((4 - (((camera % 4) + 4) % 4)) % 4);
    for (let x = first; x < camera + pixels.width; x += 4)
      pixels.rect(x - camera, row, 2, 1, sky[next]);
  }

  // The lot's snow, its top row on the horizon, then flat snow below the picture.
  const snow = art.sprite(`${scene.id}.ground`);
  put(`${scene.id}.ground`, -120, 48 - snow.height);
  pixels.rect(
    0,
    ground - 48 + snow.height,
    pixels.width,
    pixels.height,
    plainGround(art, scene),
  );

  // The crowd. Only a break cheers it; everything else guts it. Cheering fans
  // hop a pixel: the near ones half a beat apart, each far person on its own.
  const crowd = state.crowd ?? "waiting";
  const cheering = crowd === "cheering";
  const hop = tuning.lot.cheerHopSeconds;
  const lifted = (delay) => {
    const beat = clock - (state.cheerAt ?? 0) - delay;
    return beat >= 0 && Math.floor(beat / hop) % 2 === 0 ? 1 : 0;
  };
  for (const item of scene.far) {
    const hops = cheering && item.cheer;
    put(
      item.smoke
        ? [item.s, item.smoke][Math.floor(clock / 0.4) % 2]
        : hops
          ? item.cheer
          : item.s,
      item.x,
      item.y + (hops ? lifted(hop * 2 * (item.hop ?? 0)) : 0),
    );
  }
  if (scene.beam) put(`${scene.id}.beam`, scene.beam.x, scene.beam.y);
  scene.near.forEach((near, index) => {
    const lift = cheering ? lifted((hop * index) / 2) : 0;
    put(`near.${crowd}Outline`, near.x - 1, near.y - 1 + lift);
    put(near[crowd], near.x, near.y + lift);
  });

  const vehicleLeft = scene.vehicle.x;
  put(`${scene.id}.vehicleOutline`, vehicleLeft - 1, -1);
  put(`${scene.id}.vehicle`, vehicleLeft, 0);

  const box = tuning.grayBox;
  const standing = state.table !== false;
  if (standing)
    put(`${scene.set}.table`, box.tableX - box.tableWidthPx / 2 - 1, 0);
  if (standing && scene.onFire)
    put(
      `flame${Math.floor(clock / tuning.fire.frameSeconds) % 2}`,
      box.tableX - box.tableWidthPx / 2,
      box.tableHeightPx + 1,
    );
  for (const piece of state.debris ?? [])
    center(
      art.sprite(`${scene.set}.${piece.kind}${debrisFrame(piece.angle)}`),
      piece.x,
      piece.y,
    );

  const bank = box.tableX + box.tableWidthPx / 2 + tuning.snowbank.gapPx;
  put("bankOutline", bank - 1, -1);
  put(`${scene.id}.bank`, bank, 0);

  // The fan: every outline first, then every part, so the limbs overlap cleanly.
  const stuck = state.stuck ?? null;
  if (fan && !stuck) {
    const parts = fan.parts.map((part) => ({
      ...part,
      outline: turned(art.sprite(`${part.name}Outline`), part.angle),
      fill: turned(
        art.sprite(
          part.name === "head" && fan.sootHead
            ? `${scene.set}.sootHead`
            : `${scene.set}.${part.name}`,
        ),
        part.angle,
      ),
    }));
    for (const part of parts) center(part.outline, part.x, part.y);
    for (const part of parts) center(part.fill, part.x, part.y);
  }
  if (stuck) {
    // Buried to the hem of his jersey, kicking: one picture, then the other,
    // the first held for a beat from the moment he landed.
    const since = Math.max(0, clock - (stuck.at ?? clock));
    const kick = Math.floor(since / tuning.snowbank.kickSeconds) % 2;
    const feet = nearest(stuck.surface) - 4;
    astride(art.sprite(`stuckOutline${kick}`), stuck.x, feet - 1);
    astride(art.sprite(`${scene.set}.stuck${kick}`), stuck.x, feet);
  }

  for (const particle of state.particles ?? [])
    square(particle.x, particle.y, 1, particle.color);

  // The aim: the mockups' chunky dots. A dot is a 2x2 square on a 4x4 ink one.
  const aim = state.aim ?? null;
  if (aim) {
    const ink = color(colors.ink);
    const white = color(colors.white);
    const gold = color(colors.gold);
    const dot = (x, y) => {
      square(x - 1, y - 1, 4, ink);
      square(x, y, 2, white);
    };
    for (const { x, y } of aim.dots ?? [])
      dot(nearest(x - 0.5), nearest(y - 0.5));
    if (aim.from && aim.to) {
      // Gold dots follow the drag from where it began; a grip marks the finger.
      const dx = aim.to.x - aim.from.x;
      const dy = aim.to.y - aim.from.y;
      const length = Math.hypot(dx, dy);
      const trail = [];
      for (let along = 0; length - along > 12; along += 6)
        trail.push([
          nearest(aim.from.x + (dx * along) / length),
          nearest(aim.from.y + (dy * along) / length),
        ]);
      for (const [x, y] of trail) square(x - 1, y - 1, 4, ink);
      for (const [x, y] of trail) square(x, y, 2, gold);
      // Four discs, each built from 2x2 blocks whose middles lie within it.
      const x = nearest(aim.to.x);
      const y = nearest(aim.to.y);
      for (const [radius, fill] of [
        [9, ink],
        [8, white],
        [5, ink],
        [4, gold],
      ])
        for (let i = -4; i <= 4; i += 1)
          for (let j = -4; j <= 4; j += 1)
            if (4 * (i * i + j * j) <= radius * radius)
              square(x + 2 * i - 1, y + 2 * j - 1, 2, fill);
    }
  }

  for (const flake of state.snow ?? [])
    if (flake.sprite) put(flake.sprite, flake.x, flake.y);
    else square(flake.x, flake.y, flake.size ?? 1, color(colors.white));
}
