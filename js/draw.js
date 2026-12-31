import { PART_SPECS } from "./ragdoll.js";

export function rotatePixels(source, width, height, angle) {
  const cosine = Math.cos(angle),
    sine = Math.sin(angle);
  const targetWidth = Math.max(
    1,
    Math.ceil(Math.abs(width * cosine) + Math.abs(height * sine) - 1e-9),
  );
  const targetHeight = Math.max(
    1,
    Math.ceil(Math.abs(width * sine) + Math.abs(height * cosine) - 1e-9),
  );
  const data = new Uint8ClampedArray(targetWidth * targetHeight * 4);
  const sourceX = (width - 1) / 2,
    sourceY = (height - 1) / 2;
  const targetX = (targetWidth - 1) / 2,
    targetY = (targetHeight - 1) / 2;
  for (let y = 0; y < targetHeight; y += 1) {
    for (let x = 0; x < targetWidth; x += 1) {
      const dx = x - targetX,
        dy = y - targetY;
      const sx = Math.round(dx * cosine - dy * sine + sourceX);
      const sy = Math.round(dx * sine + dy * cosine + sourceY);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
      const from = (sy * width + sx) * 4,
        to = (y * targetWidth + x) * 4;
      data[to] = source[from];
      data[to + 1] = source[from + 1];
      data[to + 2] = source[from + 2];
      data[to + 3] = source[from + 3];
    }
  }
  return { width: targetWidth, height: targetHeight, data };
}

export function debrisFrame(angle) {
  const turn = angle / (2 * Math.PI);
  return Math.floor((turn - Math.floor(turn)) * 16 + 0.5) % 16;
}

export function createRenderer(canvas, atlasImage, sprites, game) {
  const context = canvas.getContext("2d", { alpha: false });
  context.imageSmoothingEnabled = false;
  const atlasCanvas = document.createElement("canvas");
  atlasCanvas.width = atlasImage.naturalWidth;
  atlasCanvas.height = atlasImage.naturalHeight;
  const atlasContext = atlasCanvas.getContext("2d");
  atlasContext.drawImage(atlasImage, 0, 0);
  const atlasPixels = atlasContext.getImageData(
    0,
    0,
    atlasCanvas.width,
    atlasCanvas.height,
  ).data;
  const spriteCache = new Map();
  const rotatedCanvas = document.createElement("canvas");
  const rotatedContext = rotatedCanvas.getContext("2d");

  function source(name) {
    if (spriteCache.has(name)) return spriteCache.get(name);
    const [x, y, width, height] = sprites[name];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let row = 0; row < height; row += 1) {
      const from = ((y + row) * atlasCanvas.width + x) * 4;
      data.set(atlasPixels.subarray(from, from + width * 4), row * width * 4);
    }
    const picture = { width, height, data };
    spriteCache.set(name, picture);
    return picture;
  }

  function atlas(name, left, top) {
    const [x, y, width, height] = sprites[name];
    context.drawImage(
      atlasImage,
      x,
      y,
      width,
      height,
      Math.round(left),
      Math.round(top),
      width,
      height,
    );
  }

  function centered(name, x, y, angle = 0) {
    const picture = source(name);
    const rotated = rotatePixels(
      picture.data,
      picture.width,
      picture.height,
      angle,
    );
    rotatedCanvas.width = rotated.width;
    rotatedCanvas.height = rotated.height;
    rotatedContext.putImageData(
      new ImageData(rotated.data, rotated.width, rotated.height),
      0,
      0,
    );
    context.drawImage(
      rotatedCanvas,
      Math.round(x - rotated.width / 2),
      Math.round(y - rotated.height / 2),
    );
  }

  function draw({
    simulation,
    view,
    camera,
    aimDots = [],
    shake = { x: 0, y: 0 },
  }) {
    context.imageSmoothingEnabled = false;
    const groundScreen = view.height - view.groundY;
    for (let band = 0; band < game.look.sky.length; band += 1) {
      const top = Math.floor((band * groundScreen) / game.look.sky.length);
      const bottom = Math.ceil(
        ((band + 1) * groundScreen) / game.look.sky.length,
      );
      context.fillStyle = game.look.sky[band];
      context.fillRect(0, top, view.width, bottom - top);
    }
    context.fillStyle = game.look.ground;
    context.fillRect(0, groundScreen, view.width, view.height - groundScreen);
    const project = (x, y) => ({
      x: Math.round(x - camera + shake.x),
      y: Math.round(groundScreen - y + shake.y),
    });
    const startX = Math.floor((camera - shake.x) / 16) * 16;
    for (let down = 0; down < view.height - groundScreen; down += 8) {
      for (
        let worldX = startX;
        worldX < camera - shake.x + view.width + 16;
        worldX += 16
      ) {
        const tileX = worldX / 16,
          tileY = down / 8;
        const tile = (((tileX + tileY * 3) % 6) + 6) % 6;
        const point = project(worldX, -down - 8);
        atlas(`snow${tile}`, point.x, groundScreen + down);
      }
    }

    const ladder = game.ladder;
    const ladderLeft = 40 - ladder.stand;
    let point = project(ladderLeft - 1, ladder.surface + 1);
    atlas("ladderOutline", point.x, point.y);
    point = project(ladderLeft, ladder.surface);
    atlas("ladder", point.x, point.y);
    if (simulation.ragdoll.tableBody) {
      const box = game.tuning.grayBox;
      point = project(
        box.tableX - box.tableWidthPx / 2 - 1,
        box.tableHeightPx + 1,
      );
      atlas("table", point.x, point.y);
    }

    for (const piece of simulation.ragdoll.debris) {
      const position = piece.body.getPosition();
      point = project(
        position.x * simulation.config.scale,
        position.y * simulation.config.scale,
      );
      centered(
        `${piece.kind}${debrisFrame(piece.body.getAngle())}`,
        point.x,
        point.y,
      );
    }

    const bodies = PART_SPECS.map(([name]) => simulation.ragdoll.parts[name]);
    for (const pass of ["Outline", ""]) {
      for (const body of bodies) {
        const position = body.getPosition();
        point = project(
          position.x * simulation.config.scale,
          position.y * simulation.config.scale,
        );
        centered(`${body.partName}${pass}`, point.x, point.y, body.getAngle());
      }
    }
    context.fillStyle = game.look.white;
    for (const dot of aimDots) {
      point = project(dot.x, dot.y);
      context.fillRect(
        Math.round(point.x - 0.5),
        Math.round(point.y - 0.5),
        1,
        1,
      );
    }
  }

  return { draw };
}
