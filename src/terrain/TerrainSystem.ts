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

    // Gentle green alpine valley rim rising smoothly beyond the playable boundary (+/-145m)
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    if (edgeDist > 145) {
      const rim = smoothstep(145, 170, edgeDist);
      h += rim * 4.5;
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
      const slopeRock = smoothstep(0.88, 0.72, normalTmp.y);
      const northRock = smoothstep(-115, -155, z) * fbm2D(x * 0.05, z * 0.05, 2, 701) * 0.28;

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
            vec3 cRock = texture2D(uRockMap, uvRock).rgb * vec3(0.78, 0.80, 0.82);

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
   * Builds a sweeping 360-degree multi-layered Bernese Alps mountain ring (166m to 1480m radius)
   * with green foothills, dark conifer forests, jagged granite ridges, and luminous glacier snowcaps!
   */
  public buildAlpineMountainPanorama(rockDetailTex?: THREE.Texture): THREE.Mesh {
    const radialSegs = 84;
    const angularSegs = 200;
    const outerR = 1480;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const colorMeadow = new THREE.Color(0x56883d);
    const colorPine = new THREE.Color(0x2b4b28);
    const colorGranite = new THREE.Color(0x7a818b);
    const colorDarkCliff = new THREE.Color(0x4b535e);
    const colorSnow = new THREE.Color(0xf6faff);
    const tmpColor = new THREE.Color();

    // Sample mountain elevation continuously across 360 degrees with realistic Alpine proportions
    // so green foothills, forested ridges, granite crags, glacier snowcaps, and blue sky all frame naturally!
    const sampleMountainH = (x: number, z: number, rNorm: number, angle: number): number => {
      // Dramatic high Bernese Alps massif to the North/NE/NW (-Z), picturesque lower Alps all around 360°
      const northDrama = 0.46 + 0.54 * Math.max(0, -Math.sin(angle)); // -Z is North
      const foothillEnv = smoothstep(0.0, 0.34, rNorm);
      const massifEnv = Math.pow(smoothstep(0.14, 1.0, rNorm), 1.45);
      // Taper gently at the outermost skirt only if desired — keep high dramatic skyline silhouette at rNorm ~0.85..1.0
      const crestEnv = massifEnv * (1 - 0.14 * smoothstep(0.92, 1.0, rNorm));

      const foothills = (0.35 + 0.65 * fbm2D(x * 0.0042 + 1.5, z * 0.0042 - 2.1, 3, 941)) * 34 * foothillEnv;
      const ridge1 = ridgedNoise2D(x * 0.0021 + 3.1, z * 0.0021 - 1.7, 5, 907);
      const ridge2 = ridgedNoise2D(x * 0.0054 - 2.4, z * 0.0054 + 4.3, 4, 919);

      const peakAmp = (115 + northDrama * 155) * crestEnv;

      // Iconic Bernese Alps tri-peak skyline to the North (Eiger / Mönch / Jungfrau inspired!)
      const peakCenter = Math.exp(-(((angle + Math.PI * 0.5) ** 2) / 0.065)) * 125 * crestEnv;
      const peakEast = Math.exp(-(((angle + Math.PI * 0.31) ** 2) / 0.055)) * 105 * crestEnv;
      const peakWest = Math.exp(-(((angle + Math.PI * 0.70) ** 2) / 0.06)) * 112 * crestEnv;
      // Secondary distant peaks to East, West & South for a complete 360° Alpine horizon
      const peakSW = Math.exp(-(((angle - Math.PI * 0.74) ** 2) / 0.09)) * 78 * crestEnv;
      const peakSE = Math.exp(-(((angle - Math.PI * 0.28) ** 2) / 0.09)) * 72 * crestEnv;

      // Blend seamlessly from exact playable terrain elevation at inner boundary
      const edgeX = clamp(x, -166, 166);
      const edgeZ = clamp(z, -166, 166);
      const edgeH = this.getHeight(edgeX, edgeZ, false);
      const seamBlend = smoothstep(0.0, 0.18, rNorm);

      const rawMountain =
        edgeH -
        0.4 +
        foothills +
        peakAmp * (0.32 + ridge1 * 0.72 + ridge2 * 0.24) +
        peakCenter +
        peakEast +
        peakWest +
        peakSW +
        peakSE;

      return edgeH - 0.3 + (rawMountain - (edgeH - 0.3)) * seamBlend;
    };

    const cols = angularSegs + 1;
    for (let ir = 0; ir <= radialSegs; ir++) {
      const t = ir / radialSegs;
      const radialFrac = Math.pow(t, 1.38);

      for (let ia = 0; ia <= angularSegs; ia++) {
        const a = (ia / angularSegs) * Math.PI * 2 - Math.PI;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const sqScale = 1 / Math.max(Math.abs(cosA), Math.abs(sinA));
        const squareR = 166 * sqScale;
        // Strictly monotonic radial expansion from playable terrain edge to circular outer rim (no collapsed cliff!)
        const effectiveR = squareR + (outerR - squareR) * radialFrac;

        const x = cosA * effectiveR;
        const z = sinA * effectiveR;
        const y = sampleMountainH(x, z, t, a);

        positions.push(x, y, z);
        uvs.push(x * 0.0085, z * 0.0085);
      }
    }

    // Proper counter-clockwise front-face winding when viewed from +Y sky above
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
    geo.setIndex(indices);
    // Compute true 3D surface normals FIRST so elevation & slope biome shading matches actual mountain facets!
    geo.computeVertexNormals();

    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const colors = new Float32Array(posAttr.count * 3);
    const texBoost = rockDetailTex ? 1.18 : 1.0;

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const ny = clamp(normAttr.getY(i), 0, 1);
      const steepness = 1 - ny; // 0 = flat, 0.35+ = steep alpine granite cliff

      const detailNoise = fbm2D(x * 0.012 + 4.2, z * 0.012 - 3.1, 3, 977);

      // Authentic Bernese Alps vertical zonation:
      // 1) Valley meadow (<35m) -> 2) Dark conifer timberline (22..115m) ->
      // 3) Striated granite rock faces (steep or >105m) -> 4) Luminous glacier snowcaps (>155m)
      const pineBand = smoothstep(18, 42, y) * (1 - smoothstep(95, 138, y)) * (1 - smoothstep(0.22, 0.42, steepness));
      const rockBand = smoothstep(92, 148, y) + smoothstep(0.18, 0.36, steepness) * 0.95;
      const snowLine = 152 + detailNoise * 34 + steepness * 95;
      const snowBand = smoothstep(snowLine - 18, snowLine + 24, y) * (1 - smoothstep(0.32, 0.56, steepness));

      tmpColor.copy(colorMeadow);
      tmpColor.lerp(colorPine, clamp(pineBand * (0.75 + detailNoise * 0.35), 0, 1));
      tmpColor.lerp(colorGranite, clamp(rockBand, 0, 1));
      if (steepness > 0.24) {
        tmpColor.lerp(colorDarkCliff, smoothstep(0.24, 0.52, steepness) * 0.52);
      }
      tmpColor.lerp(colorSnow, clamp(snowBand, 0, 1));

      // Keep snow luminous bright white while subtle rock detail adds realistic alpine strata
      const snowLift = 1 + snowBand * 0.24;
      colors[i * 3 + 0] = Math.min(1.55, tmpColor.r * texBoost * snowLift);
      colors[i * 3 + 1] = Math.min(1.55, tmpColor.g * texBoost * snowLift);
      colors[i * 3 + 2] = Math.min(1.55, tmpColor.b * texBoost * snowLift);
    }

    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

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
      roughness: 0.94,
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
