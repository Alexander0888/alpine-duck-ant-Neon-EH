import * as THREE from 'three';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { clamp } from '../utils/math';

export type ColliderCategory =
  | 'solid'
  | 'low_obstacle'
  | 'barn_wall'
  | 'barn_interior_cover'
  | 'barn_hunter_blocker'
  | 'tree_trunk'
  | 'soft_cover';

export interface ObbCollider {
  kind: 'obb';
  id: string;
  tag?: 'static' | 'barn_dynamic';
  category: ColliderCategory;
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  minY: number;
  maxY: number;
  rotationY: number;
  cos: number;
  sin: number;
  blocksDuck: boolean;
  blocksHunters: boolean;
  blocksVision: boolean;
  blocksCorks: boolean;
  blocksCamera: boolean;
}

export interface CylinderCollider {
  kind: 'cylinder';
  id: string;
  tag?: 'static' | 'barn_dynamic';
  category: ColliderCategory;
  cx: number;
  cz: number;
  radius: number;
  minY: number;
  maxY: number;
  blocksDuck: boolean;
  blocksHunters: boolean;
  blocksVision: boolean;
  blocksCorks: boolean;
  blocksCamera: boolean;
}

export type Collider = ObbCollider | CylinderCollider;

export interface OrientedZone {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  minY: number;
  maxY: number;
  rotationY: number;
  cos: number;
  sin: number;
}

export interface MovementResolution {
  x: number;
  z: number;
  collided: boolean;
  pushedOffObstacle: boolean;
}

export interface RayHit {
  t: number;
  point: THREE.Vector3;
  collider: Collider | null;
}

export class CollisionWorld {
  private readonly cellSize = 8;
  private readonly colliders: Collider[] = [];
  private readonly grid = new Map<string, Collider[]>();
  private nextId = 1;

  public barnInteriorZone: OrientedZone | null = null;
  public barnHideZone: OrientedZone | null = null;
  public barnDoorWorldPos = new THREE.Vector3();

  private cellKey(ix: number, iz: number): string {
    return `${ix},${iz}`;
  }

  private getColliderBounds(c: Collider): { minX: number; maxX: number; minZ: number; maxZ: number } {
    if (c.kind === 'cylinder') {
      return {
        minX: c.cx - c.radius,
        maxX: c.cx + c.radius,
        minZ: c.cz - c.radius,
        maxZ: c.cz + c.radius,
      };
    }
    const rx = Math.abs(c.hx * c.cos) + Math.abs(c.hz * c.sin);
    const rz = Math.abs(c.hx * c.sin) + Math.abs(c.hz * c.cos);
    return {
      minX: c.cx - rx,
      maxX: c.cx + rx,
      minZ: c.cz - rz,
      maxZ: c.cz + rz,
    };
  }

  private indexCollider(c: Collider): void {
    const b = this.getColliderBounds(c);
    const x0 = Math.floor(b.minX / this.cellSize);
    const x1 = Math.floor(b.maxX / this.cellSize);
    const z0 = Math.floor(b.minZ / this.cellSize);
    const z1 = Math.floor(b.maxZ / this.cellSize);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const key = this.cellKey(ix, iz);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = [];
          this.grid.set(key, bucket);
        }
        bucket.push(c);
      }
    }
  }

  private rebuildGrid(): void {
    this.grid.clear();
    for (const c of this.colliders) {
      this.indexCollider(c);
    }
  }

  public clearDynamicBarnColliders(): void {
    for (let i = this.colliders.length - 1; i >= 0; i--) {
      if (this.colliders[i].tag === 'barn_dynamic') {
        this.colliders.splice(i, 1);
      }
    }
    this.barnInteriorZone = null;
    this.barnHideZone = null;
    this.rebuildGrid();
  }

  public addObb(params: {
    cx: number;
    cz: number;
    hx: number;
    hz: number;
    minY: number;
    maxY: number;
    rotationY?: number;
    category: ColliderCategory;
    tag?: 'static' | 'barn_dynamic';
    blocksDuck?: boolean;
    blocksHunters?: boolean;
    blocksVision?: boolean;
    blocksCorks?: boolean;
    blocksCamera?: boolean;
  }): ObbCollider {
    const rot = params.rotationY ?? 0;
    const isSoft = params.category === 'soft_cover';
    const isLow = params.category === 'low_obstacle';
    const isHunterOnly = params.category === 'barn_hunter_blocker';
    const col: ObbCollider = {
      kind: 'obb',
      id: `obb_${this.nextId++}`,
      tag: params.tag ?? 'static',
      category: params.category,
      cx: params.cx,
      cz: params.cz,
      hx: params.hx,
      hz: params.hz,
      minY: params.minY,
      maxY: params.maxY,
      rotationY: rot,
      cos: Math.cos(rot),
      sin: Math.sin(rot),
      blocksDuck: params.blocksDuck ?? (!isSoft && !isHunterOnly),
      blocksHunters: params.blocksHunters ?? !isSoft,
      blocksVision: params.blocksVision ?? (!isLow && !isHunterOnly),
      blocksCorks: params.blocksCorks ?? (!isSoft && !isHunterOnly),
      blocksCamera: params.blocksCamera ?? (!isSoft && !isLow && !isHunterOnly),
    };
    this.colliders.push(col);
    this.indexCollider(col);
    return col;
  }

  public addCylinder(params: {
    cx: number;
    cz: number;
    radius: number;
    minY: number;
    maxY: number;
    category: ColliderCategory;
    tag?: 'static' | 'barn_dynamic';
    blocksDuck?: boolean;
    blocksHunters?: boolean;
    blocksVision?: boolean;
    blocksCorks?: boolean;
    blocksCamera?: boolean;
  }): CylinderCollider {
    const isSoft = params.category === 'soft_cover';
    const isLow = params.category === 'low_obstacle';
    const col: CylinderCollider = {
      kind: 'cylinder',
      id: `cyl_${this.nextId++}`,
      tag: params.tag ?? 'static',
      category: params.category,
      cx: params.cx,
      cz: params.cz,
      radius: params.radius,
      minY: params.minY,
      maxY: params.maxY,
      blocksDuck: params.blocksDuck ?? !isSoft,
      blocksHunters: params.blocksHunters ?? !isSoft,
      blocksVision: params.blocksVision ?? !isLow,
      blocksCorks: params.blocksCorks ?? !isSoft,
      blocksCamera: params.blocksCamera ?? (!isSoft && !isLow),
    };
    this.colliders.push(col);
    this.indexCollider(col);
    return col;
  }

  public getAllColliders(): readonly Collider[] {
    return this.colliders;
  }

  private queryAabb(minX: number, maxX: number, minZ: number, maxZ: number): Collider[] {
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const z0 = Math.floor(minZ / this.cellSize);
    const z1 = Math.floor(maxZ / this.cellSize);
    const seen = new Set<string>();
    const out: Collider[] = [];
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const bucket = this.grid.get(this.cellKey(ix, iz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const c = bucket[i];
          if (!seen.has(c.id)) {
            seen.add(c.id);
            out.push(c);
          }
        }
      }
    }
    return out;
  }

  /**
   * Resolves horizontal circle collisions with smooth wall sliding, respecting actor vertical bounds.
   * Flying ducks cleanly clear low obstacles (fences, logs, bushes) while colliding with tall houses & trunks!
   */
  public resolveActorMovement(
    x: number,
    z: number,
    radius: number,
    footY: number,
    topY: number,
    isHunter = false,
  ): MovementResolution {
    let px = x;
    let pz = z;
    let collided = false;
    let pushedOffObstacle = false;

    const candidates = this.queryAabb(px - radius - 2, px + radius + 2, pz - radius - 2, pz + radius + 2);

    // 2 relaxation passes prevent corner jitter/clipping
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (isHunter ? !c.blocksHunters : !c.blocksDuck) continue;
        // Skip if actor is cleanly flying above or completely below this obstacle!
        if (footY >= c.maxY - 0.08 || topY <= c.minY + 0.05) continue;

        if (c.kind === 'cylinder') {
          const dx = px - c.cx;
          const dz = pz - c.cz;
          const distSq = dx * dx + dz * dz;
          const minDist = radius + c.radius;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            const nx = dist > 1e-5 ? dx / dist : 1;
            const nz = dist > 1e-5 ? dz / dist : 0;
            const push = minDist - dist;
            px += nx * push;
            pz += nz * push;
            collided = true;
            if (footY > c.minY + 0.35) pushedOffObstacle = true;
          }
        } else {
          // Transform circle center into OBB local space
          const dx = px - c.cx;
          const dz = pz - c.cz;
          const lx = dx * c.cos - dz * c.sin;
          const lz = dx * c.sin + dz * c.cos;

          const clampedX = clamp(lx, -c.hx, c.hx);
          const clampedZ = clamp(lz, -c.hz, c.hz);
          const diffX = lx - clampedX;
          const diffZ = lz - clampedZ;
          const distSq = diffX * diffX + diffZ * diffZ;

          if (distSq < radius * radius) {
            let pushLX = 0;
            let pushLZ = 0;
            if (distSq > 1e-7) {
              const dist = Math.sqrt(distSq);
              const overlap = radius - dist;
              pushLX = (diffX / dist) * overlap;
              pushLZ = (diffZ / dist) * overlap;
            } else {
              // Center is inside OBB: push out along shallowest axis
              const penX = c.hx - Math.abs(lx) + radius;
              const penZ = c.hz - Math.abs(lz) + radius;
              if (penX < penZ) {
                pushLX = lx >= 0 ? penX : -penX;
              } else {
                pushLZ = lz >= 0 ? penZ : -penZ;
              }
            }
            // Rotate local push back to world space (+rotationY)
            const wx = pushLX * c.cos + pushLZ * c.sin;
            const wz = -pushLX * c.sin + pushLZ * c.cos;
            px += wx;
            pz += wz;
            collided = true;
            if (footY > c.minY + 0.35) pushedOffObstacle = true;
          }
        }
      }
    }

    return { x: px, z: pz, collided, pushedOffObstacle };
  }

  /** Checks if a ground-level point is blocked for hunter navigation */
  public isBlockedForHunter(x: number, z: number, radius: number, terrainY: number): boolean {
    const candidates = this.queryAabb(x - radius - 0.5, x + radius + 0.5, z - radius - 0.5, z + radius + 0.5);
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (!c.blocksHunters) continue;
      if (terrainY + 1.6 <= c.minY || terrainY + 0.1 >= c.maxY) continue;
      if (c.kind === 'cylinder') {
        const d = Math.hypot(x - c.cx, z - c.cz);
        if (d < radius + c.radius) return true;
      } else {
        const dx = x - c.cx;
        const dz = z - c.cz;
        const lx = dx * c.cos - dz * c.sin;
        const lz = dx * c.sin + dz * c.cos;
        const cx = clamp(lx, -c.hx, c.hx);
        const cz = clamp(lz, -c.hz, c.hz);
        if ((lx - cx) * (lx - cx) + (lz - cz) * (lz - cz) < radius * radius) return true;
      }
    }
    return false;
  }

  /** Returns true if duck is concealed inside a dense bush or tall grass soft-cover patch */
  public isPointInSoftCover(x: number, y: number, z: number): boolean {
    const candidates = this.queryAabb(x - 1, x + 1, z - 1, z + 1);
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.category !== 'soft_cover') continue;
      if (y < c.minY - 0.2 || y > c.maxY) continue;
      if (c.kind === 'cylinder') {
        if (Math.hypot(x - c.cx, z - c.cz) <= c.radius) return true;
      } else {
        const dx = x - c.cx;
        const dz = z - c.cz;
        const lx = dx * c.cos - dz * c.sin;
        const lz = dx * c.sin + dz * c.cos;
        if (Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz) return true;
      }
    }
    return false;
  }

  public isPointInZone(x: number, y: number, z: number, zone: OrientedZone | null): boolean {
    if (!zone) return false;
    if (y < zone.minY || y > zone.maxY) return false;
    const dx = x - zone.cx;
    const dz = z - zone.cz;
    const lx = dx * zone.cos - dz * zone.sin;
    const lz = dx * zone.sin + dz * zone.cos;
    return Math.abs(lx) <= zone.hx && Math.abs(lz) <= zone.hz;
  }

  /** Exact segment vs OBB intersection returning entry fraction t in [0, 1] or null */
  private segmentIntersectsObb(p0: THREE.Vector3, p1: THREE.Vector3, c: ObbCollider): number | null {
    // Transform endpoints into OBB local space
    const dx0 = p0.x - c.cx;
    const dz0 = p0.z - c.cz;
    const x0 = dx0 * c.cos - dz0 * c.sin;
    const z0 = dx0 * c.sin + dz0 * c.cos;
    const y0 = p0.y;

    const dx1 = p1.x - c.cx;
    const dz1 = p1.z - c.cz;
    const x1 = dx1 * c.cos - dz1 * c.sin;
    const z1 = dx1 * c.sin + dz1 * c.cos;
    const y1 = p1.y;

    let tmin = 0;
    let tmax = 1;

    const slab = (s0: number, s1: number, minB: number, maxB: number): boolean => {
      const d = s1 - s0;
      if (Math.abs(d) < 1e-8) {
        return s0 >= minB && s0 <= maxB;
      }
      let t1 = (minB - s0) / d;
      let t2 = (maxB - s0) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      return tmin <= tmax;
    };

    if (!slab(x0, x1, -c.hx, c.hx)) return null;
    if (!slab(y0, y1, c.minY, c.maxY)) return null;
    if (!slab(z0, z1, -c.hz, c.hz)) return null;
    return tmin >= 0 && tmin <= 1 ? tmin : null;
  }

  /** Exact segment vs vertical finite Cylinder intersection returning entry fraction t in [0, 1] or null */
  private segmentIntersectsCylinder(p0: THREE.Vector3, p1: THREE.Vector3, c: CylinderCollider): number | null {
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dz = p1.z - p0.z;
    const ox = p0.x - c.cx;
    const oz = p0.z - c.cz;

    const a = dx * dx + dz * dz;
    const b = 2 * (ox * dx + oz * dz);
    const cc = ox * ox + oz * oz - c.radius * c.radius;

    let tHit: number | null = null;
    if (a < 1e-8) {
      if (cc > 0) return null;
      // Vertical segment inside cylinder footprint
      if (Math.min(p0.y, p1.y) <= c.maxY && Math.max(p0.y, p1.y) >= c.minY) {
        tHit = 0;
      }
    } else {
      const disc = b * b - 4 * a * cc;
      if (disc < 0) return null;
      const sqrtD = Math.sqrt(disc);
      const t0 = (-b - sqrtD) / (2 * a);
      const t1 = (-b + sqrtD) / (2 * a);
      const tEnter = Math.max(0, t0);
      const tExit = Math.min(1, t1);
      if (tEnter > tExit) return null;
      const yEnter = p0.y + dy * tEnter;
      const yExit = p0.y + dy * tExit;
      if (Math.max(yEnter, yExit) < c.minY || Math.min(yEnter, yExit) > c.maxY) return null;
      tHit = tEnter;
    }
    return tHit;
  }

  private raycastByPredicate(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    predicate: (c: Collider) => boolean,
  ): RayHit | null {
    const minX = Math.min(p0.x, p1.x) - 0.5;
    const maxX = Math.max(p0.x, p1.x) + 0.5;
    const minZ = Math.min(p0.z, p1.z) - 0.5;
    const maxZ = Math.max(p0.z, p1.z) + 0.5;
    const candidates = this.queryAabb(minX, maxX, minZ, maxZ);

    let bestT = Infinity;
    let bestCol: Collider | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (!predicate(c)) continue;
      const t = c.kind === 'obb' ? this.segmentIntersectsObb(p0, p1, c) : this.segmentIntersectsCylinder(p0, p1, c);
      if (t !== null && t < bestT) {
        bestT = t;
        bestCol = c;
      }
    }

    if (bestCol === null) return null;
    const point = new THREE.Vector3().lerpVectors(p0, p1, bestT);
    return { t: bestT, point, collider: bestCol };
  }

  /**
   * Authoritative visibility check between hunter eyes and duck center.
   * Respects terrain hills/ridges, solid cover (buildings, haystacks, rocks, walls, trees, barn walls & bales),
   * AND dense bushes/tall grass soft cover (unless duck is flying above them!).
   */
  public hasLineOfSight(
    from: THREE.Vector3,
    to: THREE.Vector3,
    terrain: TerrainSystem,
    duckAltitude: number,
  ): boolean {
    const dist = from.distanceTo(to);
    if (dist < 0.2) return true;

    // 1. Check terrain hills & hollows occlusion along the 3D ray
    const steps = Math.max(4, Math.ceil(dist / 1.4));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const rx = from.x + (to.x - from.x) * t;
      const ry = from.y + (to.y - from.y) * t;
      const rz = from.z + (to.z - from.z) * t;
      const groundH = terrain.getHeight(rx, rz, false);
      if (ry < groundH + 0.12) {
        return false;
      }
    }

    // 2. If duck is on ground inside dense bush/tall grass and hunter isn't right on top of it, duck is concealed!
    if (duckAltitude < 0.65 && dist > 4.2 && this.isPointInSoftCover(to.x, to.y, to.z)) {
      return false;
    }

    // 3. Raycast against solid vision occluders (and soft cover along the line if duck is low)
    const allowSoftCoverOcclude = duckAltitude < 0.65;
    const hit = this.raycastByPredicate(from, to, (c) => {
      if (!c.blocksVision) return false;
      if (c.category === 'soft_cover') return allowSoftCoverOcclude;
      return true;
    });

    return hit === null;
  }

  /** Swept inter-frame collision test for champagne corks against terrain and solid obstacles */
  public sweepCorkSegment(p0: THREE.Vector3, p1: THREE.Vector3, terrain: TerrainSystem): RayHit | null {
    let bestHit = this.raycastByPredicate(p0, p1, (c) => c.blocksCorks);

    // Also test against terrain surface along the segment
    const steps = Math.max(2, Math.ceil(p0.distanceTo(p1) / 0.5));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (bestHit && t >= bestHit.t) break;
      const x = p0.x + (p1.x - p0.x) * t;
      const y = p0.y + (p1.y - p0.y) * t;
      const z = p0.z + (p1.z - p0.z) * t;
      const gh = terrain.getHeight(x, z, true);
      if (y <= gh + 0.05) {
        return {
          t,
          point: new THREE.Vector3(x, gh + 0.05, z),
          collider: null,
        };
      }
    }

    return bestHit;
  }

  /** Camera obstruction raycast: stops camera from clipping through walls, barn, rocks, or hills */
  public raycastCamera(pivot: THREE.Vector3, desiredPos: THREE.Vector3, terrain: TerrainSystem): number {
    let bestT = 1.0;

    const hit = this.raycastByPredicate(pivot, desiredPos, (c) => c.blocksCamera);
    if (hit) {
      bestT = Math.min(bestT, hit.t);
    }

    // Also ensure camera stays cleanly above terrain slope
    const dist = pivot.distanceTo(desiredPos);
    const steps = Math.max(4, Math.ceil(dist / 0.6));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (t >= bestT) break;
      const x = pivot.x + (desiredPos.x - pivot.x) * t;
      const y = pivot.y + (desiredPos.y - pivot.y) * t;
      const z = pivot.z + (desiredPos.z - pivot.z) * t;
      const groundY = terrain.getHeight(x, z, true);
      if (y < groundY + 0.35) {
        bestT = Math.min(bestT, Math.max(0.18, t - 0.08));
        break;
      }
    }

    return bestT;
  }
}
