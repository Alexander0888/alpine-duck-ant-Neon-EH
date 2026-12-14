import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAME_CONFIG, GRAPHICS_PRESETS, type GraphicsQuality } from '../config/gameConfig';
import { type LoadedAssets } from '../core/AssetManager';
import { CollisionWorld } from '../physics/CollisionWorld';
import { CHURCH_POS, TerrainSystem, VILLAGE_SQUARE } from '../terrain/TerrainSystem';
import { CHALET_PLACEMENTS, OUTBUILDING_PLACEMENTS } from './VillageBuilder';
import { createSeededRng } from '../utils/math';

export class VegetationSystem {
  public readonly group = new THREE.Group();
  private grassMesh: THREE.InstancedMesh | null = null;
  private flowerMesh: THREE.InstancedMesh | null = null;
  private grassUniforms = { uTime: { value: 0 } };
  private assetsRef: LoadedAssets | null = null;
  private terrainRef: TerrainSystem | null = null;

  constructor() {
    this.group.name = 'AlpineVegetationAndProps';
  }

  private isClearForProp(x: number, z: number, terrain: TerrainSystem, minRoadClear = 3.2, barnClear = 9.0): boolean {
    if (Math.abs(x) > 148 || Math.abs(z) > 148) return false;
    // Keep player start clearing open
    if (Math.hypot(x - GAME_CONFIG.map.playerStart.x, z - GAME_CONFIG.map.playerStart.z) < 8.5) return false;
    // Keep village square & church open
    if (Math.hypot(x - VILLAGE_SQUARE.x, z - VILLAGE_SQUARE.z) < VILLAGE_SQUARE.radius + 2.5) return false;
    if (Math.hypot(x - CHURCH_POS.x, z - CHURCH_POS.z) < 11.5) return false;
    // Keep roads & stream channel clear
    const road = terrain.getRoadFactor(x, z);
    if (road.dirt > 0.12 || road.cobble > 0.12) return false;
    if (Math.abs(z - terrain.getStreamCenterZ(x)) < terrain.getStreamHalfWidth(x) + minRoadClear * 0.5) return false;
    // Keep chalets & outbuildings clear
    for (const c of CHALET_PLACEMENTS) {
      if (Math.hypot(x - c.x, z - c.z) < Math.max(c.w, c.d) * 0.65 + 2.5) return false;
    }
    for (const o of OUTBUILDING_PLACEMENTS) {
      if (Math.hypot(x - o.x, z - o.z) < 6.2) return false;
    }
    // Keep all 8 barn locations clear!
    for (const spot of GAME_CONFIG.barn.spots) {
      if (Math.hypot(x - spot.x, z - spot.z) < barnClear) return false;
    }
    return true;
  }

  /** Builds realistic multi-tier Alpine Norway Spruce frond geometry (NO primitive cones!) */
  private createSpruceGeometries(): { trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry } {
    const trunk = new THREE.CylinderGeometry(0.08, 0.34, 8.8, 8, 2);
    trunk.translate(0, 4.3, 0);

    const cards: THREE.BufferGeometry[] = [];
    // 6 organic whorls of radiating pine frond boughs from bottom to crown
    const tiers = [
      { y: 2.1, count: 6, w: 3.1, h: 2.8, tilt: 1.08, rOut: 1.05 },
      { y: 3.4, count: 6, w: 2.7, h: 2.6, tilt: 1.02, rOut: 0.90 },
      { y: 4.7, count: 5, w: 2.25, h: 2.4, tilt: 0.96, rOut: 0.72 },
      { y: 6.0, count: 5, w: 1.8, h: 2.1, tilt: 0.88, rOut: 0.55 },
      { y: 7.2, count: 4, w: 1.35, h: 1.8, tilt: 0.75, rOut: 0.36 },
      { y: 8.3, count: 3, w: 0.95, h: 1.5, tilt: 0.45, rOut: 0.14 },
    ];

    for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
      const tier = tiers[tIdx];
      const angleOffset = tIdx * 0.62;
      for (let i = 0; i < tier.count; i++) {
        const ang = angleOffset + (i / tier.count) * Math.PI * 2;
        const plane = new THREE.PlaneGeometry(tier.w, tier.h, 2, 2);
        // Gentle natural downward bough droop curve (clamped >= 0 to avoid Math.pow(-eps, 1.5) NaN!)
        const pos = plane.attributes.position;
        for (let k = 0; k < pos.count; k++) {
          const py = pos.getY(k);
          const px = pos.getX(k);
          const hNorm = Math.max(0, (py + tier.h * 0.5) / tier.h);
          const droop = -Math.pow(hNorm, 1.5) * 0.25 - Math.abs(px) * 0.12;
          pos.setZ(k, droop);
        }
        plane.computeVertexNormals();
        plane.rotateX(tier.tilt);
        plane.rotateY(ang);
        plane.translate(Math.sin(ang) * tier.rOut, tier.y, Math.cos(ang) * tier.rOut);
        cards.push(plane);
      }
    }

    const foliage = mergeGeometries(cards, false);
    for (const c of cards) c.dispose();
    return { trunk, foliage };
  }

  /** Builds realistic branching Alpine deciduous tree (beech / orchard apple tree) */
  private createDeciduousGeometries(): { trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry } {
    const parts: THREE.BufferGeometry[] = [];
    const main = new THREE.CylinderGeometry(0.14, 0.28, 3.6, 8);
    main.translate(0, 1.75, 0);
    parts.push(main);

    const branchAngles = [0.2, 2.2, 4.3];
    for (const a of branchAngles) {
      const b = new THREE.CylinderGeometry(0.06, 0.12, 2.2, 6);
      b.translate(0, 1.0, 0);
      b.rotateZ(0.52);
      b.rotateY(a);
      b.translate(0, 2.6, 0);
      parts.push(b);
    }
    const trunk = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();

    const cards: THREE.BufferGeometry[] = [];
    const clusterOffsets: Array<[number, number, number, number]> = [
      [0, 5.2, 0, 2.9],
      [-1.3, 4.4, 0.8, 2.4],
      [1.3, 4.5, 0.6, 2.4],
      [0.2, 4.4, -1.3, 2.5],
      [-0.8, 5.6, -0.6, 2.1],
      [0.9, 5.5, 0.5, 2.1],
      [0, 3.9, 1.2, 2.0],
    ];
    for (let i = 0; i < clusterOffsets.length; i++) {
      const [ox, oy, oz, sz] = clusterOffsets[i];
      for (const rot of [0, Math.PI * 0.52]) {
        const p = new THREE.PlaneGeometry(sz, sz);
        p.rotateY(rot + i * 0.48);
        p.rotateX((i % 2 === 0 ? 1 : -1) * 0.26);
        p.translate(ox, oy, oz);
        cards.push(p);
      }
    }
    const foliage = mergeGeometries(cards, false);
    for (const c of cards) c.dispose();
    return { trunk, foliage };
  }

  public buildWorldNature(
    assets: LoadedAssets,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    quality: GraphicsQuality,
  ): void {
    this.assetsRef = assets;
    this.terrainRef = terrain;

    const rng = createSeededRng(202604);

    // 1. Place ~260 Alpine Spruce/Pine trees & ~45 Deciduous Beech/Orchard trees!
    this.buildTrees(assets, terrain, collision, rng);

    // 2. Place 30 Haystacks & Round Hay Bales (hard stealth & cork cover!)
    this.buildHayProps(assets, terrain, collision, rng);

    // 3. Place 40 Granite Alpine Boulders (hard cover & rocky foothills!)
    this.buildRockBoulders(assets, terrain, collision, rng);

    // 4. Place 52 Dense Bushes, Tall Grass Patches (soft cover!), Ferns & Fallen Logs
    this.buildBushesFernsAndLogs(assets, terrain, collision, rng);

    // 5. Wind-animated Alpine meadow grass & wildflowers (adapts dynamically to Low/Med/High preset!)
    this.rebuildGrassAndFlowers(quality);
  }

  private buildTrees(
    assets: LoadedAssets,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    rng: () => number,
  ): void {
    const spruceSpecs: Array<{ x: number; z: number; scale: number; rotY: number; tint: number }> = [];
    const decidSpecs: Array<{ x: number; z: number; scale: number; rotY: number; tint: number }> = [];

    const canPlaceTree = (x: number, z: number, minDist = 4.2, barnClear = 9.0): boolean => {
      if (!this.isClearForProp(x, z, terrain, 2.4, barnClear)) return false;
      for (const s of spruceSpecs) {
        if (Math.hypot(x - s.x, z - s.z) < minDist) return false;
      }
      for (const d of decidSpecs) {
        if (Math.hypot(x - d.x, z - d.z) < minDist) return false;
      }
      return true;
    };

    // A) Dense Eastern Alpine Spruce Forest (x: 52..144, z: -92..78)
    for (let attempt = 0; attempt < 650 && spruceSpecs.length < 135; attempt++) {
      const x = 50 + rng() * 94;
      const z = -98 + rng() * 178;
      if (canPlaceTree(x, z, 4.6, 9.2)) {
        spruceSpecs.push({ x, z, scale: 0.85 + rng() * 0.72, rotY: rng() * Math.PI * 2, tint: 0.82 + rng() * 0.34 });
      }
    }

    // B) Northern Foothills & Scattered Mountain Conifers (z: -144..-58)
    for (let attempt = 0; attempt < 360 && spruceSpecs.length < 195; attempt++) {
      const x = -138 + rng() * 276;
      const z = -144 + rng() * 88;
      if (canPlaceTree(x, z, 5.2, 9.2)) {
        spruceSpecs.push({ x, z, scale: 0.78 + rng() * 0.68, rotY: rng() * Math.PI * 2, tint: 0.8 + rng() * 0.3 });
      }
    }

    // C) Natural Forest Wall Perimeter Framing (so player never sees map edges!)
    for (let i = 0; i < 110; i++) {
      const side = i % 4;
      let x = 0;
      let z = 0;
      const u = -146 + rng() * 292;
      if (side === 0) {
        x = -145 - rng() * 7;
        z = u;
      } else if (side === 1) {
        x = 145 + rng() * 7;
        z = u;
      } else if (side === 2) {
        x = u;
        z = -145 - rng() * 7;
      } else {
        x = u;
        z = 145 + rng() * 7;
      }
      if (Math.abs(z - terrain.getStreamCenterZ(x)) < 6) continue;
      spruceSpecs.push({ x, z, scale: 1.05 + rng() * 0.75, rotY: rng() * Math.PI * 2, tint: 0.76 + rng() * 0.3 });
    }

    // D) Curated spruce screen near Spot #2 (east_spruce_edge) so the barn hides naturally behind spruces!
    const spot2Screen: Array<[number, number]> = [
      [105, 31],
      [106, 42],
      [124, 28],
      [125, 44],
    ];
    for (const [tx, tz] of spot2Screen) {
      spruceSpecs.push({ x: tx, z: tz, scale: 1.15, rotY: rng() * Math.PI * 2, tint: 0.9 });
    }

    // E) Western Orchard Apple Trees (near Spot #1 west_orchard!) + Village & Meadow Deciduous Trees
    const orchardCoords: Array<[number, number]> = [
      [-104, 34],
      [-104, 44],
      [-95, 36],
      [-95, 46],
      [-86, 42],
      [-106, 54],
      [-94, 56],
    ];
    for (const [ox, oz] of orchardCoords) {
      if (Math.hypot(ox - -116, oz - 42) >= 8.2) {
        decidSpecs.push({ x: ox, z: oz, scale: 0.85 + rng() * 0.28, rotY: rng() * Math.PI * 2, tint: 0.94 + rng() * 0.16 });
      }
    }
    // Scattered deciduous trees across village gardens, pastures, southern meadow & east forest edges
    for (let attempt = 0; attempt < 260 && decidSpecs.length < 52; attempt++) {
      const x = -132 + rng() * 264;
      const z = -90 + rng() * 226;
      if (canPlaceTree(x, z, 8.5, 9.5)) {
        decidSpecs.push({ x, z, scale: 0.82 + rng() * 0.45, rotY: rng() * Math.PI * 2, tint: 0.86 + rng() * 0.28 });
      }
    }

    // Build InstancedMesh batches for Spruces (2 draw calls total for ~300 trees!)
    const barkMat = new THREE.MeshStandardMaterial({
      map: assets.textures.pineBarkDiff,
      normalMap: assets.textures.pineBarkNor,
      roughness: 0.94,
    });
    const pineLeafMat = new THREE.MeshStandardMaterial({
      map: assets.textures.pineFrond,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
    });
    const decidLeafMat = new THREE.MeshStandardMaterial({
      map: assets.textures.leafCluster,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.0,
    });

    const spruceGeo = this.createSpruceGeometries();
    const spruceTrunks = new THREE.InstancedMesh(spruceGeo.trunk, barkMat, spruceSpecs.length);
    const spruceLeaves = new THREE.InstancedMesh(spruceGeo.foliage, pineLeafMat, spruceSpecs.length);
    spruceTrunks.castShadow = true;
    spruceTrunks.receiveShadow = true;
    spruceLeaves.castShadow = true;
    spruceLeaves.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    spruceSpecs.forEach((s, i) => {
      const y = terrain.getHeight(s.x, s.z, false) - 0.18;
      dummy.position.set(s.x, y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(s.scale, s.scale * (0.95 + (i % 5) * 0.04), s.scale);
      dummy.updateMatrix();
      spruceTrunks.setMatrixAt(i, dummy.matrix);
      spruceLeaves.setMatrixAt(i, dummy.matrix);
      col.setRGB(s.tint * 0.96, s.tint * 1.02, s.tint * 0.94);
      spruceLeaves.setColorAt(i, col);

      // Register solid trunk collider (blocks duck, hunters, corks, thick trees also block vision!)
      if (Math.abs(s.x) < 146 && Math.abs(s.z) < 146) {
        collision.addCylinder({
          cx: s.x,
          cz: s.z,
          radius: 0.38 * s.scale,
          minY: y,
          maxY: y + 7.5 * s.scale,
          category: 'tree_trunk',
          blocksVision: s.scale > 0.95,
          blocksCamera: false,
        });
      }
    });
    spruceTrunks.instanceMatrix.needsUpdate = true;
    spruceLeaves.instanceMatrix.needsUpdate = true;
    if (spruceLeaves.instanceColor) spruceLeaves.instanceColor.needsUpdate = true;
    this.group.add(spruceTrunks, spruceLeaves);

    // Build InstancedMesh batches for Deciduous trees
    const decidGeo = this.createDeciduousGeometries();
    const decidTrunks = new THREE.InstancedMesh(decidGeo.trunk, barkMat, decidSpecs.length);
    const decidLeaves = new THREE.InstancedMesh(decidGeo.foliage, decidLeafMat, decidSpecs.length);
    decidTrunks.castShadow = true;
    decidLeaves.castShadow = true;
    decidLeaves.receiveShadow = true;

    decidSpecs.forEach((d, i) => {
      const y = terrain.getHeight(d.x, d.z, false) - 0.15;
      dummy.position.set(d.x, y, d.z);
      dummy.rotation.set(0, d.rotY, 0);
      dummy.scale.setScalar(d.scale);
      dummy.updateMatrix();
      decidTrunks.setMatrixAt(i, dummy.matrix);
      decidLeaves.setMatrixAt(i, dummy.matrix);
      col.setRGB(d.tint * 1.02, d.tint * 1.04, d.tint * 0.92);
      decidLeaves.setColorAt(i, col);

      collision.addCylinder({
        cx: d.x,
        cz: d.z,
        radius: 0.34 * d.scale,
        minY: y,
        maxY: y + 5.2 * d.scale,
        category: 'tree_trunk',
        blocksVision: true,
        blocksCamera: false,
      });
    });
    decidTrunks.instanceMatrix.needsUpdate = true;
    decidLeaves.instanceMatrix.needsUpdate = true;
    if (decidLeaves.instanceColor) decidLeaves.instanceColor.needsUpdate = true;
    this.group.add(decidTrunks, decidLeaves);
  }

  private buildHayProps(
    assets: LoadedAssets,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    rng: () => number,
  ): void {
    const hayMat = new THREE.MeshStandardMaterial({
      map: assets.textures.hayDiff,
      normalMap: assets.textures.hayNor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.94,
    });

    const applyHayMaterial = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          if ((m.material as THREE.MeshStandardMaterial)?.name === 'HayMat') {
            m.material = hayMat;
          }
        }
      });
    };

    // Curated tactical roadside & pasture haystacks/bales so player can break hunter LOS & dodge corks!
    const hayStackSpots: Array<[number, number]> = [
      [-10, 62],
      [14, 58],
      [-34, 44],
      [-58, 34],
      [-76, 2],
      [-94, -12],
      [-104, -36],
      [-62, -26],
      [-44, -54],
      [-72, -88],
      [-12, -58],
      [18, -54],
      [42, -32],
      [46, 36],
    ];

    for (const [hx, hz] of hayStackSpots) {
      if (!this.isClearForProp(hx, hz, terrain, 1.5, 8.2)) continue;
      const y = terrain.getHeight(hx, hz, false);
      const stack = assets.models.hayStack.scene.clone(true);
      applyHayMaterial(stack);
      const scale = 0.88 + rng() * 0.28;
      stack.position.set(hx, y - 0.08, hz);
      stack.rotation.y = rng() * Math.PI * 2;
      stack.scale.setScalar(scale);
      this.group.add(stack);

      // Solid cover! Blocks hunter vision AND champagne corks!
      collision.addCylinder({
        cx: hx,
        cz: hz,
        radius: 1.52 * scale,
        minY: y - 0.2,
        maxY: y + 2.4 * scale,
        category: 'solid',
      });
    }

    const hayBaleSpots: Array<[number, number]> = [
      [-18, 76],
      [22, 74],
      [-54, 72],
      [-86, 62],
      [-90, 26],
      [-70, 12],
      [-60, -8],
      [-80, -34],
      [-52, -74],
      [-26, -86],
      [10, -86],
      [34, -74],
      [54, -44],
      [34, 46],
      [-24, 102],
      [30, 102],
    ];

    for (const [bx, bz] of hayBaleSpots) {
      if (!this.isClearForProp(bx, bz, terrain, 1.4, 8.2)) continue;
      const y = terrain.getHeight(bx, bz, false);
      const bale = assets.models.hayBale.scene.clone(true);
      applyHayMaterial(bale);
      const rot = rng() * Math.PI * 2;
      bale.position.set(bx, y - 0.04, bz);
      bale.rotation.y = rot;
      this.group.add(bale);

      // Solid cover stopping corks & blocking hunter sight of grounded duck!
      collision.addObb({
        cx: bx,
        cz: bz,
        hx: 0.72,
        hz: 0.78,
        minY: y - 0.2,
        maxY: y + 1.48,
        rotationY: rot,
        category: 'solid',
        blocksCamera: false,
      });
    }
  }

  private buildRockBoulders(
    assets: LoadedAssets,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    rng: () => number,
  ): void {
    const rockMat = new THREE.MeshStandardMaterial({
      map: assets.textures.rockDiff,
      normalMap: assets.textures.rockNor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
    });

    // Curated boulders in foothills, east forest, stream banks, and near Spot #8 (ne_forest_crag!)
    const rockCoords: Array<[number, number, number]> = [
      [122, -68, 2.8],
      [118, -86, 2.4],
      [98, -82, 2.1],
      [62, -104, 2.3],
      [18, -112, 2.2],
      [-48, -116, 2.5],
      [-94, -104, 2.4],
      [82, -26, 1.9],
      [92, 6, 1.8],
      [78, 48, 1.7],
      [-34, 86, 1.5],
      [34, 92, 1.6],
      [-86, 94, 1.7],
      [88, 86, 1.9],
      [-114, 72, 1.8],
      [16, -42, 1.6],
      [-44, -22, 1.5],
    ];

    for (let i = 0; i < 24; i++) {
      const rx = -136 + rng() * 272;
      const rz = -138 + rng() * 260;
      if (this.isClearForProp(rx, rz, terrain, 2.6, 9.0)) {
        rockCoords.push([rx, rz, 1.1 + rng() * 1.4]);
      }
    }

    for (const [rx, rz, scale] of rockCoords) {
      if (GAME_CONFIG.barn.spots.some((s) => Math.hypot(rx - s.x, rz - s.z) < 7.6)) continue;
      const y = terrain.getHeight(rx, rz, false);
      const rock = assets.models.rockBoulder.scene.clone(true);
      rock.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          m.material = rockMat;
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      rock.position.set(rx, y - 0.16 * scale, rz);
      rock.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
      rock.scale.set(scale, scale * (0.78 + rng() * 0.35), scale * (0.85 + rng() * 0.3));
      this.group.add(rock);

      collision.addCylinder({
        cx: rx,
        cz: rz,
        radius: 0.96 * scale,
        minY: y - 0.5,
        maxY: y + 1.05 * scale,
        category: scale > 1.3 ? 'solid' : 'low_obstacle',
        blocksVision: scale > 1.1,
        blocksCorks: true,
        blocksCamera: scale > 1.5,
      });
    }
  }

  private buildBushesFernsAndLogs(
    assets: LoadedAssets,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    rng: () => number,
  ): void {
    // 1. Dense Soft-Cover Alpine Bushes (duck can hide inside them!)
    const bushMat = new THREE.MeshStandardMaterial({
      map: assets.textures.leafCluster,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      color: 0x709958,
      roughness: 0.88,
    });
    const bushCards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      const p = new THREE.PlaneGeometry(2.05, 1.55);
      p.rotateY(a);
      p.rotateX((i % 2 === 0 ? 1 : -1) * 0.2);
      p.translate(0, 0.72, 0);
      bushCards.push(p);
    }
    const bushGeo = mergeGeometries(bushCards, false);
    for (const c of bushCards) c.dispose();

    const bushCoords: Array<[number, number, number]> = [
      // Tactical soft-cover bushes along key village lanes, pastures, and meadows
      [-14, 72, 1.1],
      [14, 68, 1.15],
      [-28, 56, 1.2],
      [26, 52, 1.15],
      [-38, 18, 1.1],
      [36, 22, 1.1],
      [-12, 30, 1.0],
      [12, -10, 1.1],
      [-28, -44, 1.2],
      [24, -44, 1.15],
      [-74, 46, 1.25],
      [-86, -8, 1.2],
      [64, 6, 1.25],
      [78, 34, 1.2],
      [72, -48, 1.25],
      [-6, -72, 1.2],
      [40, -90, 1.15],
      [-60, -92, 1.2],
      [-46, 102, 1.15],
      [44, 104, 1.15],
    ];
    for (let attempt = 0; attempt < 180 && bushCoords.length < 62; attempt++) {
      const bx = -136 + rng() * 272;
      const bz = -132 + rng() * 256;
      if (this.isClearForProp(bx, bz, terrain, 1.6, 8.2)) {
        bushCoords.push([bx, bz, 0.92 + rng() * 0.45]);
      }
    }

    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushCoords.length);
    bushInst.castShadow = true;
    bushInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    bushCoords.forEach(([bx, bz, sc], i) => {
      const y = terrain.getHeight(bx, bz, false);
      dummy.position.set(bx, y - 0.08, bz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * 0.92, sc);
      dummy.updateMatrix();
      bushInst.setMatrixAt(i, dummy.matrix);
      const shade = 0.78 + rng() * 0.32;
      col.setRGB(shade * 0.95, shade * 1.04, shade * 0.88);
      bushInst.setColorAt(i, col);

      // Soft cover: duck walks freely into it and disappears from hunter sight!
      collision.addCylinder({
        cx: bx,
        cz: bz,
        radius: 1.05 * sc,
        minY: y - 0.2,
        maxY: y + 1.35 * sc,
        category: 'soft_cover',
      });
    });
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    this.group.add(bushInst);

    // 2. Alpine Forest Ferns (East forest & moist stream banks)
    const fernMat = new THREE.MeshStandardMaterial({
      map: assets.textures.fernFrond,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.86,
    });
    const fernCards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const p = new THREE.PlaneGeometry(0.85, 1.05);
      p.translate(0, 0.5, 0);
      p.rotateX(0.68);
      p.rotateY(a);
      fernCards.push(p);
    }
    const fernGeo = mergeGeometries(fernCards, false);
    for (const c of fernCards) c.dispose();

    const fernCoords: Array<[number, number, number]> = [];
    for (let attempt = 0; attempt < 240 && fernCoords.length < 90; attempt++) {
      const fx = 42 + rng() * 98;
      const fz = -95 + rng() * 190;
      if (this.isClearForProp(fx, fz, terrain, 1.2, 7.5)) {
        fernCoords.push([fx, fz, 0.7 + rng() * 0.65]);
      }
    }
    const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernCoords.length);
    fernInst.receiveShadow = true;
    fernCoords.forEach(([fx, fz, sc], i) => {
      const y = terrain.getHeight(fx, fz, false);
      dummy.position.set(fx, y - 0.05, fz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      fernInst.setMatrixAt(i, dummy.matrix);
    });
    fernInst.instanceMatrix.needsUpdate = true;
    this.group.add(fernInst);

    // 3. Fallen mossy forest logs (low obstacles duck can gracefully fly over!)
    const logMat = new THREE.MeshStandardMaterial({
      map: assets.textures.pineBarkDiff,
      normalMap: assets.textures.pineBarkNor,
      roughness: 0.94,
    });
    const logSpots: Array<[number, number, number]> = [
      [70, 8, 0.45],
      [88, -14, -0.6],
      [96, 22, 1.1],
      [82, 58, 0.25],
      [104, -42, -0.8],
      [-76, -54, 0.7],
      [26, -68, -0.35],
    ];
    for (const [lx, lz, rot] of logSpots) {
      if (GAME_CONFIG.barn.spots.some((s) => Math.hypot(lx - s.x, lz - s.z) < 8.5)) continue;
      const y = terrain.getHeight(lx, lz, false);
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.4, 9), logMat);
      log.rotation.set(Math.PI * 0.5, 0, rot);
      log.position.set(lx, y + 0.24, lz);
      log.castShadow = true;
      log.receiveShadow = true;
      this.group.add(log);

      collision.addObb({
        cx: lx,
        cz: lz,
        hx: 0.36,
        hz: 2.2,
        minY: y - 0.2,
        maxY: y + 0.65,
        rotationY: -rot,
        category: 'low_obstacle',
      });
    }
  }

  /**
   * Builds or rebuilds wind-swaying instanced Alpine grass blades & colorful wildflowers
   * according to the active Low / Medium / High graphics quality preset.
   */
  public rebuildGrassAndFlowers(quality: GraphicsQuality): void {
    if (!this.terrainRef) return;
    const terrain = this.terrainRef;
    const preset = GRAPHICS_PRESETS[quality];

    if (this.grassMesh) {
      this.group.remove(this.grassMesh);
      this.grassMesh.geometry.dispose();
      (this.grassMesh.material as THREE.Material).dispose();
      this.grassMesh = null;
    }
    if (this.flowerMesh) {
      this.group.remove(this.flowerMesh);
      this.flowerMesh.geometry.dispose();
      (this.flowerMesh.material as THREE.Material).dispose();
      this.flowerMesh = null;
    }

    const rng = createSeededRng(99104);

    // Lush fanned 7-blade Alpine meadow grass clump geometry (soft arching blades, NEVER sparse spikes!)
    const bladeParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.18;
      const g = new THREE.BufferGeometry();
      const ox = Math.cos(a) * (0.04 + (i % 3) * 0.055);
      const oz = Math.sin(a) * (0.04 + (i % 3) * 0.055);
      const leanX = Math.cos(a) * (0.09 + (i % 2) * 0.05);
      const leanZ = Math.sin(a) * (0.09 + (i % 2) * 0.05);
      const w = 0.042;
      const h = 0.24 + (i % 4) * 0.055;
      const px = -Math.sin(a) * w;
      const pz = Math.cos(a) * w;
      const verts = new Float32Array([
        ox - px, 0, oz - pz,
        ox + px, 0, oz + pz,
        ox + leanX * 0.45 - px * 0.65, h * 0.56, oz + leanZ * 0.45 - pz * 0.65,
        ox + leanX * 0.45 + px * 0.65, h * 0.56, oz + leanZ * 0.45 + pz * 0.65,
        ox + leanX, h, oz + leanZ,
      ]);
      const uvs = new Float32Array([0, 0, 1, 0, 0, 0.56, 1, 0.56, 0.5, 1]);
      g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
      g.computeVertexNormals();
      bladeParts.push(g);
    }
    const grassGeo = mergeGeometries(bladeParts, false);
    for (const bp of bladeParts) bp.dispose();

    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          varying float vBladeH;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vBladeH = clamp(position.y * 2.8, 0.0, 1.0);
          vec4 worldInst = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float gust = sin(uTime * 1.9 + worldInst.x * 0.18 + worldInst.z * 0.14) * 0.08
                     + sin(uTime * 3.1 + worldInst.x * 0.45 - worldInst.z * 0.35) * 0.035;
          transformed.x += gust * vBladeH * vBladeH;
          transformed.z += gust * 0.55 * vBladeH * vBladeH;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vBladeH;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb *= mix(vec3(0.46, 0.62, 0.34), vec3(1.06, 1.22, 0.72), vBladeH);`,
        );
    };

    const placements: Array<[number, number, number, number]> = [];
    const targetCount = preset.grassCount;
    for (let attempt = 0; attempt < targetCount * 2.4 && placements.length < targetCount; attempt++) {
      // Concentrate 55% of lush grass clumps around visible village meadows, pastures & start clearing!
      const localBias = attempt % 2 === 0;
      const gx = localBias ? -115 + rng() * 230 : -142 + rng() * 284;
      const gz = localBias ? -85 + rng() * 218 : -134 + rng() * 276;
      const road = terrain.getRoadFactor(gx, gz);
      if (road.cobble > 0.16 || road.dirt > 0.22) continue;
      if (terrain.isInsideStream(gx, gz)) continue;
      if (GAME_CONFIG.barn.spots.some((s) => Math.hypot(gx - s.x, gz - s.z) < 4.5)) continue;
      let insideHouse = false;
      for (const c of CHALET_PLACEMENTS) {
        if (Math.abs(gx - c.x) < c.w * 0.56 && Math.abs(gz - c.z) < c.d * 0.56) {
          insideHouse = true;
          break;
        }
      }
      if (insideHouse) continue;
      const hScale = 0.75 + rng() * 0.85;
      placements.push([gx, gz, hScale, rng() * Math.PI * 2]);
    }

    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, placements.length);
    grassMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (let i = 0; i < placements.length; i++) {
      const [gx, gz, hs, rot] = placements[i];
      const gy = terrain.getHeight(gx, gz, false);
      dummy.position.set(gx, gy - 0.02, gz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(0.95 + rng() * 0.55, hs, 0.95 + rng() * 0.55);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);

      // Rich sunlit summer Bernese Alps meadow green shades
      const warm = rng();
      col.setRGB(0.24 + warm * 0.14, 0.48 + warm * 0.18, 0.13 + warm * 0.07);
      grassMesh.setColorAt(i, col);
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    this.grassMesh = grassMesh;
    this.group.add(grassMesh);

    // Authentic Rooted Alpine Wildflower Clusters (thin green stems + flat 5-petal blossom heads!)
    const flowerParts: THREE.BufferGeometry[] = [];
    for (let b = 0; b < 3; b++) {
      const ox = (b - 1) * 0.08;
      const oz = (b % 2 === 0 ? 1 : -1) * 0.05;
      const fh = 0.18 + (b % 2) * 0.05;
      // 5 delicate petals fanned out at blossom head
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2 + b * 0.4;
        const petal = new THREE.CircleGeometry(0.032, 5);
        petal.rotateX(-Math.PI * 0.46);
        petal.translate(ox + Math.cos(pa) * 0.026, fh, oz + Math.sin(pa) * 0.026);
        flowerParts.push(petal);
      }
    }
    const flowerGeo = mergeGeometries(flowerParts, false);
    for (const fp of flowerParts) fp.dispose();

    const flowerMat = new THREE.MeshStandardMaterial({
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const fPalette = [
      new THREE.Color(0xf6da4c), // Alpine buttercup yellow
      new THREE.Color(0xfbf9f4), // Crisp white daisy
      new THREE.Color(0xe684a8), // Pink alpine clover
      new THREE.Color(0x4b80e6), // Swiss blue gentian
    ];

    const fCount = preset.flowerCount;
    const fPositions: Array<[number, number, number]> = [];
    for (let attempt = 0; attempt < fCount * 3 && fPositions.length < fCount; attempt++) {
      const fx = -126 + rng() * 244;
      const fz = -68 + rng() * 206;
      const road = terrain.getRoadFactor(fx, fz);
      if (road.cobble > 0.1 || road.dirt > 0.16 || terrain.isInsideStream(fx, fz)) continue;
      if (GAME_CONFIG.barn.spots.some((s) => Math.hypot(fx - s.x, fz - s.z) < 5.0)) continue;
      fPositions.push([fx, fz, Math.floor(rng() * fPalette.length)]);
    }

    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, fPositions.length);
    for (let i = 0; i < fPositions.length; i++) {
      const [fx, fz, cIdx] = fPositions[i];
      const fy = terrain.getHeight(fx, fz, false);
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.85 + rng() * 0.55);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);
      flowerInst.setColorAt(i, fPalette[cIdx]);
    }
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    this.flowerMesh = flowerInst;
    this.group.add(flowerInst);

    // Suppress unused reference warning while keeping assets ready for future texture extensions
    void this.assetsRef;
  }

  public update(elapsed: number): void {
    this.grassUniforms.uTime.value = elapsed;
  }
}
