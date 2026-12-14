import * as THREE from 'three';
import { type BarnSpotConfig, GAME_CONFIG } from '../config/gameConfig';
import { type LoadedAssets } from '../core/AssetManager';
import { TargetBarn } from '../buildings/TargetBarn';
import { NavigationGrid } from '../hunters/NavigationGrid';
import { CollisionWorld } from '../physics/CollisionWorld';
import { TerrainSystem } from '../terrain/TerrainSystem';

export class BarnManager {
  public readonly group = new THREE.Group();
  public readonly targetBarn: TargetBarn;
  private readonly decoyGroup = new THREE.Group();
  private readonly assets: LoadedAssets;

  public currentSpot: BarnSpotConfig;
  public lastSpotId: string | null = null;
  public hideProgress = 0; // seconds hidden continuously behind hay inside barn (target = 2.0s)

  constructor(assets: LoadedAssets) {
    this.assets = assets;
    this.group.name = 'BarnAndDecoysManager';
    this.targetBarn = new TargetBarn(assets);
    this.group.add(this.targetBarn.root);
    this.group.add(this.decoyGroup);
    this.currentSpot = GAME_CONFIG.barn.spots[0];
  }

  /**
   * Selects a fresh random location from the 8 curated spots, avoiding repeating the previous spot.
   * Called on "Новая игра".
   */
  public selectRandomNewSpot(
    terrain: TerrainSystem,
    collision: CollisionWorld,
    navGrid: NavigationGrid,
    rng: () => number = Math.random,
  ): BarnSpotConfig {
    const spots = GAME_CONFIG.barn.spots;
    const candidates = this.lastSpotId ? spots.filter((s) => s.id !== this.lastSpotId) : spots;
    const chosen = candidates[Math.floor(rng() * candidates.length)] ?? spots[0];
    this.applySpot(chosen, terrain, collision, navGrid);
    return chosen;
  }

  /** Places the barn at a specific spot by ID (used both internally and by automated tests). */
  public setSpotById(
    spotId: string,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    navGrid: NavigationGrid,
  ): BarnSpotConfig {
    const spot = GAME_CONFIG.barn.spots.find((s) => s.id === spotId) ?? GAME_CONFIG.barn.spots[0];
    this.applySpot(spot, terrain, collision, navGrid);
    return spot;
  }

  private applySpot(
    spot: BarnSpotConfig,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    navGrid: NavigationGrid,
  ): void {
    const prevSpot = this.currentSpot;
    this.currentSpot = spot;
    this.lastSpotId = spot.id;
    this.hideProgress = 0;

    // Remove previous dynamic barn & decoy colliders
    collision.clearDynamicBarnColliders();
    this.clearDecoys();

    // Place the true target barn at chosen spot
    this.targetBarn.placeAtSpot(spot, terrain, collision);

    // Populate the 7 non-chosen spots with natural Alpine decoys so no suspicious empty clearings exist!
    for (const other of GAME_CONFIG.barn.spots) {
      if (other.id === spot.id) continue;
      this.spawnDecoyAtSpot(other, terrain, collision);
    }

    // Refresh hunter navigation grid around all 8 barn spots cleanly
    navGrid.rebuildRegion(prevSpot.x, prevSpot.z, 12, terrain, collision);
    for (const s of GAME_CONFIG.barn.spots) {
      navGrid.rebuildRegion(s.x, s.z, 10, terrain, collision);
    }
  }

  private clearDecoys(): void {
    while (this.decoyGroup.children.length > 0) {
      this.decoyGroup.remove(this.decoyGroup.children[0]);
    }
  }

  private spawnDecoyAtSpot(spot: BarnSpotConfig, terrain: TerrainSystem, collision: CollisionWorld): void {
    const y = terrain.getHeight(spot.x, spot.z, false);
    const holder = new THREE.Group();
    holder.position.set(spot.x, y, spot.z);
    holder.rotation.y = spot.rotationY;

    const hayMat = new THREE.MeshStandardMaterial({
      map: this.assets.textures.hayDiff,
      normalMap: this.assets.textures.hayNor,
      roughness: 0.94,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      map: this.assets.textures.rockDiff,
      normalMap: this.assets.textures.rockNor,
      roughness: 0.92,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.assets.textures.chaletWoodDiff,
      color: 0x6b5139,
      roughness: 0.88,
    });

    if (spot.decoyType === 'hay_camp') {
      // Natural cluster of 1 haystack + 2 round hay bales
      const stack = this.assets.models.hayStack.scene.clone(true);
      stack.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          if ((m.material as THREE.MeshStandardMaterial)?.name === 'HayMat') m.material = hayMat;
        }
      });
      stack.position.set(-0.8, 0, -0.5);
      holder.add(stack);

      const bale = this.assets.models.hayBale.scene.clone(true);
      bale.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          m.castShadow = true;
          if ((m.material as THREE.MeshStandardMaterial)?.name === 'HayMat') m.material = hayMat;
        }
      });
      bale.position.set(1.5, 0, 1.1);
      bale.rotation.y = 0.6;
      holder.add(bale);

      collision.addCylinder({
        cx: spot.x,
        cz: spot.z,
        radius: 1.9,
        minY: y - 0.3,
        maxY: y + 2.4,
        category: 'solid',
        tag: 'barn_dynamic',
      });
    } else if (spot.decoyType === 'boulder_grove') {
      // Cluster of natural granite boulders
      const offsets: Array<[number, number, number]> = [
        [-0.9, -0.6, 1.8],
        [1.1, 0.4, 1.4],
        [0.1, 1.2, 1.1],
      ];
      for (const [ox, oz, sc] of offsets) {
        const rock = this.assets.models.rockBoulder.scene.clone(true);
        rock.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            const m = c as THREE.Mesh;
            m.material = rockMat;
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        rock.position.set(ox, -0.15, oz);
        rock.scale.setScalar(sc);
        holder.add(rock);
      }
      collision.addCylinder({
        cx: spot.x,
        cz: spot.z,
        radius: 2.1,
        minY: y - 0.5,
        maxY: y + 2.0,
        category: 'solid',
        tag: 'barn_dynamic',
      });
    } else if (spot.decoyType === 'wood_pile') {
      // Covered rustic firewood shelter (open sides, stacked logs — clearly NOT a barn!)
      for (const sx of [-1.6, 1.6]) {
        for (const sz of [-0.8, 0.8]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.16), woodMat);
          post.position.set(sx, 1.1, sz);
          post.castShadow = true;
          holder.add(post);
        }
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 2.2), woodMat);
      roof.position.set(0, 2.25, 0);
      roof.rotation.x = 0.22;
      roof.castShadow = true;
      holder.add(roof);

      const logStack = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.35, 1.2), woodMat);
      logStack.position.set(0, 0.68, 0);
      logStack.castShadow = true;
      holder.add(logStack);

      collision.addObb({
        cx: spot.x,
        cz: spot.z,
        hx: 1.85,
        hz: 1.0,
        minY: y - 0.3,
        maxY: y + 2.4,
        rotationY: spot.rotationY,
        category: 'solid',
        tag: 'barn_dynamic',
      });
    } else {
      // orchard_shed: small open hay cart + hay bale + stone trough
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, 2.8), woodMat);
      bed.position.set(0, 0.85, 0);
      bed.castShadow = true;
      holder.add(bed);
      const hayLoad = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 2.3), hayMat);
      hayLoad.position.set(0, 1.35, -0.1);
      hayLoad.castShadow = true;
      holder.add(hayLoad);
      for (const sx of [-0.92, 0.92]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 14), woodMat);
        wheel.rotation.y = Math.PI * 0.5;
        wheel.position.set(sx, 0.58, -0.2);
        holder.add(wheel);
      }
      collision.addObb({
        cx: spot.x,
        cz: spot.z,
        hx: 1.1,
        hz: 1.5,
        minY: y - 0.2,
        maxY: y + 1.9,
        rotationY: spot.rotationY,
        category: 'solid',
        tag: 'barn_dynamic',
      });
    }

    this.decoyGroup.add(holder);
  }

  public resetAttemptState(): void {
    this.hideProgress = 0;
  }

  /**
   * Updates the 6-condition hiding victory check (Section 21).
   * Returns { isHiding, progressRatio, victoryReached }.
   */
  public updateVictoryCheck(
    dt: number,
    duckInsideBarn: boolean,
    duckGrounded: boolean,
    duckInHideZone: boolean,
    anyHunterSeesDuck: boolean,
  ): { isHiding: boolean; progressRatio: number; victoryReached: boolean } {
    this.targetBarn.updateAdaptiveInteriorView(dt, duckInsideBarn);

    const conditionsMet = duckInsideBarn && duckGrounded && duckInHideZone && !anyHunterSeesDuck;
    if (conditionsMet) {
      this.hideProgress = Math.min(GAME_CONFIG.victory.hideDurationSeconds, this.hideProgress + dt);
    } else {
      this.hideProgress = 0;
    }

    const ratio = this.hideProgress / GAME_CONFIG.victory.hideDurationSeconds;
    return {
      isHiding: conditionsMet && this.hideProgress > 0.02,
      progressRatio: ratio,
      victoryReached: this.hideProgress >= GAME_CONFIG.victory.hideDurationSeconds,
    };
  }
}
