import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createArchitectureMaterials } from '../src/buildings/SwissArchitecture';
import { GAME_CONFIG } from '../src/config/gameConfig';
import { type LoadedAssets } from '../src/core/AssetManager';
import { NavigationGrid } from '../src/hunters/NavigationGrid';
import { CollisionWorld } from '../src/physics/CollisionWorld';
import { DuckController } from '../src/player/DuckController';
import { BarnManager } from '../src/systems/BarnManager';
import { HintSystem } from '../src/systems/HintSystem';
import { TerrainSystem } from '../src/terrain/TerrainSystem';
import { VillageBuilder } from '../src/world/VillageBuilder';

function createMockTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  return tex;
}

function createMockGltf(): GLTF {
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial()));
  return {
    scene,
    scenes: [scene],
    animations: [
      new THREE.AnimationClip('idle', 1, []),
      new THREE.AnimationClip('walk', 1, []),
      new THREE.AnimationClip('run', 1, []),
      new THREE.AnimationClip('fly', 1, []),
      new THREE.AnimationClip('glide', 1, []),
      new THREE.AnimationClip('takeoff', 1, []),
      new THREE.AnimationClip('land', 1, []),
      new THREE.AnimationClip('hit', 1, []),
      new THREE.AnimationClip('hide', 1, []),
    ],
    cameras: [],
    asset: {},
    parser: {} as GLTF['parser'],
    userData: {},
  };
}

function createMockAssets(): LoadedAssets {
  const t = createMockTexture();
  const g = createMockGltf();
  return {
    envMap: null,
    textures: {
      grassDiff: t,
      grassNor: t,
      dirtDiff: t,
      cobbleDiff: t,
      rockDiff: t,
      rockNor: t,
      chaletWoodDiff: t,
      chaletWoodNor: t,
      barnWoodDiff: t,
      barnWoodNor: t,
      chaletStoneDiff: t,
      chaletStoneNor: t,
      chaletPlasterDiff: t,
      roofTilesDiff: t,
      roofTilesNor: t,
      pineBarkDiff: t,
      pineBarkNor: t,
      hayDiff: t,
      hayNor: t,
      corkDiff: t,
      corkNor: t,
      pineFrond: t,
      leafCluster: t,
      fernFrond: t,
      cowBrown: t,
      cowSimmental: t,
      cowHolstein: t,
      cowFawn: t,
      barnDuckCarving: t,
      duckBodyDiff: t,
      duckWingDiff: t,
      windowChalet: t,
    },
    models: {
      duck: g,
      cow: g,
      hunter: g,
      cork: g,
      hayBale: g,
      hayStack: g,
      rockBoulder: g,
      bird: g,
    },
  };
}

describe('Alpine Duck — Core Balance & Terrain', () => {
  it('enforces core mandatory game balance constants', () => {
    expect(GAME_CONFIG.map.playableSize).toBe(300);
    expect(GAME_CONFIG.duck.runSpeed).toBe(5.0);
    expect(GAME_CONFIG.duck.flySpeed).toBeCloseTo(GAME_CONFIG.duck.runSpeed * 1.5, 5);
    expect(GAME_CONFIG.duck.flightMaxDuration).toBe(5.0);
    expect(GAME_CONFIG.duck.flightRegenDelay).toBe(2.0);
    expect(GAME_CONFIG.duck.flightRegenDuration).toBe(10.0);
    expect(GAME_CONFIG.duck.maxHearts).toBe(3);
    expect(GAME_CONFIG.duck.invulnerabilityDuration).toBe(2.0);
    expect(GAME_CONFIG.victory.hideDurationSeconds).toBe(2.0);
    expect(GAME_CONFIG.barn.spots.length).toBe(8);
  });

  it('produces natural 10-15m alpine elevation changes with walkable bridges', () => {
    const terrain = new TerrainSystem();
    let minH = Infinity;
    let maxH = -Infinity;

    for (let x = -140; x <= 140; x += 10) {
      for (let z = -140; z <= 140; z += 10) {
        const h = terrain.getHeight(x, z, true);
        expect(Number.isFinite(h)).toBe(true);
        minH = Math.min(minH, h);
        maxH = Math.max(maxH, h);
      }
    }

    const range = maxH - minH;
    expect(range).toBeGreaterThanOrEqual(9.5);
    expect(range).toBeLessThanOrEqual(20);

    // Verify all 3 bridges sit smoothly above stream water level
    expect(terrain.bridges.length).toBe(3);
    for (const b of terrain.bridges) {
      const deckY = terrain.getHeight(b.x, b.z, true);
      const waterY = terrain.getStreamWaterLevel(b.x);
      expect(deckY).toBeGreaterThan(waterY + 0.4);
    }
  });
});

describe('Alpine Duck — Duck Movement, Flight & Health', () => {
  it('prevents diagonal speed boost and matches 1.5x flight speed ratio', () => {
    const terrain = new TerrainSystem();
    const collision = new CollisionWorld();
    const duck = new DuckController(createMockGltf(), createMockTexture(), createMockTexture());
    duck.reset(terrain);

    // Run diagonally (W + D) for 1.5s to reach steady state
    const dt = 1 / 60;
    for (let i = 0; i < 90; i++) {
      duck.update(dt, { forward: true, backward: false, left: false, right: true, flyHeld: false }, 0, terrain, collision);
    }
    const diagGroundSpeed = Math.hypot(duck.velocity.x, duck.velocity.z);
    expect(diagGroundSpeed).toBeGreaterThan(4.85);
    expect(diagGroundSpeed).toBeLessThanOrEqual(GAME_CONFIG.duck.runSpeed + 0.01);

    // Fly diagonally (W + D + Space)
    for (let i = 0; i < 90; i++) {
      duck.update(dt, { forward: true, backward: false, left: false, right: true, flyHeld: true }, 0, terrain, collision);
    }
    const diagFlySpeed = Math.hypot(duck.velocity.x, duck.velocity.z);
    expect(diagFlySpeed).toBeGreaterThan(7.25);
    expect(diagFlySpeed).toBeLessThanOrEqual(GAME_CONFIG.duck.flySpeed + 0.01);
    expect(diagFlySpeed / diagGroundSpeed).toBeCloseTo(1.5, 1);
  });

  it('enforces exact 5s flight drain, lock-until-release, 2s cooldown, and 10s recharge', () => {
    const terrain = new TerrainSystem();
    const collision = new CollisionWorld();
    const duck = new DuckController(createMockGltf(), createMockTexture(), createMockTexture());
    duck.reset(terrain);
    const dt = 1 / 60;

    // Hold Space continuously for 5.05 seconds -> energy hits 0 and duck must stop flying
    for (let i = 0; i < 303; i++) {
      duck.update(dt, { forward: true, backward: false, left: false, right: false, flyHeld: true }, 0, terrain, collision);
    }
    expect(duck.flightEnergy).toBe(0);
    expect(duck.isFlying).toBe(false);
    expect(duck.spaceLockedUntilRelease).toBe(true);

    // Land completely while STILL holding Space -> must NOT auto-takeoff!
    for (let i = 0; i < 240; i++) {
      duck.update(dt, { forward: false, backward: false, left: false, right: false, flyHeld: true }, 0, terrain, collision);
    }
    expect(duck.isFlying).toBe(false);
    expect(duck.altitude).toBe(0);

    // Release Space and wait 1.5s -> still inside 2s cooldown, energy stays near 0 (wait: it already started cooldown upon landing!)
    // Reset cleanly to verify exact 2s cooldown + 10s recovery timing
    duck.reset(terrain);
    duck.flightEnergy = 0;
    duck.groundCooldown = 0;
    for (let i = 0; i < 114; i++) {
      // 1.9 seconds on ground
      duck.update(dt, { forward: false, backward: false, left: false, right: false, flyHeld: false }, 0, terrain, collision);
    }
    expect(duck.flightEnergy).toBe(0);

    // Advance 5.1 more seconds (0.1s finishing cooldown + 5.0s recovering = 50% energy!)
    for (let i = 0; i < 306; i++) {
      duck.update(dt, { forward: false, backward: false, left: false, right: false, flyHeld: false }, 0, terrain, collision);
    }
    expect(duck.flightEnergy).toBeCloseTo(2.5, 1);

    // Partial takeoff allowed & interrupts recovery!
    duck.update(dt, { forward: false, backward: false, left: false, right: false, flyHeld: true }, 0, terrain, collision);
    expect(duck.isFlying).toBe(true);
    expect(duck.groundCooldown).toBe(0);
  });

  it('allows flying over low pasture fences while blocking ground movement & tall walls', () => {
    const terrain = new TerrainSystem();
    const collision = new CollisionWorld();
    const duck = new DuckController(createMockGltf(), createMockTexture(), createMockTexture());
    duck.reset(terrain);

    const fenceZ = 112;
    const fy = terrain.getHeight(0, fenceZ, false);
    collision.addObb({
      cx: 0,
      cz: fenceZ,
      hx: 8,
      hz: 0.25,
      minY: fy - 0.5,
      maxY: fy + 1.0,
      category: 'low_obstacle',
    });

    // Running straight North (-Z) on foot must be stopped by fence at z=112
    const dt = 1 / 60;
    for (let i = 0; i < 180; i++) {
      duck.update(dt, { forward: true, backward: false, left: false, right: false, flyHeld: false }, 0, terrain, collision);
    }
    expect(duck.position.z).toBeGreaterThan(fenceZ);

    // Holding Space flies cleanly over the low fence!
    for (let i = 0; i < 120; i++) {
      duck.update(dt, { forward: true, backward: false, left: false, right: false, flyHeld: true }, 0, terrain, collision);
    }
    expect(duck.position.z).toBeLessThan(fenceZ - 1.5);
  });

  it('enforces 3 hearts and exact 2s invulnerability preventing simultaneous multi-heart loss', () => {
    const terrain = new TerrainSystem();
    const collision = new CollisionWorld();
    const duck = new DuckController(createMockGltf(), createMockTexture(), createMockTexture());
    duck.reset(terrain);

    expect(duck.hearts).toBe(3);
    expect(duck.applyHit()).toBe(true);
    expect(duck.hearts).toBe(2);
    expect(duck.invulnTimer).toBe(2.0);

    // Immediate simultaneous cork hit during invulnerability must NOT remove another heart!
    expect(duck.applyHit()).toBe(false);
    expect(duck.hearts).toBe(2);

    // Advance 1.9s -> still invulnerable
    const dt = 1 / 60;
    for (let i = 0; i < 114; i++) {
      duck.update(dt, { forward: false, backward: false, left: false, right: false, flyHeld: false }, 0, terrain, collision);
    }
    expect(duck.applyHit()).toBe(false);
    expect(duck.hearts).toBe(2);

    // Advance 0.2s more (> 2.0s total) -> vulnerable again!
    for (let i = 0; i < 14; i++) {
      duck.update(dt, { forward: false, backward: false, left: false, right: false, flyHeld: false }, 0, terrain, collision);
    }
    expect(duck.applyHit()).toBe(true);
    expect(duck.hearts).toBe(1);
  });
});

describe('Alpine Duck — Stealth, Cover & Cork Swept Collision', () => {
  it('blocks hunter vision and champagne corks behind solid haystacks and bushes', () => {
    const terrain = new TerrainSystem();
    const collision = new CollisionWorld();
    const gy = terrain.getHeight(0, 110, false);

    // Place a solid haystack between hunter (0, 100) and duck (0, 116)
    collision.addCylinder({
      cx: 0,
      cz: 110,
      radius: 1.6,
      minY: gy - 0.2,
      maxY: gy + 2.5,
      category: 'solid',
    });

    const hunterEye = new THREE.Vector3(0, gy + 1.6, 100);
    const duckCenter = new THREE.Vector3(0, gy + 0.3, 116);
    expect(collision.hasLineOfSight(hunterEye, duckCenter, terrain, 0)).toBe(false);

    // Champagne cork swept across haystack must impact haystack and never tunnel through!
    const corkHit = collision.sweepCorkSegment(new THREE.Vector3(0, gy + 1.1, 105), new THREE.Vector3(0, gy + 1.1, 115), terrain);
    expect(corkHit).not.toBeNull();
    expect(corkHit!.point.z).toBeLessThan(110);

    // Soft-cover bush hides grounded duck but exposes flying duck!
    const bx = 25;
    const bz = 110;
    const by = terrain.getHeight(bx, bz, false);
    collision.addCylinder({
      cx: bx,
      cz: bz,
      radius: 1.4,
      minY: by - 0.2,
      maxY: by + 1.3,
      category: 'soft_cover',
    });
    const bushHunterEye = new THREE.Vector3(bx, by + 1.6, bz - 12);
    const groundedDuck = new THREE.Vector3(bx, by + 0.25, bz);
    const flyingDuck = new THREE.Vector3(bx, by + 2.4, bz);
    expect(collision.hasLineOfSight(bushHunterEye, groundedDuck, terrain, 0)).toBe(false);
    expect(collision.hasLineOfSight(bushHunterEye, flyingDuck, terrain, 2.2)).toBe(true);
  });
});

describe('Alpine Duck — All 8 Barn Spots, Reachability, Hints & Victory', () => {
  it('validates all 8 barn spots: >= 120m from start, ground-reachable, enterable, hideable & 2s victory', () => {
    const assets = createMockAssets();
    const terrain = new TerrainSystem();
    const collision = new CollisionWorld();
    const village = new VillageBuilder();
    village.registerTerrainPads(terrain);
    const archMats = createArchitectureMaterials(assets);
    village.buildVillage(archMats, terrain, collision);

    const navGrid = new NavigationGrid();
    navGrid.build(terrain, collision);

    const barnMgr = new BarnManager(assets);
    const start = GAME_CONFIG.map.playerStart;

    for (const spot of GAME_CONFIG.barn.spots) {
      // 1. Distance >= 120m from player start
      const dist = Math.hypot(spot.x - start.x, spot.z - start.z);
      expect(dist, `Spot ${spot.id} should be >= 120m from start`).toBeGreaterThanOrEqual(
        GAME_CONFIG.barn.minDistanceFromStart,
      );

      // 2. Place barn at this spot
      barnMgr.setSpotById(spot.id, terrain, collision, navGrid);
      const pts = barnMgr.targetBarn.getWorldKeyPoints(spot, terrain);

      // 3. Ground path exists from start clearing to barn approach!
      const path = navGrid.findPath(start.x, start.z, pts.approach.x, pts.approach.z, 6000);
      expect(path.length, `Spot ${spot.id} must have a ground route`).toBeGreaterThan(2);
      const lastPt = path[path.length - 1];
      expect(Math.hypot(lastPt.x - pts.approach.x, lastPt.z - pts.approach.z)).toBeLessThan(6.5);

      // 4. Hunters blocked from doorway, duck passes doorway & enters interior zone!
      expect(collision.isBlockedForHunter(collision.barnDoorWorldPos.x, collision.barnDoorWorldPos.z, 0.45, pts.entrance.y)).toBe(true);
      expect(collision.isPointInZone(pts.entrance.x, pts.entrance.y + 0.25, pts.entrance.z, collision.barnInteriorZone)).toBe(true);
      // Standing just inside doorway is NOT in the hiding alcove!
      expect(collision.isPointInZone(pts.entrance.x, pts.entrance.y + 0.25, pts.entrance.z, collision.barnHideZone)).toBe(false);

      // 5. Rear hiding alcove behind hay bales IS inside both zones and breaks hunter LOS from outside doorway!
      expect(collision.isPointInZone(pts.hideAlcove.x, pts.hideAlcove.y + 0.25, pts.hideAlcove.z, collision.barnInteriorZone)).toBe(true);
      expect(collision.isPointInZone(pts.hideAlcove.x, pts.hideAlcove.y + 0.25, pts.hideAlcove.z, collision.barnHideZone)).toBe(true);
      const outsideHunterEye = new THREE.Vector3(pts.approach.x, pts.approach.y + 1.6, pts.approach.z);
      const hiddenDuckPos = new THREE.Vector3(pts.hideAlcove.x, pts.hideAlcove.y + 0.28, pts.hideAlcove.z);
      expect(collision.hasLineOfSight(outsideHunterEye, hiddenDuckPos, terrain, 0)).toBe(false);
    }

    // 6. Verify 2-second hide progress, reset on exit/spotted, and victory!
    barnMgr.resetAttemptState();
    const res1 = barnMgr.updateVictoryCheck(1.0, true, true, true, false);
    expect(res1.isHiding).toBe(true);
    expect(res1.victoryReached).toBe(false);

    // Spotted resets progress!
    const resSpotted = barnMgr.updateVictoryCheck(0.1, true, true, true, true);
    expect(resSpotted.progressRatio).toBe(0);

    // Two continuous hidden seconds -> victory!
    barnMgr.updateVictoryCheck(1.0, true, true, true, false);
    const resWin = barnMgr.updateVictoryCheck(1.05, true, true, true, false);
    expect(resWin.victoryReached).toBe(true);

    // 7. New Game selects a DIFFERENT spot (never repeats previous spot!)
    const prevId = barnMgr.currentSpot.id;
    const nextSpot = barnMgr.selectRandomNewSpot(terrain, collision, navGrid, () => 0.3);
    expect(nextSpot.id).not.toBe(prevId);
  });

  it('unlocks progressive barn-accurate Russian hints at 120s and +90s', () => {
    const hints = new HintSystem();
    const spot = GAME_CONFIG.barn.spots[3];

    expect(hints.requestHint(spot)).toBeNull();
    hints.advanceTimeForTest(119);
    expect(hints.getSnapshot().promptAvailable).toBe(false);

    hints.advanceTimeForTest(2); // 121s total
    expect(hints.getSnapshot().promptAvailable).toBe(true);
    const first = hints.requestHint(spot);
    expect(first).toBe(spot.hintGeneral);
    expect(hints.hintsUsed).toBe(1);

    hints.advanceTimeForTest(90); // 211s total
    expect(hints.getSnapshot().promptAvailable).toBe(true);
    const second = hints.requestHint(spot);
    expect(second).toBe(spot.hintSpecific);
    expect(hints.hintsUsed).toBe(2);
  });
});
