import { GAME_CONFIG } from '../config/gameConfig';
import { CollisionWorld } from '../physics/CollisionWorld';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { clamp } from '../utils/math';

export interface Waypoint2D {
  x: number;
  z: number;
}

export class NavigationGrid {
  public readonly cellSize = 2.0;
  public readonly halfWorld = GAME_CONFIG.map.halfSize; // 150
  public readonly cols: number;
  public readonly rows: number;
  private readonly blocked: Uint8Array;

  constructor() {
    this.cols = Math.ceil((this.halfWorld * 2) / this.cellSize);
    this.rows = this.cols;
    this.blocked = new Uint8Array(this.cols * this.rows);
  }

  public worldToCell(x: number, z: number): [number, number] {
    const cx = clamp(Math.floor((x + this.halfWorld) / this.cellSize), 0, this.cols - 1);
    const cz = clamp(Math.floor((z + this.halfWorld) / this.cellSize), 0, this.rows - 1);
    return [cx, cz];
  }

  public cellToWorld(cx: number, cz: number): Waypoint2D {
    return {
      x: -this.halfWorld + (cx + 0.5) * this.cellSize,
      z: -this.halfWorld + (cz + 0.5) * this.cellSize,
    };
  }

  private idx(cx: number, cz: number): number {
    return cz * this.cols + cx;
  }

  public isCellBlocked(cx: number, cz: number): boolean {
    if (cx < 0 || cz < 0 || cx >= this.cols || cz >= this.rows) return true;
    return this.blocked[this.idx(cx, cz)] !== 0;
  }

  private evaluateCell(cx: number, cz: number, terrain: TerrainSystem, collision: CollisionWorld): boolean {
    const { x, z } = this.cellToWorld(cx, cz);
    const limit = this.halfWorld - GAME_CONFIG.map.borderMargin - 1.0;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return true;

    const onBridge = terrain.getBridgeDeckHeight(x, z) !== null;
    if (!onBridge && terrain.isInsideStream(x, z)) return true;

    const y = terrain.getHeight(x, z, true);
    if (collision.isBlockedForHunter(x, z, 0.72, y)) return true;

    // Also avoid steep cliffs
    const n = terrain.getNormal(x, z);
    if (!onBridge && n.y < 0.72) return true;

    return false;
  }

  public build(terrain: TerrainSystem, collision: CollisionWorld): void {
    for (let cz = 0; cz < this.rows; cz++) {
      for (let cx = 0; cx < this.cols; cx++) {
        this.blocked[this.idx(cx, cz)] = this.evaluateCell(cx, cz, terrain, collision) ? 1 : 0;
      }
    }
  }

  /** Fast local navgrid refresh when the hidden barn switches to a new spot */
  public rebuildRegion(
    worldX: number,
    worldZ: number,
    radius: number,
    terrain: TerrainSystem,
    collision: CollisionWorld,
  ): void {
    const [x0, z0] = this.worldToCell(worldX - radius, worldZ - radius);
    const [x1, z1] = this.worldToCell(worldX + radius, worldZ + radius);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        this.blocked[this.idx(cx, cz)] = this.evaluateCell(cx, cz, terrain, collision) ? 1 : 0;
      }
    }
  }

  public findNearestWalkableCell(cx: number, cz: number, maxRadius = 8): [number, number] | null {
    if (!this.isCellBlocked(cx, cz)) return [cx, cz];
    for (let r = 1; r <= maxRadius; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.isCellBlocked(nx, nz)) return [nx, nz];
        }
      }
    }
    return null;
  }

  /**
   * Finds a smooth obstacle-avoiding ground path using A* with octile distance & line-of-sight pruning.
   */
  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    maxExpansions = 1800,
  ): Waypoint2D[] {
    const [rawSx, rawSz] = this.worldToCell(startX, startZ);
    const [rawGx, rawGz] = this.worldToCell(goalX, goalZ);

    const startCell = this.findNearestWalkableCell(rawSx, rawSz, 6);
    const goalCell = this.findNearestWalkableCell(rawGx, rawGz, 8);
    if (!startCell || !goalCell) return [];

    const [sx, sz] = startCell;
    const [gx, gz] = goalCell;
    if (sx === gx && sz === gz) {
      return [this.cellToWorld(gx, gz)];
    }

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total);
    gScore.fill(Infinity);
    const parent = new Int32Array(total);
    parent.fill(-1);
    const closed = new Uint8Array(total);

    // Compact binary min-heap on fScore
    const heapNodes: number[] = [];
    const heapF: number[] = [];

    const push = (node: number, f: number) => {
      let i = heapNodes.length;
      heapNodes.push(node);
      heapF.push(f);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= f) break;
        heapNodes[i] = heapNodes[p];
        heapF[i] = heapF[p];
        i = p;
      }
      heapNodes[i] = node;
      heapF[i] = f;
    };

    const pop = (): number => {
      const top = heapNodes[0];
      const lastNode = heapNodes.pop()!;
      const lastF = heapF.pop()!;
      if (heapNodes.length > 0) {
        let i = 0;
        const len = heapNodes.length;
        while (true) {
          const l = i * 2 + 1;
          const r = l + 1;
          let smallest = i;
          if (l < len && heapF[l] < lastF) smallest = l;
          if (r < len && heapF[r] < (smallest === i ? lastF : heapF[smallest])) smallest = r;
          if (smallest === i) break;
          heapNodes[i] = heapNodes[smallest];
          heapF[i] = heapF[smallest];
          i = smallest;
        }
        heapNodes[i] = lastNode;
        heapF[i] = lastF;
      }
      return top;
    };

    const heuristic = (ax: number, az: number): number => {
      const dx = Math.abs(ax - gx);
      const dz = Math.abs(az - gz);
      return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };

    const startIdx = this.idx(sx, sz);
    const goalIdx = this.idx(gx, gz);
    gScore[startIdx] = 0;
    push(startIdx, heuristic(sx, sz));

    const dirs: Array<[number, number, number]> = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];

    let bestFallbackIdx = startIdx;
    let bestFallbackH = heuristic(sx, sz);
    let expansions = 0;
    let found = false;

    while (heapNodes.length > 0 && expansions < maxExpansions) {
      const curr = pop();
      if (closed[curr]) continue;
      closed[curr] = 1;
      expansions++;

      if (curr === goalIdx) {
        found = true;
        break;
      }

      const cx = curr % this.cols;
      const cz = (curr - cx) / this.cols;
      const ch = heuristic(cx, cz);
      if (ch < bestFallbackH) {
        bestFallbackH = ch;
        bestFallbackIdx = curr;
      }

      for (let d = 0; d < dirs.length; d++) {
        const [dx, dz, cost] = dirs[d];
        const nx = cx + dx;
        const nz = cz + dz;
        if (this.isCellBlocked(nx, nz)) continue;
        // Prevent diagonal corner clipping against buildings/fences
        if (dx !== 0 && dz !== 0) {
          if (this.isCellBlocked(cx + dx, cz) || this.isCellBlocked(cx, cz + dz)) continue;
        }
        const nIdx = this.idx(nx, nz);
        if (closed[nIdx]) continue;

        const tentativeG = gScore[curr] + cost;
        if (tentativeG < gScore[nIdx]) {
          gScore[nIdx] = tentativeG;
          parent[nIdx] = curr;
          push(nIdx, tentativeG + heuristic(nx, nz));
        }
      }
    }

    const endIdx = found ? goalIdx : bestFallbackIdx;
    if (endIdx === startIdx) return [];

    // Reconstruct raw grid cells
    const rawCells: Array<[number, number]> = [];
    let cur = endIdx;
    while (cur !== -1 && cur !== startIdx) {
      const cx = cur % this.cols;
      const cz = (cur - cx) / this.cols;
      rawCells.push([cx, cz]);
      cur = parent[cur];
    }
    rawCells.reverse();

    // Smooth path via grid line-of-sight string-pulling so hunters move naturally
    return this.smoothCells(sx, sz, rawCells);
  }

  private hasGridClearLine(ax: number, az: number, bx: number, bz: number): boolean {
    const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2;
    if (steps === 0) return true;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = Math.round(ax + (bx - ax) * t);
      const z = Math.round(az + (bz - az) * t);
      if (this.isCellBlocked(x, z)) return false;
    }
    return true;
  }

  private smoothCells(sx: number, sz: number, cells: Array<[number, number]>): Waypoint2D[] {
    if (cells.length <= 2) {
      return cells.map(([cx, cz]) => this.cellToWorld(cx, cz));
    }

    const smoothed: Waypoint2D[] = [];
    let anchorX = sx;
    let anchorZ = sz;
    let i = 0;

    while (i < cells.length) {
      let furthest = i;
      const limit = Math.min(cells.length - 1, i + 12);
      for (let j = limit; j > i; j--) {
        if (this.hasGridClearLine(anchorX, anchorZ, cells[j][0], cells[j][1])) {
          furthest = j;
          break;
        }
      }
      const [fx, fz] = cells[furthest];
      smoothed.push(this.cellToWorld(fx, fz));
      anchorX = fx;
      anchorZ = fz;
      i = furthest + 1;
    }
    return smoothed;
  }
}
