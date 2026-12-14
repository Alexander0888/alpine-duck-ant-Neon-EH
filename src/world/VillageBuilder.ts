import * as THREE from 'three';
import {
  buildFarmOutbuilding,
  buildStreetLamp,
  buildSwissChalet,
  buildSwissChurch,
  buildVillageFountain,
  buildWoodenBench,
  buildWoodenBridge,
  type ChaletStyleMaterials,
} from '../buildings/SwissArchitecture';
import { GAME_CONFIG } from '../config/gameConfig';
import { CollisionWorld } from '../physics/CollisionWorld';
import { CHURCH_POS, TerrainSystem, VILLAGE_SQUARE } from '../terrain/TerrainSystem';

export interface ChaletPlacement {
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  variant: number;
}

export interface OutbuildingPlacement {
  x: number;
  z: number;
  rotY: number;
  variant: number;
}

export interface FenceSegmentSpec {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  type: 'pasture_rail' | 'stone_wall' | 'high_wood';
}

export const CHALET_PLACEMENTS: ChaletPlacement[] = [
  // Central village surrounding the cobblestone square & lanes (10 chalets)
  { x: -24, z: 24, w: 9.2, d: 11.4, rotY: 0.28, variant: 0 },
  { x: 24, z: 26, w: 8.8, d: 10.8, rotY: -0.35, variant: 1 },
  { x: -26, z: -2, w: 9.6, d: 11.6, rotY: 1.48, variant: 2 },
  { x: 25, z: 0, w: 9.0, d: 10.6, rotY: -1.42, variant: 3 },
  { x: -16, z: 42, w: 8.4, d: 10.2, rotY: 0.15, variant: 1 },
  { x: 18, z: 44, w: 8.8, d: 10.8, rotY: -0.22, variant: 0 },
  { x: 22, z: -24, w: 9.4, d: 11.0, rotY: -2.6, variant: 2 },
  { x: -34, z: -24, w: 8.8, d: 10.4, rotY: 0.55, variant: 3 },
  { x: 42, z: 10, w: 8.4, d: 9.8, rotY: -1.8, variant: 0 },
  { x: -42, z: 32, w: 8.6, d: 10.2, rotY: 0.42, variant: 2 },

  // West farming district chalets (4 farmhouses)
  { x: -64, z: 4, w: 9.8, d: 12.0, rotY: 0.12, variant: 1 },
  { x: -94, z: 16, w: 9.0, d: 11.0, rotY: 0.82, variant: 3 },
  { x: -58, z: -42, w: 9.2, d: 11.2, rotY: -0.45, variant: 0 },
  { x: -84, z: -72, w: 8.6, d: 10.2, rotY: 0.35, variant: 2 },

  // East forest-edge cabins (2 chalets)
  { x: 64, z: 40, w: 8.2, d: 9.6, rotY: -0.95, variant: 3 },
  { x: 66, z: -28, w: 8.4, d: 9.8, rotY: -1.15, variant: 1 },

  // North foothills secluded alpine farmsteads (2 chalets)
  { x: -12, z: -90, w: 9.2, d: 11.0, rotY: 0.18, variant: 0 },
  { x: 26, z: -86, w: 8.6, d: 10.2, rotY: -0.32, variant: 2 },
];

export const OUTBUILDING_PLACEMENTS: OutbuildingPlacement[] = [
  { x: -50, z: -12, rotY: 0.25, variant: 0 },
  { x: -82, z: 38, rotY: 1.1, variant: 1 },
  { x: -46, z: 54, rotY: -0.4, variant: 2 },
  { x: -68, z: -64, rotY: 0.72, variant: 0 },
  { x: 38, z: -14, rotY: -0.8, variant: 1 },
  { x: 48, z: 56, rotY: 0.3, variant: 2 },
  { x: 6, z: -68, rotY: -0.15, variant: 0 },
  { x: -34, z: -76, rotY: 0.5, variant: 1 },
];

export const FENCE_SEGMENTS: FenceSegmentSpec[] = [
  // West cow pasture split-rail fences (duck can fly cleanly over them!)
  { ax: -112, az: -26, bx: -76, bz: -26, type: 'pasture_rail' },
  { ax: -112, az: -26, bx: -114, bz: 12, type: 'pasture_rail' },
  { ax: -114, az: 12, bx: -88, bz: 10, type: 'pasture_rail' },
  { ax: -96, az: 52, bx: -74, bz: 52, type: 'pasture_rail' },
  { ax: -126, az: 52, bx: -104, bz: 52, type: 'pasture_rail' },
  { ax: -126, az: 52, bx: -126, bz: 74, type: 'pasture_rail' },
  { ax: -52, az: 64, bx: -24, bz: 64, type: 'pasture_rail' },
  { ax: 24, az: 64, bx: 50, bz: 64, type: 'pasture_rail' },
  // Orchard & garden high wood fences (hard cover!)
  { ax: -102, az: 48, bx: -102, bz: 30, type: 'high_wood' },
  { ax: -32, az: 16, bx: -32, bz: 30, type: 'high_wood' },
  { ax: 32, az: 16, bx: 32, bz: 30, type: 'high_wood' },
  // Northern foothills stone walls (hard cover + natural concealment for spot #6!)
  { ax: 26, az: -106, bx: 54, bz: -106, type: 'stone_wall' },
  { ax: -42, az: -104, bx: -22, bz: -104, type: 'stone_wall' },
  { ax: -10, az: -36, bx: 12, bz: -36, type: 'stone_wall' },
];

export class VillageBuilder {
  public readonly group = new THREE.Group();

  constructor() {
    this.group.name = 'SwissAlpineVillage';
  }

  /**
   * Must be called BEFORE terrain mesh generation so every chalet & outbuilding gets a smooth flat pad!
   */
  public registerTerrainPads(terrain: TerrainSystem): void {
    for (const c of CHALET_PLACEMENTS) {
      terrain.registerPad(c.x, c.z, Math.max(c.w, c.d) * 0.56 + 1.2, 6.5);
    }
    for (const o of OUTBUILDING_PLACEMENTS) {
      terrain.registerPad(o.x, o.z, 4.4, 5.0);
    }
  }

  public buildVillage(
    mats: ChaletStyleMaterials,
    terrain: TerrainSystem,
    collision: CollisionWorld,
  ): void {
    // 1. Build 18 traditional Swiss chalets
    for (const spec of CHALET_PLACEMENTS) {
      const y = terrain.getHeight(spec.x, spec.z, false);
      const chalet = buildSwissChalet(mats, spec.variant, spec.w, spec.d);
      chalet.position.set(spec.x, y, spec.z);
      chalet.rotation.y = spec.rotY;
      this.group.add(chalet);

      // Solid building collider (blocks duck even in flight, hunters, vision, corks, camera)
      collision.addObb({
        cx: spec.x,
        cz: spec.z,
        hx: spec.w * 0.5 + 0.32,
        hz: spec.d * 0.5 + 0.35,
        minY: y - 1,
        maxY: y + 8.5,
        rotationY: spec.rotY,
        category: 'solid',
      });
    }

    // 2. Build Swiss Village Church with 22m clock steeple
    const churchY = terrain.getHeight(CHURCH_POS.x, CHURCH_POS.z, false);
    const church = buildSwissChurch(mats);
    church.position.set(CHURCH_POS.x, churchY, CHURCH_POS.z);
    church.rotation.y = 0.08;
    this.group.add(church);
    collision.addObb({
      cx: CHURCH_POS.x,
      cz: CHURCH_POS.z,
      hx: 4.8,
      hz: 7.6,
      minY: churchY - 1,
      maxY: churchY + 18,
      rotationY: 0.08,
      category: 'solid',
    });

    // 3. Build 8 rustic farm outbuildings (decoy sheds, closed doors)
    for (const spec of OUTBUILDING_PLACEMENTS) {
      const y = terrain.getHeight(spec.x, spec.z, false);
      const shed = buildFarmOutbuilding(mats, spec.variant);
      shed.position.set(spec.x, y, spec.z);
      shed.rotation.y = spec.rotY;
      this.group.add(shed);

      const w = 4.6 + (spec.variant % 3) * 0.7;
      const d = 5.4 + ((spec.variant + 1) % 2) * 1.0;
      collision.addObb({
        cx: spec.x,
        cz: spec.z,
        hx: w * 0.5 + 0.25,
        hz: d * 0.5 + 0.25,
        minY: y - 1,
        maxY: y + 5.2,
        rotationY: spec.rotY,
        category: 'solid',
      });
    }

    // 4. Village Square Fountain, benches, flowerbeds & streetlamps
    const sqY = terrain.getHeight(VILLAGE_SQUARE.x, VILLAGE_SQUARE.z, false);
    const fountain = buildVillageFountain(mats);
    fountain.position.set(VILLAGE_SQUARE.x, sqY, VILLAGE_SQUARE.z);
    this.group.add(fountain);
    collision.addCylinder({
      cx: VILLAGE_SQUARE.x,
      cz: VILLAGE_SQUARE.z,
      radius: 2.45,
      minY: sqY - 0.5,
      maxY: sqY + 2.4,
      category: 'solid',
    });

    const benchPlacements: Array<[number, number, number]> = [
      [-6.8, 12.2, 2.3],
      [6.8, 12.2, -2.3],
      [-6.8, 3.6, 0.8],
      [6.8, 3.6, -0.8],
      [-14, -6, 1.5],
      [12, 22, -1.6],
      [-2, 82, 0.1],
      [32, 16, -2.6],
    ];
    for (const [bx, bz, rot] of benchPlacements) {
      const by = terrain.getHeight(bx, bz, true);
      const bench = buildWoodenBench(mats);
      bench.position.set(bx, by, bz);
      bench.rotation.y = rot;
      this.group.add(bench);
      collision.addObb({
        cx: bx,
        cz: bz,
        hx: 0.92,
        hz: 0.35,
        minY: by,
        maxY: by + 0.85,
        rotationY: rot,
        category: 'low_obstacle',
      });
    }

    const lampPositions: Array<[number, number]> = [
      [-10.5, 16],
      [10.5, 16],
      [-10.5, 0],
      [10.5, 0],
      [5.5, 36],
      [-5.5, 58],
      [-32, 15],
      [34, 15],
      [-5, -34],
      [6, 82],
    ];
    for (const [lx, lz] of lampPositions) {
      const ly = terrain.getHeight(lx, lz, true);
      const lamp = buildStreetLamp(mats);
      lamp.position.set(lx, ly, lz);
      this.group.add(lamp);
      collision.addCylinder({
        cx: lx,
        cz: lz,
        radius: 0.22,
        minY: ly,
        maxY: ly + 3.6,
        category: 'solid',
        blocksVision: false,
        blocksCamera: false,
      });
    }

    // Decorative village flowerbeds around the square
    const bedSpots: Array<[number, number]> = [
      [-11.2, 8],
      [11.2, 8],
      [0, -4.8],
      [-14, 22],
      [14, 22],
    ];
    for (let i = 0; i < bedSpots.length; i++) {
      const [fx, fz] = bedSpots[i];
      const fy = terrain.getHeight(fx, fz, false);
      const bed = new THREE.Group();
      bed.position.set(fx, fy, fz);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 0.34, 12), mats.stone);
      rim.position.y = 0.17;
      bed.add(rim);
      const mound = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.foliageBox);
      mound.scale.set(1, 0.35, 1);
      mound.position.y = 0.28;
      bed.add(mound);
      const fMat = i % 2 === 0 ? mats.flowerRed : mats.flowerPink;
      for (let b = 0; b < 14; b++) {
        const a = (b / 14) * Math.PI * 2;
        const r = 0.35 + (b % 3) * 0.32;
        const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), fMat);
        bloom.position.set(Math.cos(a) * r, 0.55 + (b % 2) * 0.08, Math.sin(a) * r);
        bed.add(bloom);
      }
      this.group.add(bed);
      collision.addCylinder({
        cx: fx,
        cz: fz,
        radius: 1.5,
        minY: fy,
        maxY: fy + 0.75,
        category: 'low_obstacle',
      });
    }

    // 5. Build 3 arched wooden bridges across the Alpine stream
    for (const b of terrain.bridges) {
      const bridge = buildWoodenBridge(mats, b.width, b.length);
      bridge.position.set(b.x, b.deckY, b.z);
      bridge.rotation.y = b.rotationY;
      this.group.add(bridge);

      // Bridge side rails (duck can fly over them, keeps walking actors on bridge deck)
      const cos = Math.cos(b.rotationY);
      const sin = Math.sin(b.rotationY);
      for (const side of [-1, 1]) {
        const offsetX = side * (b.width * 0.5 - 0.12);
        collision.addObb({
          cx: b.x + offsetX * cos,
          cz: b.z - offsetX * sin,
          hx: 0.16,
          hz: b.length * 0.5,
          minY: b.deckY,
          maxY: b.deckY + 1.25,
          rotationY: b.rotationY,
          category: 'low_obstacle',
        });
      }
    }

    // 6. Build pasture split-rail fences, wooden garden fences, and Alpine dry-stone walls
    this.buildFencesAndWalls(mats, terrain, collision);
  }

  private buildFencesAndWalls(
    mats: ChaletStyleMaterials,
    terrain: TerrainSystem,
    collision: CollisionWorld,
  ): void {
    const wood = mats.woodVariants[1];
    const darkWood = mats.woodVariants[3];

    for (const seg of FENCE_SEGMENTS) {
      const dx = seg.bx - seg.ax;
      const dz = seg.bz - seg.az;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dx, dz);
      const step = seg.type === 'stone_wall' ? 3.2 : 2.8;
      const count = Math.max(1, Math.round(len / step));

      for (let i = 0; i < count; i++) {
        const t0 = i / count;
        const t1 = (i + 1) / count;
        const tm = (t0 + t1) * 0.5;
        const mx = seg.ax + dx * tm;
        const mz = seg.az + dz * tm;
        const my = terrain.getHeight(mx, mz, false);
        const segLen = len / count;

        // Avoid placing fences inside any of the 8 barn pads
        const nearBarn = GAME_CONFIG.barn.spots.some((s) => Math.hypot(mx - s.x, mz - s.z) < 7.2);
        if (nearBarn) continue;

        if (seg.type === 'pasture_rail') {
          const postX = seg.ax + dx * t0;
          const postZ = seg.az + dz * t0;
          const postY = terrain.getHeight(postX, postZ, false);
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.15, 6), darkWood);
          post.position.set(postX, postY + 0.52, postZ);
          post.castShadow = true;
          this.group.add(post);

          for (const railH of [0.42, 0.86]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, segLen + 0.06), wood);
            rail.position.set(mx, my + railH, mz);
            rail.rotation.y = angle;
            rail.castShadow = true;
            this.group.add(rail);
          }

          // Low obstacle: blocks ground walking & hunters, duck easily flies right over!
          collision.addObb({
            cx: mx,
            cz: mz,
            hx: 0.18,
            hz: segLen * 0.5,
            minY: my - 0.2,
            maxY: my + 1.05,
            rotationY: angle,
            category: 'low_obstacle',
          });
        } else if (seg.type === 'high_wood') {
          // Authentic Swiss vertical-plank timber garden fence with corner posts & cross rails (no solid black slabs!)
          const fenceGroup = new THREE.Group();
          fenceGroup.position.set(mx, my, mz);
          fenceGroup.rotation.y = angle;

          const postEnd = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 0.14), darkWood);
          postEnd.position.set(0, 0.86, -segLen * 0.5);
          postEnd.castShadow = true;
          fenceGroup.add(postEnd);

          const slatCount = Math.max(5, Math.round(segLen / 0.24));
          const slatGeo = new THREE.BoxGeometry(0.05, 1.62, 0.19);
          for (let s = 0; s < slatCount; s++) {
            const sz = -segLen * 0.5 + ((s + 0.5) / slatCount) * segLen;
            const slat = new THREE.Mesh(slatGeo, mats.woodVariants[2]);
            slat.position.set(0, 0.84 + (s % 2) * 0.03, sz);
            slat.castShadow = true;
            slat.receiveShadow = true;
            fenceGroup.add(slat);
          }
          for (const ry of [0.42, 1.28]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, segLen + 0.04), darkWood);
            rail.position.set(0, ry, 0);
            fenceGroup.add(rail);
          }
          this.group.add(fenceGroup);

          collision.addObb({
            cx: mx,
            cz: mz,
            hx: 0.2,
            hz: segLen * 0.5,
            minY: my - 0.3,
            maxY: my + 1.72,
            rotationY: angle,
            category: 'solid',
          });
        } else {
          // Alpine dry-stone retaining wall (solid hard cover!)
          const wall = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.75, segLen + 0.08), mats.stone);
          wall.position.set(mx, my + 0.78, mz);
          wall.rotation.y = angle;
          wall.castShadow = true;
          wall.receiveShadow = true;
          this.group.add(wall);

          collision.addObb({
            cx: mx,
            cz: mz,
            hx: 0.42,
            hz: segLen * 0.52,
            minY: my - 0.5,
            maxY: my + 1.65,
            rotationY: angle,
            category: 'solid',
          });
        }
      }
    }
  }
}
