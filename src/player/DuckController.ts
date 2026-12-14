import * as THREE from 'three';
import { type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GAME_CONFIG } from '../config/gameConfig';
import { CollisionWorld } from '../physics/CollisionWorld';
import { TerrainSystem, type SurfaceType } from '../terrain/TerrainSystem';
import { clamp, damp, dampAngle } from '../utils/math';

export interface DuckInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  flyHeld: boolean;
}

export interface DuckAudioCallbacks {
  onFootstep?: (surface: SurfaceType) => void;
  onWingFlap?: () => void;
  onTakeoff?: () => void;
  onLand?: () => void;
  onQuack?: (distressed: boolean) => void;
  onGrassRustle?: () => void;
}

export type DuckAnimName =
  | 'idle'
  | 'idle_look'
  | 'walk'
  | 'run'
  | 'turn_left'
  | 'turn_right'
  | 'wing_spread'
  | 'takeoff'
  | 'fly'
  | 'glide'
  | 'land'
  | 'hit'
  | 'hide';

export class DuckController {
  public readonly root = new THREE.Group();
  public readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private currentAnim: DuckAnimName = 'idle';

  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public yaw = GAME_CONFIG.map.playerStart.yaw;
  public visualRoll = 0;
  public visualPitch = 0;

  // Flight state machine (Section 12)
  public isFlying = false;
  public isDescending = false;
  public flightEnergy = GAME_CONFIG.duck.flightMaxDuration;
  public groundCooldown = GAME_CONFIG.duck.flightRegenDelay;
  public spaceLockedUntilRelease = false;
  public altitude = 0;
  private targetFlightY = 0;

  // Health & hit reaction (Section 16)
  public hearts = GAME_CONFIG.duck.maxHearts;
  public invulnTimer = 0;
  private hitAnimTimer = 0;
  private landAnimTimer = 0;
  private takeoffAnimTimer = 0;
  private idleLookTimer = 4.0;
  private stepAccum = 0;
  private flapAccum = 0;
  private rustleCooldown = 0;
  private prevSoftCover = false;

  // Context & stats
  public isInSoftCover = false;
  public isInsideBarn = false;
  public isInBarnHideZone = false;
  public currentSurface: SurfaceType = 'grass';
  public distanceTraveled = 0;
  public flightCount = 0;
  public hitsTaken = 0;
  public isVictoryCrouched = false;

  private audioCallbacks: DuckAudioCallbacks = {};
  private readonly duckMeshes: THREE.Mesh[] = [];

  constructor(
    duckGltf: GLTF,
    bodyTexture: THREE.Texture,
    wingTexture: THREE.Texture,
  ) {
    this.root.name = 'PlayerDuck';
    this.model = duckGltf.scene.clone(true);

    // Bind our crisp hand-crafted Mallard drake feather textures onto the GLB materials!
    this.model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.duckMeshes.push(mesh);

        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat?.name === 'DuckBodyMat') {
          const cloned = mat.clone();
          cloned.map = bodyTexture;
          cloned.needsUpdate = true;
          mesh.material = cloned;
        } else if (mat?.name === 'DuckWingMat') {
          const cloned = mat.clone();
          cloned.map = wingTexture;
          cloned.needsUpdate = true;
          mesh.material = cloned;
        } else if (mat) {
          mesh.material = mat.clone();
        }
      }
    });

    this.root.add(this.model);

    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of duckGltf.animations) {
      const action = this.mixer.clipAction(clip);
      if (clip.name === 'takeoff' || clip.name === 'land' || clip.name === 'hit' || clip.name === 'wing_spread') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(clip.name, action);
    }

    this.playAnimation('idle', 0);
  }

  public setAudioCallbacks(cb: DuckAudioCallbacks): void {
    this.audioCallbacks = cb;
  }

  public reset(terrain: TerrainSystem): void {
    const { x, z, yaw } = GAME_CONFIG.map.playerStart;
    const groundY = terrain.getHeight(x, z, true);
    this.position.set(x, groundY, z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.visualRoll = 0;
    this.visualPitch = 0;

    this.isFlying = false;
    this.isDescending = false;
    this.flightEnergy = GAME_CONFIG.duck.flightMaxDuration;
    this.groundCooldown = GAME_CONFIG.duck.flightRegenDelay;
    this.spaceLockedUntilRelease = false;
    this.altitude = 0;
    this.targetFlightY = groundY;

    this.hearts = GAME_CONFIG.duck.maxHearts;
    this.invulnTimer = 0;
    this.hitAnimTimer = 0;
    this.landAnimTimer = 0;
    this.takeoffAnimTimer = 0;
    this.isInSoftCover = false;
    this.isInsideBarn = false;
    this.isInBarnHideZone = false;
    this.distanceTraveled = 0;
    this.flightCount = 0;
    this.hitsTaken = 0;
    this.isVictoryCrouched = false;
    this.stepAccum = 0;
    this.flapAccum = 0;

    this.setInvulnVisual(false);
    this.syncTransform();
    this.playAnimation('idle', 0.05);
  }

  public teleportTo(x: number, z: number, terrain: TerrainSystem, yaw?: number): void {
    const gy = terrain.getHeight(x, z, true);
    this.position.set(x, gy, z);
    this.velocity.set(0, 0, 0);
    this.isFlying = false;
    this.isDescending = false;
    this.altitude = 0;
    if (yaw !== undefined) this.yaw = yaw;
    this.syncTransform();
  }

  /**
   * Attempts to apply cork hit damage.
   * Respects 2.0s invulnerability strictly so simultaneous hits never remove multiple hearts!
   */
  public applyHit(knockbackDir?: THREE.Vector3): boolean {
    if (this.invulnTimer > 0 || this.hearts <= 0) {
      return false;
    }
    this.hearts = Math.max(0, this.hearts - 1);
    this.hitsTaken++;
    this.invulnTimer = GAME_CONFIG.duck.invulnerabilityDuration;
    this.hitAnimTimer = 0.45;
    if (knockbackDir) {
      this.velocity.x += knockbackDir.x * 2.4;
      this.velocity.z += knockbackDir.z * 2.4;
    }
    this.playAnimation('hit', 0.05);
    this.audioCallbacks.onQuack?.(true);
    return true;
  }

  public getFlightEnergyRatio(): number {
    return clamp(this.flightEnergy / GAME_CONFIG.duck.flightMaxDuration, 0, 1);
  }

  public isRegeneratingFlight(): boolean {
    return (
      !this.isFlying &&
      !this.isDescending &&
      this.altitude < 0.08 &&
      this.groundCooldown >= GAME_CONFIG.duck.flightRegenDelay &&
      this.flightEnergy < GAME_CONFIG.duck.flightMaxDuration - 0.001
    );
  }

  public isWaitingForRegenDelay(): boolean {
    return (
      !this.isFlying &&
      !this.isDescending &&
      this.altitude < 0.08 &&
      this.groundCooldown < GAME_CONFIG.duck.flightRegenDelay &&
      this.flightEnergy < GAME_CONFIG.duck.flightMaxDuration - 0.001
    );
  }

  public update(
    dt: number,
    input: DuckInputState,
    cameraYaw: number,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    frozenForVictory = false,
  ): void {
    const cfg = GAME_CONFIG.duck;

    // Update invulnerability timer & soft visual blink feedback
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      const blink = this.invulnTimer > 0 && Math.floor(this.invulnTimer * 14) % 2 === 0;
      this.setInvulnVisual(blink);
    } else {
      this.setInvulnVisual(false);
    }

    if (this.hitAnimTimer > 0) this.hitAnimTimer = Math.max(0, this.hitAnimTimer - dt);
    if (this.landAnimTimer > 0) this.landAnimTimer = Math.max(0, this.landAnimTimer - dt);
    if (this.takeoffAnimTimer > 0) this.takeoffAnimTimer = Math.max(0, this.takeoffAnimTimer - dt);
    if (this.rustleCooldown > 0) this.rustleCooldown = Math.max(0, this.rustleCooldown - dt);

    if (frozenForVictory) {
      this.isVictoryCrouched = true;
      this.velocity.multiplyScalar(Math.max(0, 1 - dt * 10));
      this.playAnimation('hide', 0.25);
      this.mixer.update(dt);
      this.syncTransform();
      return;
    }

    // Release lock once Space is released after running empty
    if (!input.flyHeld) {
      this.spaceLockedUntilRelease = false;
    }

    // 1. Flight State Machine (Section 12)
    const groundY = terrain.getHeight(this.position.x, this.position.z, true);
    const wantsFlight = input.flyHeld && !this.spaceLockedUntilRelease && !this.isInsideBarn;

    if (wantsFlight && this.flightEnergy > (this.isFlying ? 0 : 0.05)) {
      if (!this.isFlying) {
        this.isFlying = true;
        this.isDescending = false;
        this.groundCooldown = 0;
        this.takeoffAnimTimer = 0.36;
        this.flightCount++;
        this.audioCallbacks.onTakeoff?.();
      }
      this.flightEnergy = Math.max(0, this.flightEnergy - dt);
      this.groundCooldown = 0;

      // Ceiling is always strictly tied to terrain surface (+3.5m), NEVER stacked onto roofs/objects!
      this.targetFlightY = groundY + cfg.flightHeight;

      if (this.flightEnergy <= 0) {
        this.flightEnergy = 0;
        this.isFlying = false;
        this.isDescending = true;
        this.spaceLockedUntilRelease = true; // Must release Space & re-press next time!
      }
    } else {
      if (this.isFlying) {
        this.isFlying = false;
        this.isDescending = true;
      }
    }

    // 2. Vertical Motion (smooth ascent, terrain-following flight, controlled glide landing)
    if (this.isFlying) {
      const climbRate = this.position.y < this.targetFlightY ? 6.2 : 4.2;
      this.position.y = damp(this.position.y, this.targetFlightY, climbRate, dt);
      this.altitude = Math.max(0, this.position.y - groundY);
    } else if (this.altitude > 0.02 || this.position.y > groundY + 0.02) {
      this.isDescending = true;
      const descentSpeed = 4.6;
      this.position.y = Math.max(groundY, this.position.y - descentSpeed * dt);
      this.altitude = Math.max(0, this.position.y - groundY);

      if (this.altitude <= 0.02) {
        this.position.y = groundY;
        this.altitude = 0;
        this.isDescending = false;
        this.landAnimTimer = 0.34;
        this.audioCallbacks.onLand?.();
      }
    } else {
      // Smoothly grounded on Alpine slopes & bridges
      this.position.y = groundY;
      this.altitude = 0;
      this.isDescending = false;

      // Energy cooldown (2s on ground) -> linear recovery (10s for full 5s tank)
      if (this.flightEnergy < cfg.flightMaxDuration) {
        if (this.groundCooldown < cfg.flightRegenDelay) {
          this.groundCooldown = Math.min(cfg.flightRegenDelay, this.groundCooldown + dt);
        } else {
          const regenRate = cfg.flightMaxDuration / cfg.flightRegenDuration;
          this.flightEnergy = Math.min(cfg.flightMaxDuration, this.flightEnergy + regenRate * dt);
        }
      }
    }

    // 3. Camera-Relative Horizontal Movement (Normalized -> NO diagonal speed bonus!)
    const moveZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    let desiredVx = 0;
    let desiredVz = 0;
    const airborne = this.isFlying || this.altitude > 0.28;
    const maxSpeed = this.isFlying ? cfg.flySpeed : airborne ? cfg.flySpeed * 0.85 : cfg.runSpeed;

    if (moveX !== 0 || moveZ !== 0) {
      const invLen = 1 / Math.hypot(moveX, moveZ);
      const nx = moveX * invLen;
      const nz = moveZ * invLen;

      // Camera looks along (-sin(camYaw), -cos(camYaw)); right is (cos(camYaw), -sin(camYaw))
      const sinY = Math.sin(cameraYaw);
      const cosY = Math.cos(cameraYaw);
      const worldDirX = -sinY * nz + cosY * nx;
      const worldDirZ = -cosY * nz - sinY * nx;

      desiredVx = worldDirX * maxSpeed;
      desiredVz = worldDirZ * maxSpeed;
    }

    const accel = airborne ? cfg.airAcceleration : moveX !== 0 || moveZ !== 0 ? cfg.acceleration : cfg.deceleration;
    this.velocity.x = damp(this.velocity.x, desiredVx, accel * 0.45, dt);
    this.velocity.z = damp(this.velocity.z, desiredVz, accel * 0.45, dt);

    // Clamp max horizontal speed strictly (prevents any overshoot or diagonal boost)
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizSpeed > maxSpeed) {
      const s = maxSpeed / horizSpeed;
      this.velocity.x *= s;
      this.velocity.z *= s;
    }

    const prevX = this.position.x;
    const prevZ = this.position.z;
    let nextX = prevX + this.velocity.x * dt;
    let nextZ = prevZ + this.velocity.z * dt;

    // Keep duck strictly inside playable valley boundary (cannot fly out of map!)
    const limit = GAME_CONFIG.map.halfSize - GAME_CONFIG.map.borderMargin;
    nextX = clamp(nextX, -limit, limit);
    nextZ = clamp(nextZ, -limit, limit);

    // Resolve obstacle collisions using duck's actual vertical elevation
    const footY = this.position.y;
    const topY = this.position.y + cfg.standingHeight;
    const res = collision.resolveActorMovement(nextX, nextZ, cfg.collisionRadius, footY, topY, false);
    this.position.x = res.x;
    this.position.z = res.z;

    // Re-sample ground height at resolved X/Z so duck never sinks into terrain on slopes
    const resolvedGroundY = terrain.getHeight(this.position.x, this.position.z, true);
    if (!this.isFlying && !this.isDescending) {
      this.position.y = resolvedGroundY;
      this.altitude = 0;
    } else if (this.position.y < resolvedGroundY) {
      this.position.y = resolvedGroundY;
      this.altitude = 0;
      this.isDescending = false;
    }

    // Track real traveled distance & smooth heading rotation
    const stepDist = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    this.distanceTraveled += stepDist;
    const actualSpeed = dt > 1e-5 ? stepDist / dt : 0;

    let turnDelta = 0;
    if (horizSpeed > 0.18) {
      const targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
      const prevYaw = this.yaw;
      this.yaw = dampAngle(this.yaw, targetYaw, airborne ? 9.0 : 14.0, dt);
      turnDelta = this.yaw - prevYaw;
      if (turnDelta > Math.PI) turnDelta -= Math.PI * 2;
      if (turnDelta < -Math.PI) turnDelta += Math.PI * 2;
    }

    // Expressive banking roll during turns & slight slope pitch on ground
    const targetRoll = clamp(-turnDelta * 9.5, -0.35, 0.35);
    this.visualRoll = damp(this.visualRoll, targetRoll, 10, dt);
    const targetPitch = this.isFlying ? -0.06 : this.isDescending ? 0.14 : 0;
    this.visualPitch = damp(this.visualPitch, targetPitch, 8, dt);

    // 4. Context detection (surface, soft cover, target barn interior & hide alcove)
    this.currentSurface = terrain.getSurfaceType(this.position.x, this.position.z);
    this.isInSoftCover = this.altitude < 0.65 && collision.isPointInSoftCover(this.position.x, this.position.y + 0.2, this.position.z);
    this.isInsideBarn = collision.isPointInZone(this.position.x, this.position.y + 0.25, this.position.z, collision.barnInteriorZone);
    this.isInBarnHideZone =
      this.altitude < 0.15 &&
      collision.isPointInZone(this.position.x, this.position.y + 0.25, this.position.z, collision.barnHideZone);

    // Rustle audio when entering or moving through dense bushes/tall grass
    if (this.isInSoftCover && (actualSpeed > 0.8 || !this.prevSoftCover) && this.rustleCooldown <= 0) {
      this.audioCallbacks.onGrassRustle?.();
      this.rustleCooldown = 0.65;
    }
    this.prevSoftCover = this.isInSoftCover;

    // 5. Animation state selection & speed-synced playback (zero foot-sliding!)
    this.updateAnimations(dt, actualSpeed, turnDelta);

    // 6. Footstep & Wingbeat Foley triggers
    if (this.isFlying) {
      this.flapAccum += dt;
      if (this.flapAccum >= 0.24) {
        this.flapAccum -= 0.24;
        this.audioCallbacks.onWingFlap?.();
      }
    } else if (!this.isDescending && actualSpeed > 0.6) {
      this.stepAccum += stepDist;
      const strideLen = actualSpeed > 2.8 ? 0.82 : 0.64;
      if (this.stepAccum >= strideLen) {
        this.stepAccum -= strideLen;
        this.audioCallbacks.onFootstep?.(this.currentSurface);
      }
    }

    this.syncTransform();
  }

  private updateAnimations(dt: number, actualSpeed: number, turnDelta: number): void {
    let desired: DuckAnimName = 'idle';
    let timeScale = 1.0;

    if (this.hitAnimTimer > 0) {
      desired = 'hit';
    } else if (this.isFlying) {
      desired = this.takeoffAnimTimer > 0 ? 'takeoff' : 'fly';
      timeScale = 1.15;
    } else if (this.isDescending && this.altitude > 0.18) {
      desired = 'glide';
    } else if (this.landAnimTimer > 0) {
      desired = 'land';
    } else if (this.isInBarnHideZone && actualSpeed < 0.45) {
      desired = 'hide';
    } else if (actualSpeed > 2.4) {
      desired = 'run';
      // Sync stride frequency directly to world velocity so orange webbed feet grip the ground!
      timeScale = clamp(actualSpeed / 3.8, 0.75, 1.55);
    } else if (actualSpeed > 0.25) {
      desired = 'walk';
      timeScale = clamp(actualSpeed / 1.9, 0.55, 1.45);
    } else if (Math.abs(turnDelta) > 0.04) {
      desired = turnDelta > 0 ? 'turn_left' : 'turn_right';
    } else {
      this.idleLookTimer -= dt;
      if (this.idleLookTimer <= 0) {
        desired = 'idle_look';
        if (this.idleLookTimer < -2.9) {
          this.idleLookTimer = 3.5 + Math.random() * 3.5;
        }
      } else {
        desired = 'idle';
      }
    }

    if (desired !== this.currentAnim) {
      const fade = desired === 'hit' || desired === 'takeoff' ? 0.07 : 0.16;
      this.playAnimation(desired, fade);
    }

    const active = this.actions.get(this.currentAnim);
    if (active) {
      active.timeScale = timeScale;
    }
    this.mixer.update(dt);
  }

  public playAnimation(name: DuckAnimName, fadeSeconds = 0.16): void {
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.actions.get(this.currentAnim);
    if (prev && prev !== next) {
      next.reset();
      next.play();
      prev.crossFadeTo(next, fadeSeconds, false);
    } else {
      next.reset();
      next.play();
    }
    this.currentAnim = name;
  }

  private setInvulnVisual(highlight: boolean): void {
    for (let i = 0; i < this.duckMeshes.length; i++) {
      const mat = this.duckMeshes[i].material as THREE.MeshStandardMaterial;
      if (mat && mat.emissive) {
        mat.emissive.setHex(highlight ? 0x552211 : 0x000000);
        mat.emissiveIntensity = highlight ? 0.65 : 0;
      }
    }
  }

  public syncTransform(): void {
    this.root.position.copy(this.position);
    this.root.rotation.set(this.visualPitch, this.yaw, this.visualRoll, 'YXZ');
  }

  public getCenterWorldPos(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(this.position.x, this.position.y + 0.28, this.position.z);
  }
}
