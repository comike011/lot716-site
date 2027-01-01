// A picture in game pixels: one 32-bit color per pixel, 0 for clear. Nothing here
// touches the page, so Node draws the same screens the browser does.

// How this machine orders the bytes of a 32-bit value. The colors are packed to
// match, so the buffer read as bytes is always RGBA: what a PNG holds and what
// the canvas's putImageData takes.
const probe = new Uint8Array([1, 0, 0, 0]);
const lowByteFirst = new Uint32Array(probe.buffer)[0] === 1;

/** One RGBA pixel as the buffer stores it. Less than half opaque is clear, and
 * everything else is fully opaque: pictures here are solid or empty, never see-through. */
export function pack(red, green, blue, alpha) {
  if (alpha < 128) return 0;
  return lowByteFirst
    ? ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0
    : ((red << 24) | (green << 16) | (blue << 8) | 255) >>> 0;
}

/** "#rrggbb" as one opaque pixel. */
export function color(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return pack(value >> 16, (value >> 8) & 255, value & 255, 255);
}

/** 8-bit RGBA bytes, from a PNG or the canvas, as pixel values. */
export function fromRGBA(bytes) {
  const pixels = new Uint32Array(bytes.length / 4);
  for (let i = 0; i < pixels.length; i += 1) {
    const at = i * 4;
    pixels[i] = pack(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  }
  return pixels;
}

/** A pixel buffer as RGBA bytes, for a PNG encoder. */
export function rgbaOf(pixels) {
  return new Uint8Array(pixels.data.buffer);
}

export class Pixels {
  constructor(width, height, data = new Uint32Array(width * height)) {
    this.width = width;
    this.height = height;
    this.data = data;
  }

  clear(fill = 0) {
    this.data.fill(fill);
  }

  /** Rows from the top. Whatever falls outside the picture is cut off. */
  rect(x, y, width, height, fill) {
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const right = Math.min(this.width, x + width);
    const bottom = Math.min(this.height, y + height);
    // Wholly outside: fill() would read an end below its start as the far end.
    if (right <= left || bottom <= top) return;
    for (let row = top; row < bottom; row += 1)
      this.data.fill(fill, row * this.width + left, row * this.width + right);
  }

  /** Draws a sprite by its top-left corner. Clear pixels leave what is under. */
  blit(sprite, x, y) {
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const right = Math.min(this.width, x + sprite.width);
    const bottom = Math.min(this.height, y + sprite.height);
    for (let row = top; row < bottom; row += 1) {
      const from = (row - y) * sprite.width + (left - x);
      const to = row * this.width + left;
      for (let col = left; col < right; col += 1) {
        const pixel = sprite.data[from + (col - left)];
        if (pixel !== 0) this.data[to + (col - left)] = pixel;
      }
    }
  }

  /** The picture with every pixel grown into a `times` by `times` square. */
  scaled(times) {
    const big = new Pixels(this.width * times, this.height * times);
    for (let row = 0; row < this.height; row += 1)
      for (let col = 0; col < this.width; col += 1)
        big.rect(
          col * times,
          row * times,
          times,
          times,
          this.data[row * this.width + col],
        );
    return big;
  }

  /**
   * Words in one of the exported pixel fonts (a letter to its rows, joined by
   * "/"). `x`, `y` is the top of the first line, at the left, middle or right
   * end of the words. An outline rings every letter a pixel deep; a shadow is
   * the letter, outline and all, two pixels down and right.
   */
  text(
    words,
    x,
    y,
    fill,
    { font, scale = 1, align = "left", outline = 0, shadow = 0 } = {},
  ) {
    const width = textWidth(words, font, scale);
    if (width <= 0) return;
    const left =
      align === "center"
        ? Math.round(x - width / 2)
        : align === "right"
          ? Math.round(x) - width
          : Math.round(x);
    const lit = litPixels(words, font, scale);
    const stamp = (dx, dy, size, value) => {
      for (let i = 0; i < lit.length; i += 2)
        this.rect(left + lit[i] + dx, y + lit[i + 1] + dy, size, size, value);
    };
    if (shadow) stamp(outline ? 1 : 2, outline ? 1 : 2, scale + 2, shadow);
    if (outline) stamp(-1, -1, scale + 2, outline);
    stamp(0, 0, scale, fill);
  }
}

/** A pixel font's step from one letter to the next: its width and a gap. */
function advanceOf(font) {
  const any = Object.values(font)[0] ?? "";
  return (any.split("/")[0] ?? "").length + 1;
}

/** How wide words are, in pixels. */
export function textWidth(words, font, scale = 1) {
  if (words.length === 0) return 0;
  return (words.length * advanceOf(font) - 1) * scale;
}

const litCache = new WeakMap();
/** Where the words light pixels: x, y pairs, already scaled. */
function litPixels(words, font, scale) {
  let forFont = litCache.get(font);
  if (!forFont) litCache.set(font, (forFont = new Map()));
  const key = `${scale}|${words}`;
  let lit = forFont.get(key);
  if (lit) return lit;
  lit = [];
  const advance = advanceOf(font);
  [...words.toUpperCase()].forEach((letter, index) => {
    const rows = (font[letter] ?? font[" "] ?? "").split("/");
    rows.forEach((row, gy) => {
      for (let gx = 0; gx < row.length; gx += 1)
        if (row[gx] === "X")
          lit.push((index * advance + gx) * scale, gy * scale);
    });
  });
  // The HUD re-asks for the same few lines every frame; anything else is rare.
  if (forFont.size > 400) forFont.clear();
  forFont.set(key, lit);
  return lit;
}

/**
 * A sprite turned by an angle, picking the nearest pixel: the fan's parts
 * tumble this way. The turned sprite is centered where the original was.
 */
export function turned(sprite, angle) {
  const { width, height } = sprite;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const targetWidth = Math.max(
    1,
    Math.ceil(Math.abs(width * cosine) + Math.abs(height * sine) - 1e-9),
  );
  const targetHeight = Math.max(
    1,
    Math.ceil(Math.abs(width * sine) + Math.abs(height * cosine) - 1e-9),
  );
  const data = new Uint32Array(targetWidth * targetHeight);
  const sourceX = (width - 1) / 2;
  const sourceY = (height - 1) / 2;
  const targetX = (targetWidth - 1) / 2;
  const targetY = (targetHeight - 1) / 2;
  for (let y = 0; y < targetHeight; y += 1) {
    for (let x = 0; x < targetWidth; x += 1) {
      const dx = x - targetX;
      const dy = y - targetY;
      const sx = Math.round(dx * cosine - dy * sine + sourceX);
      const sy = Math.round(dx * sine + dy * cosine + sourceY);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
      data[y * targetWidth + x] = sprite.data[sy * width + sx];
    }
  }
  return { width: targetWidth, height: targetHeight, data };
}

/** The sprites by name, each cut out of the atlas the first time it is asked for. */
export class Art {
  constructor(places, atlas) {
    this.places = places;
    this.atlas = atlas;
    this.cache = new Map();
  }

  sprite(name) {
    let sprite = this.cache.get(name);
    if (!sprite) {
      const place = this.places[name];
      if (!place) throw new Error(`no sprite named ${name}`);
      const [x, y, width, height] = place;
      const data = new Uint32Array(width * height);
      for (let row = 0; row < height; row += 1) {
        const from = (y + row) * this.atlas.width + x;
        data.set(this.atlas.data.subarray(from, from + width), row * width);
      }
      sprite = { width, height, data };
      this.cache.set(name, sprite);
    }
    return sprite;
  }
}
