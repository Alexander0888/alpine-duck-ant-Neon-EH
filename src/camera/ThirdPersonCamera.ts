import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { CollisionWorld } from '../physics/CollisionWorld';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { clamp, damp } from '../utils/math';

export class ThirdPersonCamera {
  public readonly camera: THREE.PerspectiveCamera;
  public yaw = 0; // Camera azimuth around duck; 0 => camera sits South (+Z) looking North (-Z)
  public pitch = 0.21;
  public sensitivity = 1.0;

  private currentDistance = GAME_CONFIG.camera.distance;
  private readonly currentPivot = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();

  private isPointerLocked = false;
  private isDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private enabled = false;
  private menuOrbitAngle = 0.35;

  private readonly domElement: HTMLElement;
  private readonly boundMouseMove: (e: MouseEvent) => void;
  private readonly boundMouseDown: (e: MouseEvent) => void;
  private readonly boundMouseUp: () => void;
  private readonly boundPointerLockChange: () => void;

  constructor(domElement: HTMLElement) {
    this.domElement = domElement;
    this.camera = new THREE.PerspectiveCamera(
      GAME_CONFIG.camera.fov,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.12,
      2400,
    );

    this.boundMouseMove = (e) => this.onMouseMove(e);
    this.boundMouseDown = (e) => this.onMouseDown(e);
    this.boundMouseUp = () => {
      this.isDragging = false;
    };
    this.boundPointerLockChange = () => {
      this.isPointerLocked = document.pointerLockElement === this.domElement;
    };

    window.addEventListener('mousemove', this.boundMouseMove);
    this.domElement.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
  }

  public setEnabled(active: boolean): void {
    this.enabled = active;
    if (!active) {
      this.isDragging = false;
    }
  }

  public requestPointerLock(): void {
    if (!this.domElement.requestPointerLock) return;
    try {
      const p = this.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Graceful fallback: drag-to-orbit works automatically!
        });
      }
    } catch {
      // Ignore browser gesture rejections; fallback mouse drag works cleanly
    }
  }

  public releasePointerLock(): void {
    if (document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  }

  public isLocked(): boolean {
    return this.isPointerLocked;
  }

  public resetBehindDuck(duckPos: THREE.Vector3, duckYaw: number): void {
    // Duck faces +Z at yaw=0, -Z at yaw=PI; camera sits behind duck
    this.yaw = duckYaw - Math.PI;
    this.pitch = 0.21;
    this.currentDistance = GAME_CONFIG.camera.distance;
    this.currentPivot.set(duckPos.x, duckPos.y + 0.65, duckPos.z);
  }

  public handleResize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  private onMouseDown(e: MouseEvent): void {
    if (!this.enabled) return;
    if (e.button === 0 || e.button === 2) {
      this.isDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      // Attempt Pointer Lock on canvas click during active play
      if (!this.isPointerLocked && e.button === 0) {
        this.requestPointerLock();
      }
    }
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.enabled) return;
    let dx = 0;
    let dy = 0;

    if (this.isPointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.isDragging) {
      dx = e.clientX - this.lastMouseX;
      dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else {
      return;
    }

    // Clamp sudden pointer lock spike
    dx = clamp(dx, -120, 120);
    dy = clamp(dy, -120, 120);

    const scale = 0.0026 * this.sensitivity;
    this.yaw -= dx * scale;
    this.pitch = clamp(this.pitch + dy * scale, GAME_CONFIG.camera.minPitch, GAME_CONFIG.camera.maxPitch);
  }

  /**
   * Updates live 3rd-person camera with smooth obstacle collision pull-in, flight framing,
   * and cozy adaptive interior barn framing.
   */
  public updateGameplay(
    dt: number,
    duckPos: THREE.Vector3,
    isFlying: boolean,
    isInsideBarn: boolean,
    terrain: TerrainSystem,
    collision: CollisionWorld,
  ): void {
    const cfg = GAME_CONFIG.camera;
    const pivotHeight = isInsideBarn ? 0.55 : isFlying ? 0.72 : 0.62;
    this.currentPivot.x = damp(this.currentPivot.x, duckPos.x, cfg.followSmooth, dt);
    this.currentPivot.y = damp(this.currentPivot.y, duckPos.y + pivotHeight, cfg.followSmooth, dt);
    this.currentPivot.z = damp(this.currentPivot.z, duckPos.z, cfg.followSmooth, dt);

    const targetBaseDist = isInsideBarn ? cfg.barnDistance : isFlying ? cfg.flightDistance : cfg.distance;
    // Slight elevated view inside barn so player clearly sees duck, entrance, bales, and hide alcove!
    const effectivePitch = isInsideBarn ? clamp(this.pitch, 0.32, 0.92) : this.pitch;

    const cosP = Math.cos(effectivePitch);
    const sinP = Math.sin(effectivePitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    this.desiredPos.set(
      this.currentPivot.x + sinY * cosP * targetBaseDist,
      this.currentPivot.y + sinP * targetBaseDist + (isInsideBarn ? 0.35 : 0.26),
      this.currentPivot.z + cosY * cosP * targetBaseDist,
    );

    // Collision raycast prevents clipping through chalet walls, barn walls, rocks, or hills
    const hitT = collision.raycastCamera(this.currentPivot, this.desiredPos, terrain);
    const safeDist = Math.max(0.85, targetBaseDist * hitT - (hitT < 0.99 ? cfg.collisionPadding : 0));

    // Snap inward immediately on wall occlusion; smoothly relax outward when clear!
    if (safeDist < this.currentDistance) {
      this.currentDistance = damp(this.currentDistance, safeDist, 24.0, dt);
    } else {
      this.currentDistance = damp(this.currentDistance, safeDist, 6.5, dt);
    }

    this.camera.position.set(
      this.currentPivot.x + sinY * cosP * this.currentDistance,
      this.currentPivot.y + sinP * this.currentDistance + (isInsideBarn ? 0.32 : 0.24),
      this.currentPivot.z + cosY * cosP * this.currentDistance,
    );

    // Final terrain floor safety clamp
    const camGround = terrain.getHeight(this.camera.position.x, this.camera.position.z, true);
    if (this.camera.position.y < camGround + 0.38) {
      this.camera.position.y = camGround + 0.38;
    }

    this.lookTarget.set(this.currentPivot.x, this.currentPivot.y + 0.28, this.currentPivot.z);
    this.camera.lookAt(this.lookTarget);
  }

  /** Scenic slow sweeping orbit over the Mallard duck in foreground-right + Alpine village & snow-capped Alps! */
  public updateMenuFlyover(dt: number, duckPos: THREE.Vector3, terrain: TerrainSystem): void {
    this.menuOrbitAngle += dt * 0.12;
    const sway = Math.sin(this.menuOrbitAngle) * 1.15;
    const x = duckPos.x - 1.55 + sway * 0.65;
    const z = duckPos.z + 2.55 + Math.cos(this.menuOrbitAngle) * 0.45;
    const gY = terrain.getHeight(x, z, true);
    const y = Math.max(gY + 0.72, duckPos.y + 0.88 + Math.sin(this.menuOrbitAngle * 0.7) * 0.12);

    this.camera.position.set(x, y, z);
    // Keep the Mallard duck visible in lower-right foreground while framing village chalets, church, snowy Alps & blue sky!
    this.camera.lookAt(duckPos.x - 0.55, duckPos.y + 1.05, duckPos.z - 8.5);
  }

  /** Calm victory camera framing the safe duck nestled behind the hay inside the hidden barn */
  public updateVictoryOrbit(dt: number, duckPos: THREE.Vector3): void {
    this.menuOrbitAngle += dt * 0.25;
    const x = duckPos.x + Math.sin(this.menuOrbitAngle) * 1.65;
    const z = duckPos.z + Math.cos(this.menuOrbitAngle) * 1.65;
    this.camera.position.set(x, duckPos.y + 0.95, z);
    this.camera.lookAt(duckPos.x, duckPos.y + 0.25, duckPos.z);
  }

  public dispose(): void {
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.domElement.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
  }
}
