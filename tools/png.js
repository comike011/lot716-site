// Reads and writes 8-bit PNGs: the atlas and the page's pictures in, the
// screenshots out. Only what this site's own files use, with no filters on the
// way out so the pictures stay simple.
import { deflateSync, inflateSync } from "node:zlib";
import { fromRGBA, Pixels, rgbaOf } from "../js/pixels.js";

const SIGNATURE = "89504e470d0a1a0a";
const BYTES_PER_PIXEL = { 0: 1, 2: 3, 4: 2, 6: 4 };

/** A decoded PNG file as a picture. */
export function readPng(file) {
  if (file.toString("hex", 0, 8) !== SIGNATURE) throw new Error("not a PNG");
  let width = 0;
  let height = 0;
  let channels = 0;
  const data = [];
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at);
    const type = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + size);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8];
      const color = body[9];
      channels = BYTES_PER_PIXEL[color];
      if (depth !== 8 || !channels || body[12] !== 0)
        throw new Error(
          `unsupported PNG: ${depth}-bit, color type ${color}${body[12] ? ", interlaced" : ""}`,
        );
    } else if (type === "IDAT") data.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error(`unknown PNG row filter ${filter}`);
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? out[y * stride + i - channels] : 0;
      const b = y ? out[(y - 1) * stride + i] : 0;
      const c = y && i >= channels ? out[(y - 1) * stride + i - channels] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[y * stride + i] =
        (raw[y * (stride + 1) + 1 + i] +
          [0, a, b, (a + b) >> 1, paeth][filter]) &
        255;
    }
  }
  if (channels === 4) return new Pixels(width, height, fromRGBA(out));
  // Gray, gray with alpha, or RGB: made opaque RGBA first.
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const at = i * channels;
    const gray = out[at];
    rgba.set(
      channels === 3
        ? [out[at], out[at + 1], out[at + 2], 255]
        : [gray, gray, gray, channels === 2 ? out[at + 1] : 255],
      i * 4,
    );
  }
  return new Pixels(width, height, fromRGBA(rgba));
}

const CRC = new Int32Array(256).map((_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});
const crc32 = (bytes) => {
  let value = -1;
  for (const byte of bytes) value = CRC[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ -1) >>> 0;
};

function chunk(type, body) {
  const typeBytes = Buffer.from(type, "latin1");
  return Buffer.concat([
    Buffer.from([
      body.length >>> 24,
      body.length >>> 16,
      body.length >>> 8,
      body.length,
    ]),
    typeBytes,
    body,
    Buffer.from([
      ...[0, 8, 16, 24].map(
        (shift) => (crc32(Buffer.concat([typeBytes, body])) >>> shift) & 255,
      ),
    ]),
  ]);
}

/** The picture as a PNG file, each pixel grown into a `scale` by `scale` square. */
export function writePng(picture, scale = 1) {
  const big = scale === 1 ? picture : picture.scaled(scale);
  const rowBytes = big.width * 4;
  const raw = Buffer.alloc((rowBytes + 1) * big.height);
  const bytes = rgbaOf(big);
  for (let y = 0; y < big.height; y += 1) {
    raw[y * (rowBytes + 1)] = 0;
    raw.set(
      bytes.subarray(y * rowBytes, (y + 1) * rowBytes),
      y * (rowBytes + 1) + 1,
    );
  }
  const size = Buffer.alloc(13);
  size.writeUInt32BE(big.width, 0);
  size.writeUInt32BE(big.height, 4);
  size[8] = 8;
  size[9] = 6;
  return Buffer.concat([
    Buffer.from(SIGNATURE, "hex"),
    chunk("IHDR", size),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
