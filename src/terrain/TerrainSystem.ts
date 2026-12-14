import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { clamp, distToSegment2D, fbm2D, ridgedNoise2D, smoothstep } from '../utils/math';

export type SurfaceType = 'grass' | 'dirt' | 'cobble' | 'rock' | 'stream' | 'wood_bridge';

export interface RoadPolyline {
  width: number;
  surface: 'dirt' | 'cobble';
  points: Array<[number, number]>;
}

export interface FlatPad {
  x: number;
  z: number;
  radius: number;
  blend: number;
  targetHeight?: number;
}

export interface BridgeSpec {
  x: number;
  z: number;
  rotationY: number;
  width: number;
  length: number;
  deckY: number;
}

export interface TerrainTextures {
  grassDiff: THREE.Texture;
  grassNor: THREE.Texture;
  dirtDiff: THREE.Texture;
  cobbleDiff: THREE.Texture;
  rockDiff: THREE.Texture;
}

/** Main village square center & landmark coordinates shared across terrain and builders */
export const VILLAGE_SQUARE = { x: 0, z: 8, radius: 13.5 };
export const CHURCH_POS = { x: -8, z: -16 };

/** Connected village roads and trails linking all five districts with redundant routes */
export const ROAD_NETWORK: RoadPolyline[] = [
  // Main South-to-Center village road (start meadow -> central bridge -> village square)
  {
    width: 4.2,
    surface: 'dirt',
    points: [
      [0, 124],
      [0, 108],
      [0, 92],
      [2, 72],
      [4, 48],
      [2, 26],
      [0, 10],
    ],
  },
  // Central square cobblestone lanes
  {
    width: 4.0,
    surface: 'cobble',
    points: [
      [-18, 12],
      [-6, 10],
      [0, 8],
      [14, 10],
      [28, 14],
    ],
  },
  {
    width: 3.6,
    surface: 'cobble',
    points: [
      [0, 8],
      [-3, -6],
      [-6, -24],
      [-12, -46],
    ],
  },
  // West farm pasture loop
  {
    width: 3.6,
    surface: 'dirt',
    points: [
      [-18, 12],
      [-42, 16],
      [-72, 22],
      [-98, 34],
      [-108, 42],
    ],
  },
  {
    width: 3.4,
    surface: 'dirt',
    points: [
      [-72, 22],
      [-68, 52],
      [-62, 86],
      [-58, 106],
      [-28, 114],
      [0, 112],
    ],
  },
  {
    width: 3.2,
    surface: 'dirt',
    points: [
      [-72, 22],
      [-80, -14],
      [-88, -46],
      [-74, -84],
      [-52, -102],
      [-18, -104],
    ],
  },
  // West stream meadow trail
  {
    width: 2.8,
    surface: 'dirt',
    points: [
      [-62, 104],
      [-92, 100],
      [-114, 88],
    ],
  },
  // East forest loop
  {
    width: 3.4,
    surface: 'dirt',
    points: [
      [28, 14],
      [56, 20],
      [86, 28],
      [108, 34],
    ],
  },
  {
    width: 3.2,
    surface: 'dirt',
    points: [
      [56, 20],
      [62, 52],
      [62, 87],
      [56, 108],
      [28, 114],
      [0, 112],
    ],
  },
  {
    width: 3.0,
    surface: 'dirt',
    points: [
      [56, 20],
      [74, -12],
      [88, -48],
      [98, -70],
    ],
  },
  // Northern foothills connecting trail
  {
    width: 3.2,
    surface: 'dirt',
    points: [
      [-12, -46],
      [-16, -78],
      [-20, -104],
      [12, -106],
      [38, -104],
      [68, -88],
      [88, -48],
    ],
  },
];

export class TerrainSystem {
  private readonly pads: FlatPad[] = [];
  public readonly bridges: BridgeSpec[] = [];
  public terrainMesh: THREE.Mesh | null = null;
  public mountainMesh: THREE.Mesh | null = null;

  constructor() {
    // Register flat pads for start area, village square, church, and all 8 barn locations
    this.registerPad(GAME_CONFIG.map.playerStart.x, GAME_CONFIG.map.playerStart.z, 8, 8);
    this.registerPad(VILLAGE_SQUARE.x, VILLAGE_SQUARE.z, VILLAGE_SQUARE.radius, 9);
    this.registerPad(CHURCH_POS.x, CHURCH_POS.z, 9.5, 8);

    for (const spot of GAME_CONFIG.barn.spots) {
      this.registerPad(spot.x, spot.z, 7.5, 7.5);
    }

    // Build the 3 wooden bridges across the Alpine stream
    const bridgeXs = [-62, 0, 62];
    for (const bx of bridgeXs) {
      const bz = this.getStreamCenterZ(bx);
      const slope = this.getStreamCenterZ(bx + 1) - this.getStreamCenterZ(bx - 1);
      const bankY = Math.max(this.getRawHeight(bx, bz - 5.2), this.getRawHeight(bx, bz + 5.2));
      this.bridges.push({
        x: bx,
        z: bz,
        rotationY: -Math.atan2(slope, 2) * 0.45,
        width: 4.2,
        length: 9.6,
        deckY: bankY + 0.34,
      });
    }
  }

  public registerPad(x: number, z: number, radius: number, blend = 6): void {
    const baseH = this.getRawHeight(x, z);
    this.pads.push({ x, z, radius, blend, targetHeight: baseH });
  }

  /** Winding alpine stream centerline running west-to-east across the southern meadow */
  public getStreamCenterZ(x: number): number {
    return 90 + Math.sin(x * 0.028) * 7.5 + Math.cos(x * 0.062 + 0.6) * 2.8;
  }

  public getStreamHalfWidth(x: number): number {
    return 3.4 + Math.sin(x * 0.05 + 1.2) * 0.65;
  }

  public getStreamWaterLevel(x: number): number {
    const z = this.getStreamCenterZ(x);
    const bankSample = this.getBaseAlpineHeight(x, z);
    return bankSample - 0.55;
  }

  public isInsideStream(x: number, z: number): boolean {
    const cz = this.getStreamCenterZ(x);
    return Math.abs(z - cz) < this.getStreamHalfWidth(x) - 0.35;
  }

  private getBaseAlpineHeight(x: number, z: number): number {
    // Gentle upward alpine valley slope going South (+Z) -> North (-Z)
    const northSlope = smoothstep(125, -145, z) * 8.4;

    // Rolling Alpine hills, pasture swells, and natural stealth hollows
    const macro = (fbm2D(x * 0.0085 + 11.3, z * 0.0085 - 7.1, 4, 107) - 0.5) * 7.2;
    const medium = (fbm2D(x * 0.024 - 3.7, z * 0.024 + 5.9, 3, 223) - 0.5) * 2.8;
    const fine = (fbm2D(x * 0.065, z * 0.065, 2, 349) - 0.5) * 0.45;

    // Distinct western pasture knoll (natural visual cover near NW barn!)
    const westHill = Math.exp(-(((x + 86) ** 2) / 680 + ((z + 24) ** 2) / 520)) * 5.2;
    // Eastern forest ridge
    const eastRidge = Math.exp(-(((x - 96) ** 2) / 760 + ((z + 32) ** 2) / 640)) * 4.6;
    // Northern foothill rise
    const northKnolls = smoothstep(-58, -135, z) * (fbm2D(x * 0.022 + 5, z * 0.022, 3, 511) * 4.2);

    // Flatten the central village gently so chalets and square sit gracefully
    const villageFlatten = 1 - (1 - smoothstep(14, 52, Math.hypot(x, z - 6))) * 0.55;

    let h = 1.6 + northSlope + (macro + medium) * villageFlatten + fine + westHill + eastRidge + northKnolls;

    // Gentle valley rim ramp starting right near outer boundary (+/-145m)
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    if (edgeDist > 142) {
      const rim = smoothstep(142, 165, edgeDist);
      h += rim * 12.0;
    }

    return clamp(h, 0.2, 30);
  }

  private getRawHeight(x: number, z: number): number {
    let h = this.getBaseAlpineHeight(x, z);

    // Carve smooth alpine stream channel across southern meadow
    const streamZ = this.getStreamCenterZ(x);
    const halfW = this.getStreamHalfWidth(x);
    const distStream = Math.abs(z - streamZ);
    if (distStream < halfW + 4.5) {
      const cut = 1 - smoothstep(halfW * 0.65, halfW + 4.2, distStream);
      h -= cut * 1.15;
    }
    return h;
  }

  /**
   * Exact heightfield including flattened building pads and bridge deck elevation.
   */
  public getHeight(x: number, z: number, includeBridges = true): number {
    let h = this.getRawHeight(x, z);

    // Smoothly blend building & barn pads
    for (let i = 0; i < this.pads.length; i++) {
      const pad = this.pads[i];
      const dx = x - pad.x;
      const dz = z - pad.z;
      const dSq = dx * dx + dz * dz;
      const outer = pad.radius + pad.blend;
      if (dSq < outer * outer && pad.targetHeight !== undefined) {
        const d = Math.sqrt(dSq);
        const w = 1 - smoothstep(pad.radius, outer, d);
        h = h * (1 - w) + pad.targetHeight * w;
      }
    }

    // Check bridges so duck and hunters walk seamlessly across wooden decks
    if (includeBridges) {
      const bridgeY = this.getBridgeDeckHeight(x, z);
      if (bridgeY !== null && bridgeY > h) {
        return bridgeY;
      }
    }

    return h;
  }

  public getBridgeDeckHeight(x: number, z: number): number | null {
    for (const b of this.bridges) {
      const dx = x - b.x;
      const dz = z - b.z;
      const cos = Math.cos(b.rotationY);
      const sin = Math.sin(b.rotationY);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const halfW = b.width * 0.5;
      const halfL = b.length * 0.5;
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL) {
        // Gentle arched wooden footbridge camber
        const arch = Math.cos((lz / halfL) * Math.PI * 0.5) * 0.38;
        return b.deckY + arch;
      }
    }
    return null;
  }

  public getNormal(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.6;
    const hL = this.getHeight(x - eps, z, false);
    const hR = this.getHeight(x + eps, z, false);
    const hD = this.getHeight(x, z - eps, false);
    const hU = this.getHeight(x, z + eps, false);
    return target.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public getRoadFactor(x: number, z: number): { dirt: number; cobble: number } {
    let dirt = 0;
    let cobble = 0;

    // Village square cobblestone plaza
    const sqDist = Math.hypot(x - VILLAGE_SQUARE.x, z - VILLAGE_SQUARE.z);
    if (sqDist < VILLAGE_SQUARE.radius + 3) {
      cobble = Math.max(cobble, 1 - smoothstep(VILLAGE_SQUARE.radius - 1.2, VILLAGE_SQUARE.radius + 2.6, sqDist));
    }

    for (const road of ROAD_NETWORK) {
      const halfW = road.width * 0.5;
      for (let i = 0; i < road.points.length - 1; i++) {
        const [ax, az] = road.points[i];
        const [bx, bz] = road.points[i + 1];
        const d = distToSegment2D(x, z, ax, az, bx, bz);
        if (d < halfW + 1.8) {
          const w = 1 - smoothstep(halfW - 0.55, halfW + 1.45, d);
          if (road.surface === 'cobble') {
            cobble = Math.max(cobble, w);
          } else {
            dirt = Math.max(dirt, w);
          }
        }
      }
    }

    return { dirt, cobble };
  }

  public getSurfaceType(x: number, z: number): SurfaceType {
    if (this.getBridgeDeckHeight(x, z) !== null) return 'wood_bridge';
    if (this.isInsideStream(x, z)) return 'stream';
    const road = this.getRoadFactor(x, z);
    if (road.cobble > 0.45) return 'cobble';
    if (road.dirt > 0.45) return 'dirt';
    const n = this.getNormal(x, z);
    if (n.y < 0.86 || z < -118) return 'rock';
    return 'grass';
  }

  /**
   * Builds the high-resolution 340x340m playable valley mesh with seamless 4-texture PBR splatting.
   */
  public buildPlayableTerrainMesh(textures: TerrainTextures): THREE.Mesh {
    const size = 340;
    const segments = 190;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const splatWeights = new Float32Array(pos.count * 4); // r=grass, g=dirt, b=cobble, a=rock
    const colors = new Float32Array(pos.count * 3); // subtle meadow color & AO tinting

    const normalTmp = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getHeight(x, z, false);
      pos.setY(i, y);

      const road = this.getRoadFactor(x, z);
      const streamDist = Math.abs(z - this.getStreamCenterZ(x));
      const streamHalf = this.getStreamHalfWidth(x);
      const streamBed = 1 - smoothstep(streamHalf - 0.6, streamHalf + 2.2, streamDist);

      this.getNormal(x, z, normalTmp);
      const slopeRock = smoothstep(0.90, 0.76, normalTmp.y);
      const northRock = smoothstep(-105, -144, z) * fbm2D(x * 0.05, z * 0.05, 2, 701) * 0.45;

      let wCobble = road.cobble;
      let wDirt = Math.max(road.dirt, streamBed * 0.82) * (1 - wCobble);
      let wRock = clamp(slopeRock + northRock + streamBed * 0.32, 0, 1) * (1 - wCobble) * (1 - wDirt * 0.7);
      let wGrass = Math.max(0, 1 - wCobble - wDirt - wRock);

      const sum = wGrass + wDirt + wCobble + wRock || 1;
      splatWeights[i * 4 + 0] = wGrass / sum;
      splatWeights[i * 4 + 1] = wDirt / sum;
      splatWeights[i * 4 + 2] = wCobble / sum;
      splatWeights[i * 4 + 3] = wRock / sum;

      // Subtle natural Alpine turf tone variation (lush meadows south/west, deeper moss in east forest)
      const meadowPatch = fbm2D(x * 0.035 + 4, z * 0.035 - 2, 3, 811);
      const forestShade = smoothstep(42, 95, x) * (1 - smoothstep(65, 100, z)) * 0.16;
      const rTint = (0.86 + meadowPatch * 0.22 - forestShade * 0.8) * (1 - streamBed * 0.15);
      const gTint = (0.94 + meadowPatch * 0.16 - forestShade * 0.4) * (1 - streamBed * 0.12);
      const bTint = (0.80 + meadowPatch * 0.14 - forestShade * 0.6) * (1 - streamBed * 0.08);
      colors[i * 3 + 0] = clamp(rTint, 0.55, 1.08);
      colors[i * 3 + 1] = clamp(gTint, 0.62, 1.10);
      colors[i * 3 + 2] = clamp(bTint, 0.52, 1.02);
    }

    geo.setAttribute('aSplat', new THREE.BufferAttribute(splatWeights, 4));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // Configure tiling PBR textures
    const setupRepeat = (tex: THREE.Texture) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
    };
    setupRepeat(textures.grassDiff);
    setupRepeat(textures.grassNor);
    setupRepeat(textures.dirtDiff);
    setupRepeat(textures.cobbleDiff);
    setupRepeat(textures.rockDiff);

    const mat = new THREE.MeshStandardMaterial({
      map: textures.grassDiff,
      normalMap: textures.grassNor,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.92,
      metalness: 0.0,
      vertexColors: true,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uDirtMap = { value: textures.dirtDiff };
      shader.uniforms.uCobbleMap = { value: textures.cobbleDiff };
      shader.uniforms.uRockMap = { value: textures.rockDiff };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 aSplat;
          varying vec4 vSplat;
          varying vec3 vWorldPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vSplat = aSplat;
          vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uDirtMap;
          uniform sampler2D uCobbleMap;
          uniform sampler2D uRockMap;
          varying vec4 vSplat;
          varying vec3 vWorldPos;`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 uvGrass = vWorldPos.xz * 0.14;
            vec2 uvGrassFar = vWorldPos.xz * 0.032;
            vec2 uvDirt = vWorldPos.xz * 0.16;
            vec2 uvCobble = vWorldPos.xz * 0.24;
            vec2 uvRock = vWorldPos.xz * 0.09;

            vec3 cGrassNear = texture2D(map, uvGrass).rgb;
            vec3 cGrassMacro = texture2D(map, uvGrassFar).rgb;
            vec3 cGrass = mix(cGrassNear, cGrassMacro, 0.35) * vec3(0.74, 1.12, 0.56);
            vec3 cDirt = texture2D(uDirtMap, uvDirt).rgb * vec3(1.06, 0.98, 0.88);
            vec3 cCobble = texture2D(uCobbleMap, uvCobble).rgb * vec3(1.02, 1.0, 0.96);
            vec3 cRock = texture2D(uRockMap, uvRock).rgb * vec3(0.95, 0.96, 0.98);

            vec3 blended = cGrass * vSplat.r + cDirt * vSplat.g + cCobble * vSplat.b + cRock * vSplat.a;
            diffuseColor *= vec4(blended, 1.0);
          #endif`,
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'PlayableAlpineTerrain';
    mesh.receiveShadow = true;
    this.terrainMesh = mesh;
    return mesh;
  }

  /**
   * Builds a sweeping 360-degree multi-layered Bernese Alps mountain ring (150m to 1450m radius)
   * with green foothills, dark pine slopes, jagged granite peaks, and bright glacier snowcaps!
   */
  public buildAlpineMountainPanorama(rockDetailTex?: THREE.Texture): THREE.Mesh {
    const radialSegs = 82;
    const angularSegs = 180;
    const innerR = 148;
    const outerR = 1450;

    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const colorMeadow = new THREE.Color(0x4f7f38);
    const colorPine = new THREE.Color(0x2a4927);
    const colorGranite = new THREE.Color(0x7c828a);
    const colorDarkCliff = new THREE.Color(0x4c535d);
    const colorSnow = new THREE.Color(0xf6f9fd);
    const tmpColor = new THREE.Color();

    // Sample mountain elevation continuously across 360 degrees
    const sampleMountainH = (x: number, z: number, rNorm: number, angle: number): number => {
      // Dramatic high Bernese Alps massif to the North/NE/NW, scenic alpine ridges to East/West/South
      const northDrama = 0.50 + 0.50 * Math.max(0, -Math.sin(angle)); // -Z is North
      const peakAmp = (150 + northDrama * 265) * Math.pow(Math.max(0, rNorm), 1.48);

      const ridge1 = ridgedNoise2D(x * 0.0024 + 3.1, z * 0.0024 - 1.7, 5, 907);
      const ridge2 = ridgedNoise2D(x * 0.0062 - 2.4, z * 0.0062 + 4.3, 4, 919);
      const foothills = fbm2D(x * 0.0045, z * 0.0045, 3, 941) * 48 * smoothstep(0.0, 0.36, rNorm);

      // Blend seamlessly from exact playable edge elevation at innerR
      const edgeX = clamp(x, -162, 162);
      const edgeZ = clamp(z, -162, 162);
      const edgeH = this.getHeight(edgeX, edgeZ, false);
      const seamBlend = smoothstep(0.0, 0.14, rNorm);

      // Iconic towering spire silhouettes (Eiger / Mönch / Jungfrau inspired!)
      const peakA = Math.exp(-(((angle + Math.PI * 0.5) ** 2) / 0.14)) * 145 * Math.pow(Math.max(0, rNorm), 1.46);
      const peakB = Math.exp(-(((angle + Math.PI * 0.32) ** 2) / 0.10)) * 115 * Math.pow(Math.max(0, rNorm), 1.42);
      const peakC = Math.exp(-(((angle + Math.PI * 0.72) ** 2) / 0.12)) * 125 * Math.pow(Math.max(0, rNorm), 1.44);

      const rawMountain = edgeH - 0.8 + foothills + peakAmp * (0.4 + ridge1 * 0.8 + ridge2 * 0.32) + peakA + peakB + peakC;
      return edgeH - 0.5 + (rawMountain - (edgeH - 0.5)) * seamBlend;
    };

    const cols = angularSegs + 1;
    for (let ir = 0; ir <= radialSegs; ir++) {
      // Nonlinear radial distribution: gentler foothills near village, towering Alpine peaks in distance
      const t = ir / radialSegs;
      const r = innerR + (outerR - innerR) * Math.pow(t, 1.72);

      for (let ia = 0; ia <= angularSegs; ia++) {
        const a = (ia / angularSegs) * Math.PI * 2 - Math.PI;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const sqScale = 1 / Math.max(Math.abs(cosA), Math.abs(sinA));
        const squareR = 156 * sqScale;
        const roundness = smoothstep(0.0, 0.24, t);
        const effectiveR = squareR * (1 - roundness) + Math.max(r, squareR) * roundness;

        const x = cosA * effectiveR;
        const z = sinA * effectiveR;
        const y = sampleMountainH(x, z, t, a);

        positions.push(x, y, z);
        uvs.push(a * 14.0, (effectiveR + y * 0.9) * 0.014);

        // Estimate local slope via nearby sample
        const yDx = sampleMountainH(x + 8, z, t, a);
        const yDz = sampleMountainH(x, z + 8, t, a);
        const slope = Math.hypot(yDx - y, yDz - y) / 8;
        const detailNoise = fbm2D(x * 0.018, z * 0.018, 3, 977);

        // Natural Swiss Alps elevation zones:
        // Low foothills -> lush meadow; Mid elevation -> deep conifer belt; High -> striated granite & glacier snow!
        const pineBand = smoothstep(12, 38, y) * (1 - smoothstep(88, 130, y));
        const rockBand = smoothstep(62, 114, y) + smoothstep(0.36, 0.72, slope) * 0.92;
        const snowThreshold = 132 + detailNoise * 36 + slope * 48;
        const snowBand = smoothstep(snowThreshold - 16, snowThreshold + 22, y) * (1 - smoothstep(0.88, 1.38, slope));

        tmpColor.copy(colorMeadow);
        tmpColor.lerp(colorPine, clamp(pineBand + detailNoise * 0.28, 0, 1));
        tmpColor.lerp(colorGranite, clamp(rockBand, 0, 1));
        if (slope > 0.55) {
          tmpColor.lerp(colorDarkCliff, smoothstep(0.55, 1.1, slope) * 0.48);
        }
        tmpColor.lerp(colorSnow, clamp(snowBand, 0, 1));

        // Brighten slightly when modulated by rock detail texture so snow stays luminous crisp white!
        const texBoost = rockDetailTex ? 1.24 : 1.0;
        colors.push(
          Math.min(1.45, tmpColor.r * texBoost),
          Math.min(1.45, tmpColor.g * texBoost),
          Math.min(1.45, tmpColor.b * texBoost),
        );
      }
    }

    // Proper counter-clockwise front-face winding when viewed from +Y sky above!
    for (let ir = 0; ir < radialSegs; ir++) {
      for (let ia = 0; ia < angularSegs; ia++) {
        const a = ir * cols + ia;
        const b = a + 1;
        const c = (ir + 1) * cols + ia;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    let detailMap: THREE.Texture | undefined;
    if (rockDetailTex) {
      detailMap = rockDetailTex.clone();
      detailMap.wrapS = THREE.RepeatWrapping;
      detailMap.wrapT = THREE.RepeatWrapping;
      detailMap.needsUpdate = true;
    }

    const mat = new THREE.MeshStandardMaterial({
      map: detailMap,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'BerneseAlpsPanorama';
    mesh.receiveShadow = false;
    this.mountainMesh = mesh;
    return mesh;
  }
}
