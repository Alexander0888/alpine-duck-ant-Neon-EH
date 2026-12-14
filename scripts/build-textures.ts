import path from 'node:path';
import {
  blendPixel,
  createImage,
  drawFilledEllipse,
  drawLine,
  hash2,
  heightToNormalMap,
  savePng,
  setPixel,
  tileableFbm,
} from './lib/png.ts';

const TEX_DIR = path.join(process.cwd(), 'public/assets/textures');

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

async function buildHayTextures() {
  const size = 512;
  const diff = createImage(size, size, 178, 146, 74, 255);
  const height = new Float32Array(size * size);
  const rng = seededRng(4201);

  // Base warm straw mottling
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileableFbm(x / size, y / size, 8, 4, 101);
      const baseR = 152 + n * 58;
      const baseG = 122 + n * 48;
      const baseB = 56 + n * 30;
      setPixel(diff, x, y, baseR, baseG, baseB, 255);
      height[y * size + x] = n * 0.35;
    }
  }

  // Layered golden straw stalks (wrapped seamlessly)
  for (let i = 0; i < 1600; i++) {
    const x0 = rng() * size;
    const y0 = rng() * size;
    const angle = (rng() - 0.5) * 0.65 + (i % 5 === 0 ? Math.PI * 0.5 * (rng() - 0.5) : 0);
    const len = 35 + rng() * 90;
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    const shade = 0.72 + rng() * 0.45;
    const r = Math.min(242, 198 * shade + (rng() - 0.5) * 18);
    const g = Math.min(212, 164 * shade + (rng() - 0.5) * 14);
    const b = Math.min(120, 74 * shade + (rng() - 0.5) * 12);
    const thickness = 1.6 + rng() * 2.2;

    // Subtle dark shadow alongside stalk
    drawLine(diff, x0, y0 + 2, x1, y1 + 2, thickness * 1.15, 76, 58, 26, 95, true);
    drawLine(diff, x0, y0, x1, y1, thickness, r, g, b, 235, true);

    // Accumulate heightmap along stalk
    const steps = Math.ceil(len * 0.8);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = ((Math.round(x0 + (x1 - x0) * t) % size) + size) % size;
      const py = ((Math.round(y0 + (y1 - y0) * t) % size) + size) % size;
      height[py * size + px] = Math.min(1, height[py * size + px] + 0.22 * shade);
    }
  }

  const nor = heightToNormalMap(height, size, size, 3.2);
  await savePng(diff, path.join(TEX_DIR, 'hay_straw_diff.png'));
  await savePng(nor, path.join(TEX_DIR, 'hay_straw_nor.png'));
}

async function buildCorkTextures() {
  const size = 512;
  const diff = createImage(size, size, 194, 154, 108, 255);
  const height = new Float32Array(size * size);
  const rng = seededRng(7711);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const coarse = tileableFbm(u, v, 10, 4, 301);
      const fine = tileableFbm(u, v, 32, 3, 507);
      const grain = coarse * 0.65 + fine * 0.35;
      const r = 172 + grain * 56;
      const g = 132 + grain * 48;
      const b = 88 + grain * 36;
      setPixel(diff, x, y, r, g, b, 255);
      height[y * size + x] = 0.65 + grain * 0.35;
    }
  }

  // Natural dark lenticels / pores in cork bark
  for (let i = 0; i < 650; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rx = 2 + rng() * 8;
    const ry = 1.2 + rng() * 3.5;
    const angle = (rng() - 0.5) * 0.5;
    const dark = 0.45 + rng() * 0.35;
    drawFilledEllipse(diff, cx, cy, rx, ry, angle, 98 * dark, 66 * dark, 38 * dark, 175, 1.8);
    // Dent heightmap
    const minX = Math.floor(cx - rx - 1);
    const maxX = Math.ceil(cx + rx + 1);
    const minY = Math.floor(cy - ry - 1);
    const maxY = Math.ceil(cy + ry + 1);
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const dx = (px - cx) / rx;
        const dy = (py - cy) / ry;
        if (dx * dx + dy * dy <= 1) {
          const wx = ((px % size) + size) % size;
          const wy = ((py % size) + size) % size;
          height[wy * size + wx] *= 0.45;
        }
      }
    }
  }

  const nor = heightToNormalMap(height, size, size, 2.8);
  await savePng(diff, path.join(TEX_DIR, 'cork_diff.png'));
  await savePng(nor, path.join(TEX_DIR, 'cork_nor.png'));
}

async function buildPineFrondTexture() {
  const size = 512;
  const img = createImage(size, size, 32, 54, 28, 0);
  const rng = seededRng(8821);

  const drawSpruceTwig = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    needleLen: number,
    density: number,
    stemWidth: number,
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const dir = Math.atan2(dy, dx);

    // Draw dark pine needles along both sides of twig
    const count = Math.floor(len * density);
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const bx = x0 + dx * t;
      const by = y0 + dy * t;
      const taper = 0.45 + 0.55 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.72);
      for (const side of [-1, 1]) {
        const spread = side * (0.48 + rng() * 0.52);
        const a = dir + spread;
        const nl = needleLen * taper * (0.72 + rng() * 0.45);
        const nx = bx + Math.cos(a) * nl;
        const ny = by + Math.sin(a) * nl;
        // Natural Alpine spruce tones (deep blue-green interior, fresher sunlit green tips)
        const sun = 0.65 + 0.45 * t + (rng() - 0.5) * 0.25;
        const r = Math.min(105, 32 * sun + rng() * 14);
        const g = Math.min(138, 66 * sun + rng() * 18);
        const b = Math.min(72, 34 * sun + rng() * 10);
        drawLine(img, bx, by, nx, ny, 2.3 + rng() * 1.5, r, g, b, 255);
      }
    }

    // Woody brown twig spine
    drawLine(img, x0, y0, x1, y1, stemWidth, 74, 52, 34, 255);
  };

  // Main central spruce bough from bottom-center (256, 495) up to (256, 32)
  const subBranches: Array<[number, number, number, number, number]> = [
    [256, 445, 76, 355, 28],
    [256, 440, 438, 350, 28],
    [256, 375, 58, 265, 32],
    [256, 370, 456, 260, 32],
    [256, 300, 72, 185, 30],
    [256, 295, 442, 182, 30],
    [256, 225, 108, 122, 26],
    [256, 220, 405, 118, 26],
    [256, 155, 148, 72, 22],
    [256, 150, 366, 70, 22],
    [256, 95, 196, 42, 17],
    [256, 95, 316, 42, 17],
  ];

  // Tertiary sprigs on side branches for rich lush volume
  for (const [sx, sy, ex, ey, nlen] of subBranches) {
    drawSpruceTwig(sx, sy, ex, ey, nlen, 0.58, 4.2);
    const mx = (sx + ex) * 0.5;
    const my = (sy + ey) * 0.5;
    const side = ex < sx ? -1 : 1;
    drawSpruceTwig(mx, my, mx + side * 46, my - 46, nlen * 0.72, 0.55, 2.5);
    drawSpruceTwig(mx, my, mx + side * 24, my + 24, nlen * 0.62, 0.5, 2.2);
  }
  drawSpruceTwig(256, 496, 256, 26, 30, 0.62, 6.5);

  await savePng(img, path.join(TEX_DIR, 'pine_frond.png'));
}

async function buildLeafClusterTexture() {
  const size = 512;
  const img = createImage(size, size, 58, 86, 36, 0);
  const rng = seededRng(5531);

  // Subtle branching wooden twigs
  const twigs: Array<[number, number, number, number]> = [
    [256, 488, 256, 90],
    [256, 380, 115, 240],
    [256, 365, 398, 232],
    [256, 270, 130, 140],
    [256, 260, 386, 135],
    [256, 185, 185, 85],
    [256, 180, 330, 82],
  ];
  for (const [x0, y0, x1, y1] of twigs) {
    drawLine(img, x0, y0, x1, y1, 4.5, 82, 62, 42, 255);
  }

  // Lush deciduous Alpine beech/birch leaves
  for (let i = 0; i < 165; i++) {
    const t = twigs[i % twigs.length];
    const p = 0.15 + rng() * 0.92;
    const bx = t[0] + (t[2] - t[0]) * p + (rng() - 0.5) * 68;
    const by = t[1] + (t[3] - t[1]) * p + (rng() - 0.5) * 68;
    const rx = 18 + rng() * 18;
    const ry = 10 + rng() * 9;
    const angle = rng() * Math.PI * 2;
    const warm = rng();
    const r = 54 + warm * 48 + rng() * 14;
    const g = 92 + warm * 46 + rng() * 18;
    const b = 34 + warm * 18 + rng() * 10;
    // Darker back leaf shadow + sunlit leaf
    drawFilledEllipse(img, bx + 2, by + 3, rx, ry, angle, r * 0.58, g * 0.58, b * 0.58, 255, 1.0);
    drawFilledEllipse(img, bx, by, rx * 0.94, ry * 0.9, angle, r, g, b, 255, 1.0);
    // Central leaf vein highlight
    drawLine(
      img,
      bx - Math.cos(angle) * rx * 0.7,
      by - Math.sin(angle) * rx * 0.7,
      bx + Math.cos(angle) * rx * 0.7,
      by + Math.sin(angle) * rx * 0.7,
      1.2,
      Math.min(255, r * 1.2),
      Math.min(255, g * 1.18),
      Math.min(255, b * 1.1),
      190,
    );
  }

  await savePng(img, path.join(TEX_DIR, 'leaf_cluster.png'));
}

async function buildFernTexture() {
  const size = 256;
  const img = createImage(size, size, 48, 84, 34, 0);
  drawLine(img, 128, 248, 128, 18, 3.5, 58, 92, 34, 255);
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const y = 228 - t * 202;
    const span = (1 - Math.abs(t - 0.35) * 1.18) * 92;
    if (span < 10) continue;
    const bright = 0.78 + t * 0.32;
    for (const side of [-1, 1]) {
      const ex = 128 + side * span;
      const ey = y - 14;
      drawLine(img, 128, y, ex, ey, 2.0, 56 * bright, 96 * bright, 34 * bright, 255);
      const leaflets = Math.max(3, Math.floor(span / 10));
      for (let j = 1; j <= leaflets; j++) {
        const lt = j / leaflets;
        const lx = 128 + (ex - 128) * lt;
        const ly = y + (ey - y) * lt;
        const lsize = (1 - lt * 0.55) * 8.5;
        drawFilledEllipse(
          img,
          lx,
          ly,
          lsize,
          lsize * 0.45,
          side * 0.55,
          52 * bright,
          102 * bright,
          36 * bright,
          255,
          0.6,
        );
      }
    }
  }
  await savePng(img, path.join(TEX_DIR, 'fern_frond.png'));
}

async function buildCowCoatTextures() {
  const size = 512;

  const makeCoat = async (
    filename: string,
    base: [number, number, number],
    patch: [number, number, number],
    patchThreshold: number,
    seed: number,
    bellyLighten = true,
  ) => {
    const img = createImage(size, size, base[0], base[1], base[2], 255);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        // Organic hide spots + fine directional hair streaks
        const spotNoise = tileableFbm(u, v, 3, 4, seed);
        const hairNoise = tileableFbm(u * 2.5, v * 0.8, 24, 3, seed + 51);
        const micro = hash2(x, y, seed + 99) * 0.06;

        let mix = 0;
        if (patchThreshold > 0) {
          const edge = (spotNoise - patchThreshold) * 14;
          mix = Math.max(0, Math.min(1, 0.5 + edge));
        }

        let r = base[0] * (1 - mix) + patch[0] * mix;
        let g = base[1] * (1 - mix) + patch[1] * mix;
        let b = base[2] * (1 - mix) + patch[2] * mix;

        // Subtle warm shading across belly/back + hair texture
        const belly = bellyLighten ? Math.max(0, (v - 0.65) * 0.25) : 0;
        const shade = 0.88 + hairNoise * 0.2 + micro + belly;
        setPixel(img, x, y, r * shade, g * shade, b * shade, 255);
      }
    }
    await savePng(img, path.join(TEX_DIR, filename));
  };

  // 4 authentic Swiss Alpine cow breeds (NEVER green!)
  await makeCoat('cow_brown.png', [108, 82, 62], [136, 112, 92], 0.62, 1101); // Brown Swiss
  await makeCoat('cow_simmental.png', [236, 229, 214], [176, 98, 52], 0.48, 2202, false); // Simmental red-white
  await makeCoat('cow_holstein.png', [238, 236, 228], [34, 32, 30], 0.51, 3303, false); // Holstein black-white
  await makeCoat('cow_fawn.png', [176, 140, 102], [214, 192, 162], 0.58, 4404); // Light Alpine fawn
}

async function buildBarnDuckCarvingTexture() {
  const size = 512;
  const img = createImage(size, size, 112, 86, 58, 255);
  const height = new Float32Array(size * size);

  // Aged weathered wooden board grain
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const grain = tileableFbm(u * 0.4, v * 4.5, 8, 4, 901);
      const streak = tileableFbm(u * 0.2, v * 12, 12, 2, 902);
      const plankGap = Math.abs(((x % 128) - 64) / 64) > 0.96 ? 0.45 : 1.0;
      const shade = (0.72 + grain * 0.3 + streak * 0.14) * plankGap;
      setPixel(img, x, y, 128 * shade, 96 * shade, 66 * shade, 255);
      height[y * size + x] = 0.65 + grain * 0.25;
    }
  }

  // Subtle carved wooden border frame
  const drawCarvedRing = (x0: number, y0: number, x1: number, y1: number) => {
    drawLine(img, x0, y0, x1, y1, 8, 48, 34, 22, 230);
    drawLine(img, x0 + 2, y0 + 2, x1 + 2, y1 + 2, 3, 174, 140, 100, 180);
  };
  drawCarvedRing(34, 34, 478, 34);
  drawCarvedRing(478, 34, 478, 478);
  drawCarvedRing(478, 478, 34, 478);
  drawCarvedRing(34, 478, 34, 34);

  // Hand-carved unmistakable unified Mallard Duck silhouette in relief!
  const parts: Array<[number, number, number, number, number]> = [
    [224, 308, 114, 58, -0.05], // body
    [124, 286, 46, 20, -0.45], // upturned tail
    [312, 232, 30, 68, -0.18], // neck
    [334, 158, 43, 36, 0.04], // head
  ];

  // Pass 1: Recessed carved shadow around the entire unified duck silhouette
  for (const [cx, cy, rx, ry, ang] of parts) {
    drawFilledEllipse(img, cx + 5, cy + 6, rx + 7, ry + 7, ang, 40, 26, 16, 235, 2.5);
  }
  drawLine(img, 368, 159, 435, 171, 22, 40, 26, 16, 235);

  // Pass 2: Unified smooth carved wood relief body (no overlapping internal shadows!)
  for (const [cx, cy, rx, ry, ang] of parts) {
    drawFilledEllipse(img, cx, cy, rx, ry, ang, 186, 148, 102, 255, 1.5);
  }
  drawLine(img, 364, 154, 429, 165, 15, 198, 158, 104, 255);

  // Pass 3: Subtle woodgrain modulation over carved relief + carved wing/eye details
  for (let y = 90; y < 380; y++) {
    for (let x = 75; x < 455; x++) {
      const o = (y * size + x) * 4;
      const g = tileableFbm((x / size) * 0.4, (y / size) * 5.0, 8, 3, 901);
      const mult = 0.88 + g * 0.22;
      img.data[o] = Math.min(255, Math.round(img.data[o] * mult));
      img.data[o + 1] = Math.min(255, Math.round(img.data[o + 1] * mult));
      img.data[o + 2] = Math.min(255, Math.round(img.data[o + 2] * mult));
    }
  }
  // Carved wing feather grooves, collar band & eye
  drawLine(img, 160, 294, 292, 304, 6, 56, 38, 24, 215);
  drawLine(img, 174, 318, 282, 326, 4.5, 56, 38, 24, 200);
  drawLine(img, 286, 206, 340, 202, 5, 222, 194, 150, 210);
  drawFilledEllipse(img, 348, 150, 7, 7, 0, 36, 22, 12, 255, 0.8);
  // Carved rustic wave ripples beneath duck
  drawLine(img, 106, 394, 406, 394, 8, 46, 32, 20, 220);
  drawLine(img, 138, 424, 374, 424, 6, 46, 32, 20, 200);

  await savePng(img, path.join(TEX_DIR, 'barn_duck_carving.png'));
}

async function buildDuckPlumageTextures() {
  // Body UV: u = around body (0 = top/back, 0.25 = right flank, 0.5 = belly, 0.75 = left flank, 1 = top/back)
  //          v = along spine (0 = tail tip, 1 = front breast/neck base)
  const size = 512;
  const body = createImage(size, size, 120, 118, 112, 255);
  for (let y = 0; y < size; y++) {
    const v = 1 - y / (size - 1); // v=0 tail, v=1 neck base
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Symmetry around dorsal spine: d=0 on top back, d=1 on belly
      const d = 1 - Math.abs(2 * u - 1); // 0 at u=0/1 (top), 1 at u=0.5 (belly)
      const backWeight = Math.max(0, Math.min(1, 1 - d * 2.1));
      const flankWeight = Math.max(0, 1 - Math.abs(d - 0.52) * 2.4);
      const feather = tileableFbm(u * 4, v * 8, 12, 3, 601);
      const vermiculation = Math.sin(v * 230 + feather * 12) * 0.5 + 0.5;
      const micro = hash2(x, y, 607) * 0.08;

      // Base pale vermiculated grey-cream flanks & belly (Mallard drake)
      let r = 178 - vermiculation * 38 + feather * 18;
      let g = 174 - vermiculation * 38 + feather * 17;
      let b = 166 - vermiculation * 36 + feather * 16;

      // Warm brownish-olive mantle / back feathers
      const backR = 92 + feather * 36;
      const backG = 78 + feather * 28;
      const backB = 62 + feather * 20;
      r = r * (1 - backWeight) + backR * backWeight;
      g = g * (1 - backWeight) + backG * backWeight;
      b = b * (1 - backWeight) + backB * backWeight;

      // Dark black-green rump near tail (v < 0.16)
      if (v < 0.18) {
        const t = Math.max(0, Math.min(1, (0.18 - v) / 0.12));
        r = r * (1 - t) + (28 + feather * 16) * t;
        g = g * (1 - t) + (34 + feather * 18) * t;
        b = b * (1 - t) + (30 + feather * 15) * t;
      }

      // Rich glossy chestnut-brown breast (v > 0.66, strongest on chest/belly & sides)
      if (v > 0.62) {
        const chestT = Math.max(0, Math.min(1, (v - 0.62) / 0.14)) * (0.45 + 0.55 * (1 - backWeight * 0.7));
        const chR = 112 + feather * 30;
        const chG = 52 + feather * 16;
        const chB = 34 + feather * 12;
        r = r * (1 - chestT) + chR * chestT;
        g = g * (1 - chestT) + chG * chestT;
        b = b * (1 - chestT) + chB * chestT;
      }

      // Crisp white drake neck ring right at top of breast (v > 0.91)
      if (v > 0.90) {
        const ringT = Math.max(0, Math.min(1, (v - 0.90) / 0.05));
        r = r * (1 - ringT) + 242 * ringT;
        g = g * (1 - ringT) + 240 * ringT;
        b = b * (1 - ringT) + 234 * ringT;
      }

      // Subtle feather barb overlap shading
      const barb = 0.92 + Math.sin(u * 90 + v * 12) * 0.04 + flankWeight * 0.04 + micro;
      setPixel(body, x, y, r * barb, g * barb, b * barb, 255);
    }
  }
  await savePng(body, path.join(TEX_DIR, 'duck_body_diff.png'));

  // Wing UV: u = root (0) -> wingtip (1), v = leading edge (0) -> trailing flight feathers (1)
  const wing = createImage(size, size, 96, 86, 74, 255);
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const featherIdx = Math.floor(u * 20);
      const featherFrac = (u * 20) % 1;
      const shaft = Math.abs(featherFrac - 0.5) < 0.045 ? 0.84 : 1.0;
      const edgeDark = featherFrac < 0.08 || featherFrac > 0.92 ? 0.72 : 1.0;
      const noise = tileableFbm(u * 4, v * 4, 8, 3, 709);

      // Grey-brown wing coverts (top/leading edge)
      let r = 114 + noise * 32;
      let g = 104 + noise * 28;
      let b = 90 + noise * 24;

      // Iconic Mallard speculum patch (u: 0.14..0.62, v: 0.44..0.76)
      if (u > 0.14 && u < 0.64 && v > 0.40 && v < 0.80) {
        if (v < 0.46 || v > 0.74) {
          // Crisp white wing bars bordering the speculum
          r = 238;
          g = 236;
          b = 232;
        } else if (v < 0.51 || v > 0.69) {
          // Velvety black inner border
          r = 24;
          g = 26;
          b = 30;
        } else {
          // Metallic iridescent royal-violet-blue speculum!
          r = 34 + noise * 22;
          g = 72 + noise * 28;
          b = 178 + noise * 42;
        }
      } else if (u >= 0.64 || v >= 0.76) {
        // Darker slate-brown primary flight feathers
        r = 78 + noise * 24;
        g = 70 + noise * 22;
        b = 64 + noise * 20;
      }

      const shade = shaft * edgeDark * (0.9 + ((featherIdx % 3) * 0.04));
      setPixel(wing, x, y, r * shade, g * shade, b * shade, 255);
    }
  }
  await savePng(wing, path.join(TEX_DIR, 'duck_wing_diff.png'));
}

async function buildChaletWindowTexture() {
  const size = 256;
  const img = createImage(size, size, 32, 44, 58, 255);
  // Subtle sky-blue glass gradient with warm indoor hint
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = y / size;
      const glint = Math.max(0, 1 - Math.abs((x + y * 0.7) / size - 0.82) * 5.5) * 48;
      const r = 46 + t * 38 + glint;
      const g = 62 + t * 34 + glint;
      const b = 78 + (1 - t) * 32 + glint;
      setPixel(img, x, y, r, g, b, 255);
    }
  }
  // Wooden outer frame + classic Swiss cross muntins
  const frameCol: [number, number, number] = [232, 225, 212];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const outer = x < 16 || x >= size - 16 || y < 16 || y >= size - 16;
      const midV = Math.abs(x - size / 2) < 6;
      const midH = Math.abs(y - size / 2) < 6;
      const topH = Math.abs(y - size * 0.28) < 4;
      if (outer || midV || midH || topH) {
        blendPixel(img, x, y, frameCol[0], frameCol[1], frameCol[2], 255);
      }
    }
  }
  await savePng(img, path.join(TEX_DIR, 'window_chalet.png'));
}

async function main() {
  console.log('Generating custom PBR textures...');
  await buildHayTextures();
  await buildCorkTextures();
  await buildPineFrondTexture();
  await buildLeafClusterTexture();
  await buildFernTexture();
  await buildCowCoatTextures();
  await buildBarnDuckCarvingTexture();
  await buildDuckPlumageTextures();
  await buildChaletWindowTexture();
  console.log('All custom textures generated in public/assets/textures/!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
