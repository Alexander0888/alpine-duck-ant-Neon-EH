import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { type LoadedAssets } from '../core/AssetManager';
import { CollisionWorld } from '../physics/CollisionWorld';
import { DuckController } from '../player/DuckController';
import { TerrainSystem } from '../terrain/TerrainSystem';

interface CorkProjectile {
  active: boolean;
  mesh: THREE.Group;
  trail: THREE.Mesh[];
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  traveled: number;
  maxDistance: number;
  whooshPlayed: boolean;
}

interface ImpactPuff {
  active: boolean;
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface CorkEvents {
  onCorkHitDuck?: () => void;
  onCorkImpactObstacle?: (pos: THREE.Vector3) => void;
  onCorkFlyBy?: (pos: THREE.Vector3) => void;
}

export class CorkSystem {
  public readonly group = new THREE.Group();
  private readonly pool: CorkProjectile[] = [];
  private readonly puffs: ImpactPuff[] = [];
  private events: CorkEvents = {};

  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  constructor() {
    this.group.name = 'ChampagneCorkPool';
  }

  public setEvents(events: CorkEvents): void {
    this.events = events;
  }

  public initPool(assets: LoadedAssets): void {
    const corkMat = new THREE.MeshStandardMaterial({
      map: assets.textures.corkDiff,
      normalMap: assets.textures.corkNor,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.86,
      metalness: 0.0,
    });

    const trailGeo = new THREE.SphereGeometry(0.065, 8, 6);
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xfbf5e6,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    // Pre-allocate pooled champagne cork projectiles (zero runtime GC!)
    for (let i = 0; i < GAME_CONFIG.corks.poolSize; i++) {
      const holder = new THREE.Group();
      const model = assets.models.cork.scene.clone(true);
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          if ((m.material as THREE.MeshStandardMaterial)?.name === 'CorkMat') {
            m.material = corkMat;
          }
        }
      });
      // Slight scale-up (~26cm) so players clearly read incoming mushroom corks at 20-30m!
      model.scale.setScalar(1.45);
      holder.add(model);
      holder.visible = false;
      this.group.add(holder);

      // 5 translucent trailing champagne-vapor puffs behind each cork
      const trail: THREE.Mesh[] = [];
      for (let t = 0; t < 5; t++) {
        const tm = new THREE.Mesh(trailGeo, trailMat.clone());
        tm.visible = false;
        tm.scale.setScalar(1.0 - t * 0.14);
        (tm.material as THREE.MeshBasicMaterial).opacity = 0.42 - t * 0.07;
        this.group.add(tm);
        trail.push(tm);
      }

      this.pool.push({
        active: false,
        mesh: holder,
        trail,
        position: new THREE.Vector3(),
        prevPosition: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        traveled: 0,
        maxDistance: GAME_CONFIG.corks.maxDistance,
        whooshPlayed: false,
      });
    }

    // Impact dust/foam puff pool
    const puffGeo = new THREE.DodecahedronGeometry(0.09, 0);
    for (let i = 0; i < 42; i++) {
      const puffMat = new THREE.MeshBasicMaterial({
        color: 0xf4e8ce,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, puffMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.puffs.push({
        active: false,
        mesh,
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
      });
    }
  }

  public clearAll(): void {
    for (const c of this.pool) {
      c.active = false;
      c.mesh.visible = false;
      for (const t of c.trail) t.visible = false;
    }
    for (const p of this.puffs) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  public getActiveCount(): number {
    let n = 0;
    for (const c of this.pool) if (c.active) n++;
    return n;
  }

  /**
   * Launches a straight-flying champagne cork from origin toward target (NO homing!).
   */
  public spawnCork(origin: THREE.Vector3, target: THREE.Vector3): boolean {
    const slot = this.pool.find((c) => !c.active);
    if (!slot) return false;

    const dir = this.tmpDir.subVectors(target, origin);
    const len = dir.length();
    if (len < 0.001) return false;
    dir.multiplyScalar(1 / len);

    slot.active = true;
    slot.position.copy(origin);
    slot.prevPosition.copy(origin);
    slot.velocity.copy(dir).multiplyScalar(GAME_CONFIG.corks.speed);
    slot.traveled = 0;
    slot.maxDistance = GAME_CONFIG.corks.maxDistance;
    slot.whooshPlayed = false;

    slot.mesh.position.copy(origin);
    slot.mesh.lookAt(target);
    slot.mesh.visible = true;

    for (const t of slot.trail) {
      t.position.copy(origin);
      t.visible = true;
    }
    return true;
  }

  private spawnImpactBurst(pos: THREE.Vector3): void {
    let spawned = 0;
    for (const p of this.puffs) {
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.34 + Math.random() * 0.22;
      p.mesh.position.copy(pos);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      p.mesh.visible = true;
      const a = (spawned / 6) * Math.PI * 2 + Math.random() * 0.5;
      p.velocity.set(Math.cos(a) * (1.2 + Math.random() * 1.4), 1.0 + Math.random() * 1.5, Math.sin(a) * (1.2 + Math.random() * 1.4));
      spawned++;
      if (spawned >= 6) break;
    }
  }

  public update(
    dt: number,
    duck: DuckController,
    terrain: TerrainSystem,
    collision: CollisionWorld,
  ): void {
    const duckCenter = duck.getCenterWorldPos(this.tmpA);
    const hitRadius = GAME_CONFIG.corks.hitRadius;

    for (const c of this.pool) {
      if (!c.active) continue;

      c.prevPosition.copy(c.position);
      const stepX = c.velocity.x * dt;
      const stepY = c.velocity.y * dt;
      const stepZ = c.velocity.z * dt;
      c.position.x += stepX;
      c.position.y += stepY;
      c.position.z += stepZ;
      c.traveled += Math.hypot(stepX, stepY, stepZ);

      // 1. Inter-frame swept test against solid cover & terrain (prevents tunneling at low FPS!)
      const solidHit = collision.sweepCorkSegment(c.prevPosition, c.position, terrain);

      // 2. Inter-frame swept test against the duck (exact segment-to-point distance)
      const duckHitT = this.segmentPointHitFraction(c.prevPosition, c.position, duckCenter, hitRadius);

      // Whichever happens first along the frame's travel path wins!
      if (duckHitT !== null && (!solidHit || duckHitT <= solidHit.t)) {
        const hitPos = this.tmpB.lerpVectors(c.prevPosition, c.position, duckHitT);
        this.spawnImpactBurst(hitPos);
        this.deactivateCork(c);

        const knockDir = this.tmpDir.copy(c.velocity).normalize();
        const damaged = duck.applyHit(knockDir);
        if (damaged) {
          this.events.onCorkHitDuck?.();
        }
        continue;
      }

      if (solidHit) {
        this.spawnImpactBurst(solidHit.point);
        this.events.onCorkImpactObstacle?.(solidHit.point);
        this.deactivateCork(c);
        continue;
      }

      if (c.traveled >= c.maxDistance) {
        this.deactivateCork(c);
        continue;
      }

      // Trigger subtle nearby flyby whoosh when a cork zips close past the duck
      if (!c.whooshPlayed && c.position.distanceTo(duckCenter) < 3.6) {
        c.whooshPlayed = true;
        this.events.onCorkFlyBy?.(c.position);
      }

      // Spin & move cork mesh + soft trailing foam dots
      c.mesh.position.copy(c.position);
      c.mesh.rotateZ(dt * 11.5);

      const backDir = this.tmpDir.copy(c.velocity).normalize();
      for (let t = 0; t < c.trail.length; t++) {
        const distBack = (t + 1) * 0.24;
        if (c.traveled > distBack) {
          c.trail[t].position.set(
            c.position.x - backDir.x * distBack,
            c.position.y - backDir.y * distBack,
            c.position.z - backDir.z * distBack,
          );
          c.trail[t].visible = true;
        } else {
          c.trail[t].visible = false;
        }
      }
    }

    // Animate cork impact puffs
    for (const p of this.puffs) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.velocity, dt);
      p.velocity.multiplyScalar(Math.max(0, 1 - dt * 5));
      const ratio = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(0.5 + (1 - ratio) * 1.1);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.75;
    }
  }

  private segmentPointHitFraction(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    center: THREE.Vector3,
    radius: number,
  ): number | null {
    const abx = p1.x - p0.x;
    const aby = p1.y - p0.y;
    const abz = p1.z - p0.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-8) {
      return p0.distanceTo(center) <= radius ? 0 : null;
    }
    const t = Math.max(0, Math.min(1, ((center.x - p0.x) * abx + (center.y - p0.y) * aby + (center.z - p0.z) * abz) / lenSq));
    const cx = p0.x + abx * t;
    const cy = p0.y + aby * t;
    const cz = p0.z + abz * t;
    const dSq = (center.x - cx) ** 2 + (center.y - cy) ** 2 + (center.z - cz) ** 2;
    return dSq <= radius * radius ? t : null;
  }

  private deactivateCork(c: CorkProjectile): void {
    c.active = false;
    c.mesh.visible = false;
    for (const t of c.trail) t.visible = false;
  }
}
