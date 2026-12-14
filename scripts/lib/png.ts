import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export function createImage(width: number, height: number, r = 0, g = 0, b = 0, a = 255): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = a;
  }
  return { width, height, data };
}

export function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function setPixel(img: RgbaImage, x: number, y: number, r: number, g: number, b: number, a = 255): void {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const o = (y * img.width + x) * 4;
  img.data[o] = clampByte(r);
  img.data[o + 1] = clampByte(g);
  img.data[o + 2] = clampByte(b);
  img.data[o + 3] = clampByte(a);
}

export function blendPixel(img: RgbaImage, x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height || a <= 0) return;
  const o = (y * img.width + x) * 4;
  const srcA = a / 255;
  const dstA = img.data[o + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  img.data[o] = clampByte((r * srcA + img.data[o] * dstA * (1 - srcA)) / outA);
  img.data[o + 1] = clampByte((g * srcA + img.data[o + 1] * dstA * (1 - srcA)) / outA);
  img.data[o + 2] = clampByte((b * srcA + img.data[o + 2] * dstA * (1 - srcA)) / outA);
  img.data[o + 3] = clampByte(outA * 255);
}

export function drawLine(
  img: RgbaImage,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  r: number,
  g: number,
  b: number,
  a = 255,
  wrap = false,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(len * 1.5));
  const rad = thickness * 0.5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x0 + dx * t;
    const cy = y0 + dy * t;
    const minX = Math.floor(cx - rad - 1);
    const maxX = Math.ceil(cx + rad + 1);
    const minY = Math.floor(cy - rad - 1);
    const maxY = Math.ceil(cy + rad + 1);
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = Math.hypot(px - cx, py - cy);
        if (d <= rad + 0.75) {
          const edge = d <= rad - 0.5 ? 1 : Math.max(0, 1 - (d - (rad - 0.5)) / 1.25);
          const tx = wrap ? ((px % img.width) + img.width) % img.width : px;
          const ty = wrap ? ((py % img.height) + img.height) % img.height : py;
          blendPixel(img, tx, ty, r, g, b, a * edge);
        }
      }
    }
  }
}

export function drawFilledEllipse(
  img: RgbaImage,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  r: number,
  g: number,
  b: number,
  a = 255,
  softness = 1.5,
): void {
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const bound = Math.ceil(Math.max(rx, ry) + softness + 2);
  for (let py = Math.floor(cy - bound); py <= Math.ceil(cy + bound); py++) {
    for (let px = Math.floor(cx - bound); px <= Math.ceil(cx + bound); px++) {
      const dx = px - cx;
      const dy = py - cy;
      const lx = (dx * cos - dy * sin) / rx;
      const ly = (dx * sin + dy * cos) / ry;
      const d = Math.hypot(lx, ly);
      if (d <= 1 + softness / Math.min(rx, ry)) {
        const edge = d <= 1 ? 1 : Math.max(0, 1 - (d - 1) / (softness / Math.min(rx, ry)));
        blendPixel(img, px, py, r, g, b, a * edge);
      }
    }
  }
}

// Deterministic hash & tileable value noise
export function hash2(ix: number, iy: number, seed = 1337): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function tileableNoise(u: number, v: number, freq: number, seed = 1337): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % freq) + freq) % freq;
  const iy0 = ((y0 % freq) + freq) % freq;
  const ix1 = (ix0 + 1) % freq;
  const iy1 = (iy0 + 1) % freq;
  const a = hash2(ix0, iy0, seed);
  const b = hash2(ix1, iy0, seed);
  const c = hash2(ix0, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export function tileableFbm(u: number, v: number, baseFreq: number, octaves = 4, seed = 1337): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise(u, v, freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export function heightToNormalMap(height: Float32Array, width: number, heightPx: number, strength = 2.5): RgbaImage {
  const img = createImage(width, heightPx, 128, 128, 255, 255);
  const sample = (x: number, y: number) => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % heightPx) + heightPx) % heightPx;
    return height[wy * width + wx];
  };
  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < width; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y + 1);
      const hU = sample(x, y - 1);
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      setPixel(
        img,
        x,
        y,
        (dx * invLen * 0.5 + 0.5) * 255,
        (dy * invLen * 0.5 + 0.5) * 255,
        (dz * invLen * 0.5 + 0.5) * 255,
        255,
      );
    }
  }
  return img;
}

// CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodePng(img: RgbaImage): Buffer {
  const { width, height, data } = img;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter None
    const srcStart = y * width * 4;
    raw.set(data.subarray(srcStart, srcStart + width * 4), rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export async function savePng(img: RgbaImage, filePath: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const buf = encodePng(img);
  await fs.writeFile(filePath, buf);
}
