import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { type LoadedAssets } from '../core/AssetManager';
import { CollisionWorld } from '../physics/CollisionWorld';
import { DuckController } from '../player/DuckController';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { clamp, dampAngle, wrapAngle } from '../utils/math';
import { CorkSystem } from './CorkSystem';
import { NavigationGrid, type Waypoint2D } from './NavigationGrid';

export type HunterAIState = 'patrol' | 'alert' | 'aim' | 'chase' | 'investigate' | 'search' | 'return';

export interface ThreatIndicatorData {
  active: boolean;
  isAiming: boolean;
  /** Angle relative to camera forward direction in radians (0 = ahead, +PI/2 = right, -PI/2 = left, PI = behind) */
  relativeAngle: number;
  distance: number;
}

export interface HunterSoundCallbacks {
  onAlert?: (pos: THREE.Vector3) => void;
  onTelegraph?: (pos: THREE.Vector3) => void;
  onCorkPop?: (pos: THREE.Vector3) => void;
  onFootstep?: (pos: THREE.Vector3, running: boolean) => void;
}

interface HunterPalette {
  jacket: number;
  trousers: number;
  hat: number;
  hair: number;
  skin: number;
}

export interface HunterAgent {
  id: number;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<'idle' | 'patrol' | 'chase' | 'aim' | 'shoot' | 'search', THREE.AnimationAction>;
  currentAnim: 'idle' | 'patrol' | 'chase' | 'aim' | 'shoot' | 'search';
  state: HunterAIState;
  position: THREE.Vector3;
  yaw: number;
  patrolRoute: Waypoint2D[];
  patrolIndex: number;
  patrolPauseTimer: number;
  path: Waypoint2D[];
  pathIndex: number;
  repathTimer: number;
  lastKnownPos: THREE.Vector3;
  hasSeenDuckThisFrame: boolean;
  stateTimer: number;
  fireCooldown: number;
  shootAnimTimer: number;
  stepAccum: number;
  stuckTimer: number;
  lastProgressPos: THREE.Vector3;
  barnDoorCampTimer: number;
}

const HUNTER_PALETTES: HunterPalette[] = [
  { jacket: 0x3b5436, trousers: 0x483f35, hat: 0x2f3e29, hair: 0x4a3322, skin: 0xdda885 }, // Classic Loden Green
  { jacket: 0x6b4b34, trousers: 0x3d3b38, hat: 0x563d2b, hair: 0x2b241e, skin: 0xd49c78 }, // Warm Alpine Tweed
  { jacket: 0x3f4d5c, trousers: 0x4b443b, hat: 0x343f4a, hair: 0x765c42, skin: 0xe2b290 }, // Slate Mountain Wool
  { jacket: 0x764532, trousers: 0x3e3a32, hat: 0x4e3528, hair: 0x5c3e26, skin: 0xd8a07e }, // Autumn Rust Coat
  { jacket: 0x4d5438, trousers: 0x3a3730, hat: 0x3e442f, hair: 0x6c665f, skin: 0xdba786 }, // Olive Alpine Ranger
  { jacket: 0x4a3d39, trousers: 0x4a453c, hat: 0x3b312d, hair: 0x38281d, skin: 0xd39874 }, // Dark Walnut Field Coat
];

/** 6 geographically distributed patrol routes across all districts — leaving generous safe zone near start (0, 118)! */
const PATROL_ROUTES: Waypoint2D[][] = [
  // 1. Central Village Square & Church Lanes
  [
    { x: -10, z: 12 },
    { x: 10, z: 14 },
    { x: 14, z: -8 },
    { x: -2, z: -32 },
    { x: -16, z: -12 },
  ],
  // 2. South-Central Approach (stays North of z=54 => >= 64m from start clearing!)
  [
    { x: -26, z: 54 },
    { x: 2, z: 52 },
    { x: 28, z: 54 },
    { x: 26, z: 32 },
    { x: -24, z: 36 },
  ],
  // 3. West Farm Pastures & Road Loop
  [
    { x: -58, z: 24 },
    { x: -78, z: 24 },
    { x: -72, z: 58 },
    { x: -46, z: 42 },
    { x: -52, z: 4 },
  ],
  // 4. East Forest Trails
  [
    { x: 56, z: 20 },
    { x: 84, z: 24 },
    { x: 82, z: -18 },
    { x: 58, z: -22 },
    { x: 56, z: 48 },
  ],
  // 5. Northern Foothills & Mountain Farmstead
  [
    { x: -20, z: -76 },
    { x: -16, z: -104 },
    { x: 18, z: -104 },
    { x: 46, z: -96 },
    { x: 16, z: -72 },
  ],
  // 6. North-West Pastures & Farmyards
  [
    { x: -80, z: -18 },
    { x: -86, z: -50 },
    { x: -66, z: -86 },
    { x: -42, z: -96 },
    { x: -52, z: -56 },
  ],
];

export class HunterSystem {
  public readonly group = new THREE.Group();
  public readonly hunters: HunterAgent[] = [];
  private soundCallbacks: HunterSoundCallbacks = {};

  private readonly tmpEye = new THREE.Vector3();
  private readonly tmpDuck = new THREE.Vector3();
  private readonly tmpMuzzle = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();

  constructor() {
    this.group.name = 'AlpineHunters';
  }

  public setSoundCallbacks(cb: HunterSoundCallbacks): void {
    this.soundCallbacks = cb;
  }

  public spawnHunters(assets: LoadedAssets, terrain: TerrainSystem): void {
    // Clear any existing hunters cleanly on rebuild
    for (const h of this.hunters) {
      this.group.remove(h.root);
    }
    this.hunters.length = 0;

    const count = Math.min(GAME_CONFIG.hunters.count, PATROL_ROUTES.length);

    for (let i = 0; i < count; i++) {
      const route = PATROL_ROUTES[i];
      const palette = HUNTER_PALETTES[i % HUNTER_PALETTES.length];
      const model = assets.models.hunter.scene.clone(true);

      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (!mat) return;
          const cloned = mat.clone();
          if (mat.name === 'HunterJacketMat') cloned.color.setHex(palette.jacket);
          else if (mat.name === 'HunterTrousersMat') cloned.color.setHex(palette.trousers);
          else if (mat.name === 'HunterHatMat') cloned.color.setHex(palette.hat);
          else if (mat.name === 'HunterHairMat') cloned.color.setHex(palette.hair);
          else if (mat.name === 'HunterSkinMat') cloned.color.setHex(palette.skin);
          mesh.material = cloned;
        }
      });

      const mixer = new THREE.AnimationMixer(model);
      const getClip = (name: string) =>
        assets.models.hunter.animations.find((c) => c.name === name) ?? assets.models.hunter.animations[0];

      const actions: HunterAgent['actions'] = {
        idle: mixer.clipAction(getClip('idle')),
        patrol: mixer.clipAction(getClip('patrol')),
        chase: mixer.clipAction(getClip('chase')),
        aim: mixer.clipAction(getClip('aim')),
        shoot: mixer.clipAction(getClip('shoot')),
        search: mixer.clipAction(getClip('search')),
      };
      actions.shoot.setLoop(THREE.LoopOnce, 1);
      actions.shoot.clampWhenFinished = true;
      actions.aim.setLoop(THREE.LoopOnce, 1);
      actions.aim.clampWhenFinished = true;
      actions.patrol.play();

      const startPt = route[0];
      const y = terrain.getHeight(startPt.x, startPt.z, true);
      model.position.set(startPt.x, y, startPt.z);
      this.group.add(model);

      this.hunters.push({
        id: i,
        root: model,
        mixer,
        actions,
        currentAnim: 'patrol',
        state: 'patrol',
        position: new THREE.Vector3(startPt.x, y, startPt.z),
        yaw: 0,
        patrolRoute: route,
        patrolIndex: 1 % route.length,
        patrolPauseTimer: 0,
        path: [],
        pathIndex: 0,
        repathTimer: 0,
        lastKnownPos: new THREE.Vector3(startPt.x, y, startPt.z),
        hasSeenDuckThisFrame: false,
        stateTimer: 0,
        fireCooldown: 1.0,
        shootAnimTimer: 0,
        stepAccum: 0,
        stuckTimer: 0,
        lastProgressPos: new THREE.Vector3(startPt.x, y, startPt.z),
        barnDoorCampTimer: 0,
      });
    }
  }

  public resetAll(terrain: TerrainSystem): void {
    for (let i = 0; i < this.hunters.length; i++) {
      const h = this.hunters[i];
      const startPt = h.patrolRoute[0];
      const y = terrain.getHeight(startPt.x, startPt.z, true);
      h.position.set(startPt.x, y, startPt.z);
      h.lastKnownPos.copy(h.position);
      h.lastProgressPos.copy(h.position);
      h.patrolIndex = 1 % h.patrolRoute.length;
      h.patrolPauseTimer = 0.5 + i * 0.35;
      h.path = [];
      h.pathIndex = 0;
      h.repathTimer = 0;
      h.state = 'patrol';
      h.stateTimer = 0;
      h.fireCooldown = 1.2;
      h.shootAnimTimer = 0;
      h.hasSeenDuckThisFrame = false;
      h.stuckTimer = 0;
      h.barnDoorCampTimer = 0;
      h.root.position.copy(h.position);
      this.switchAnim(h, 'patrol', 0.05);
    }
  }

  public isAnyHunterPursuing(): boolean {
    return this.hunters.some((h) => h.state === 'chase' || h.state === 'aim' || h.state === 'alert');
  }

  public isDuckVisibleToAnyHunter(): boolean {
    return this.hunters.some((h) => h.hasSeenDuckThisFrame);
  }

  public getPrimaryThreatIndicator(duckPos: THREE.Vector3, cameraYaw: number): ThreatIndicatorData {
    let best: HunterAgent | null = null;
    let bestScore = Infinity;

    for (const h of this.hunters) {
      if (h.state !== 'alert' && h.state !== 'aim' && h.state !== 'chase') continue;
      const dist = h.position.distanceTo(duckPos);
      // Prioritize aiming hunters strongly so the player gets crisp telegraph direction!
      const score = h.state === 'aim' ? dist * 0.35 : dist;
      if (score < bestScore) {
        bestScore = score;
        best = h;
      }
    }

    if (!best) {
      return { active: false, isAiming: false, relativeAngle: 0, distance: 999 };
    }

    const dx = best.position.x - duckPos.x;
    const dz = best.position.z - duckPos.z;
    // Camera forward vector is (-sin(cameraYaw), -cos(cameraYaw))
    const worldAngleToHunter = Math.atan2(dx, dz);
    const camForwardAngle = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
    const relativeAngle = wrapAngle(worldAngleToHunter - camForwardAngle);

    return {
      active: true,
      isAiming: best.state === 'aim',
      relativeAngle,
      distance: best.position.distanceTo(duckPos),
    };
  }

  public update(
    dt: number,
    duck: DuckController,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    navGrid: NavigationGrid,
    corks: CorkSystem,
    peacefulMode = false,
  ): void {
    const cfg = GAME_CONFIG.hunters;
    const duckCenter = duck.getCenterWorldPos(this.tmpDuck);

    for (let i = 0; i < this.hunters.length; i++) {
      const h = this.hunters[i];
      if (h.fireCooldown > 0) h.fireCooldown = Math.max(0, h.fireCooldown - dt);
      if (h.shootAnimTimer > 0) h.shootAnimTimer = Math.max(0, h.shootAnimTimer - dt);
      if (h.repathTimer > 0) h.repathTimer = Math.max(0, h.repathTimer - dt);

      // 1. Authoritative Vision & Stealth Detection Check (Section 14)
      h.hasSeenDuckThisFrame = peacefulMode
        ? false
        : this.canHunterSeeDuck(h, duck, duckCenter, terrain, collision);

      if (h.hasSeenDuckThisFrame) {
        h.lastKnownPos.copy(duck.position);
      }

      // Prevent any hunter from camping outside the target barn doorway forever
      const nearBarnDoor = collision.barnDoorWorldPos.lengthSq() > 0 && h.position.distanceTo(collision.barnDoorWorldPos) < 7.0;
      if (nearBarnDoor && !h.hasSeenDuckThisFrame) {
        h.barnDoorCampTimer += dt;
        if (h.barnDoorCampTimer > 5.0 && (h.state === 'search' || h.state === 'investigate')) {
          h.state = 'return';
          h.path = [];
          h.barnDoorCampTimer = 0;
        }
      } else {
        h.barnDoorCampTimer = 0;
      }

      // 2. 7-State Hunter Finite State Machine
      switch (h.state) {
        case 'patrol': {
          if (h.hasSeenDuckThisFrame) {
            h.state = 'alert';
            h.stateTimer = cfg.alertDuration;
            this.soundCallbacks.onAlert?.(h.position);
            this.switchAnim(h, 'idle', 0.12);
            break;
          }

          if (h.patrolPauseTimer > 0) {
            h.patrolPauseTimer -= dt;
            this.switchAnim(h, 'idle', 0.2);
          } else {
            const wp = h.patrolRoute[h.patrolIndex];
            const arrived = this.followTarget(h, wp.x, wp.z, cfg.patrolSpeed, dt, terrain, collision, navGrid, false);
            this.switchAnim(h, 'patrol', 0.2);
            if (arrived) {
              h.patrolIndex = (h.patrolIndex + 1) % h.patrolRoute.length;
              h.patrolPauseTimer = 1.2 + ((h.id * 17 + h.patrolIndex * 7) % 10) * 0.25;
              h.path = [];
            }
          }
          break;
        }

        case 'alert': {
          // Turn sharply toward spotted duck before starting chase!
          const desiredYaw = Math.atan2(h.lastKnownPos.x - h.position.x, h.lastKnownPos.z - h.position.z);
          h.yaw = dampAngle(h.yaw, desiredYaw, 10, dt);
          h.stateTimer -= dt;
          if (h.stateTimer <= 0) {
            h.state = h.hasSeenDuckThisFrame ? 'chase' : 'investigate';
            h.path = [];
            h.repathTimer = 0;
          }
          break;
        }

        case 'chase': {
          if (!h.hasSeenDuckThisFrame) {
            // Duck broke line of sight! Hunter stops tracking real position and moves to last known spot!
            h.state = 'investigate';
            h.path = [];
            h.repathTimer = 0;
            break;
          }

          const distToDuck = h.position.distanceTo(duck.position);
          // Telegraph and shoot a champagne cork when in range & cooldown ready!
          if (h.fireCooldown <= 0 && distToDuck <= GAME_CONFIG.corks.maxDistance - 3.5 && distToDuck >= 2.2) {
            h.state = 'aim';
            h.stateTimer = GAME_CONFIG.corks.telegraphDuration;
            this.switchAnim(h, 'aim', 0.1);
            this.soundCallbacks.onTelegraph?.(h.position);
            break;
          }

          // Don't hug right on top of the duck or walk into the barn
          if (distToDuck > 3.6 && !duck.isInsideBarn) {
            this.followTarget(h, h.lastKnownPos.x, h.lastKnownPos.z, cfg.chaseSpeed, dt, terrain, collision, navGrid, true);
            this.switchAnim(h, h.shootAnimTimer > 0 ? 'shoot' : 'chase', 0.15);
          } else {
            const desiredYaw = Math.atan2(duck.position.x - h.position.x, duck.position.z - h.position.z);
            h.yaw = dampAngle(h.yaw, desiredYaw, 9, dt);
            this.switchAnim(h, h.shootAnimTimer > 0 ? 'shoot' : 'idle', 0.15);
          }
          break;
        }

        case 'aim': {
          // Visible 0.8s telegraph raising champagne bottle launcher!
          const targetPt = h.hasSeenDuckThisFrame ? duck.position : h.lastKnownPos;
          const desiredYaw = Math.atan2(targetPt.x - h.position.x, targetPt.z - h.position.z);
          h.yaw = dampAngle(h.yaw, desiredYaw, 10, dt);
          h.stateTimer -= dt;

          if (h.stateTimer <= 0) {
            if (h.hasSeenDuckThisFrame) {
              // Launch straight-flying champagne cork from launcher muzzle toward duck's current center!
              this.tmpMuzzle.set(
                h.position.x + Math.sin(h.yaw) * 0.65 + Math.cos(h.yaw) * 0.24,
                h.position.y + 1.38,
                h.position.z + Math.cos(h.yaw) * 0.65 - Math.sin(h.yaw) * 0.24,
              );
              corks.spawnCork(this.tmpMuzzle, duckCenter);
              this.soundCallbacks.onCorkPop?.(this.tmpMuzzle);
              h.fireCooldown = GAME_CONFIG.corks.fireInterval;
              h.shootAnimTimer = 0.4;
              this.switchAnim(h, 'shoot', 0.06);
              h.state = 'chase';
            } else {
              // Duck successfully slipped behind cover during the telegraph!
              h.state = 'investigate';
              h.path = [];
              h.repathTimer = 0;
            }
          }
          break;
        }

        case 'investigate': {
          if (h.hasSeenDuckThisFrame) {
            h.state = 'chase';
            h.path = [];
            break;
          }
          const arrived = this.followTarget(
            h,
            h.lastKnownPos.x,
            h.lastKnownPos.z,
            cfg.chaseSpeed * 0.82,
            dt,
            terrain,
            collision,
            navGrid,
            true,
          );
          this.switchAnim(h, 'patrol', 0.16);
          if (arrived || h.stuckTimer > 2.2) {
            h.state = 'search';
            h.stateTimer = cfg.searchDuration;
            h.stuckTimer = 0;
            this.switchAnim(h, 'search', 0.2);
          }
          break;
        }

        case 'search': {
          if (h.hasSeenDuckThisFrame) {
            h.state = 'chase';
            h.path = [];
            break;
          }
          // Scan left and right smoothly while searching last known area for 6-8 seconds
          h.yaw += Math.sin(h.stateTimer * 1.45) * dt * 1.1;
          h.stateTimer -= dt;
          this.switchAnim(h, 'search', 0.2);
          if (h.stateTimer <= 0) {
            h.state = 'return';
            h.path = [];
            h.repathTimer = 0;
          }
          break;
        }

        case 'return': {
          if (h.hasSeenDuckThisFrame) {
            h.state = 'alert';
            h.stateTimer = cfg.alertDuration;
            this.soundCallbacks.onAlert?.(h.position);
            break;
          }
          const wp = h.patrolRoute[h.patrolIndex];
          const arrived = this.followTarget(h, wp.x, wp.z, cfg.patrolSpeed * 1.12, dt, terrain, collision, navGrid, false);
          this.switchAnim(h, 'patrol', 0.2);
          if (arrived) {
            h.state = 'patrol';
            h.path = [];
          }
          break;
        }
      }

      // 3. Soft separation between hunters so they never stack into one spot
      for (let j = i + 1; j < this.hunters.length; j++) {
        const other = this.hunters[j];
        const dx = h.position.x - other.position.x;
        const dz = h.position.z - other.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 2.1) {
          const push = (2.1 - d) * 0.5 * dt * 2.5;
          h.position.x += (dx / d) * push;
          h.position.z += (dz / d) * push;
          other.position.x -= (dx / d) * push;
          other.position.z -= (dz / d) * push;
        }
      }

      h.position.y = terrain.getHeight(h.position.x, h.position.z, true);
      h.root.position.copy(h.position);
      h.root.rotation.y = h.yaw;
      h.mixer.update(dt);
    }
  }

  private canHunterSeeDuck(
    h: HunterAgent,
    duck: DuckController,
    duckCenter: THREE.Vector3,
    terrain: TerrainSystem,
    collision: CollisionWorld,
  ): boolean {
    const cfg = GAME_CONFIG.hunters;
    const dx = duckCenter.x - h.position.x;
    const dz = duckCenter.z - h.position.z;
    const dist = Math.hypot(dx, dz);

    // Flying in open sky makes the duck slightly more noticeable from afar (Section 14)
    const maxRange = duck.altitude > 1.2 ? cfg.detectionRange * 1.18 : cfg.detectionRange;
    if (dist > maxRange) return false;

    // Field of view cone check (110 degrees, or close proximity awareness when duck runs/flies within 5.5m)
    const duckNoisyClose = dist < cfg.hearingRadius && (duck.isFlying || Math.hypot(duck.velocity.x, duck.velocity.z) > 2.2);
    if (!duckNoisyClose) {
      this.tmpFwd.set(Math.sin(h.yaw), 0, Math.cos(h.yaw));
      const invD = 1 / Math.max(0.001, dist);
      const dot = (dx * invD) * this.tmpFwd.x + (dz * invD) * this.tmpFwd.z;
      const halfFovRad = ((cfg.fovDegrees * 0.5) * Math.PI) / 180;
      if (dot < Math.cos(halfFovRad)) return false;
    }

    // Exact 3D line-of-sight check respecting terrain hills, buildings, haystacks, rocks, walls, trees, bushes, barn walls!
    this.tmpEye.set(h.position.x, h.position.y + cfg.eyeHeight, h.position.z);
    return collision.hasLineOfSight(this.tmpEye, duckCenter, terrain, duck.altitude);
  }

  private followTarget(
    h: HunterAgent,
    goalX: number,
    goalZ: number,
    speed: number,
    dt: number,
    terrain: TerrainSystem,
    collision: CollisionWorld,
    navGrid: NavigationGrid,
    isUrgent: boolean,
  ): boolean {
    const distToGoal = Math.hypot(goalX - h.position.x, goalZ - h.position.z);
    if (distToGoal < 1.35) {
      return true;
    }

    // Recompute A* path periodically or if path exhausted
    if (h.repathTimer <= 0 || h.path.length === 0 || h.pathIndex >= h.path.length) {
      h.path = navGrid.findPath(h.position.x, h.position.z, goalX, goalZ);
      h.pathIndex = 0;
      h.repathTimer = isUrgent ? 0.55 : 1.5;
      if (h.path.length === 0) {
        return true; // Unreachable (e.g. target inside barn!) -> stop at perimeter & search
      }
    }

    const node = h.path[h.pathIndex];
    const dx = node.x - h.position.x;
    const dz = node.z - h.position.z;
    const distNode = Math.hypot(dx, dz);

    if (distNode < 0.95) {
      h.pathIndex++;
      if (h.pathIndex >= h.path.length) {
        return Math.hypot(goalX - h.position.x, goalZ - h.position.z) < 2.2;
      }
      return false;
    }

    const desiredYaw = Math.atan2(dx, dz);
    h.yaw = dampAngle(h.yaw, desiredYaw, isUrgent ? 9.5 : 6.0, dt);

    const step = Math.min(distNode, speed * dt);
    const nextX = h.position.x + (dx / distNode) * step;
    const nextZ = h.position.z + (dz / distNode) * step;
    const gy = terrain.getHeight(nextX, nextZ, true);

    const res = collision.resolveActorMovement(
      nextX,
      nextZ,
      GAME_CONFIG.hunters.collisionRadius,
      gy,
      gy + 1.75,
      true,
    );

    const moved = Math.hypot(res.x - h.position.x, res.z - h.position.z);
    h.position.x = clamp(res.x, -144, 144);
    h.position.z = clamp(res.z, -144, 144);

    // Stuck detection & smooth recovery
    if (moved < speed * dt * 0.18) {
      h.stuckTimer += dt;
      if (h.stuckTimer > 1.0) {
        h.path = [];
        h.repathTimer = 0;
        // If blocked on patrol, advance to next patrol waypoint so hunter never stalls
        if (h.state === 'patrol' && h.stuckTimer > 2.0) {
          h.patrolIndex = (h.patrolIndex + 1) % h.patrolRoute.length;
          h.stuckTimer = 0;
        }
      }
    } else {
      h.stuckTimer = Math.max(0, h.stuckTimer - dt * 2);
    }

    // Spatial footstep audio ticks
    h.stepAccum += moved;
    const stride = isUrgent ? 1.15 : 0.92;
    if (h.stepAccum >= stride) {
      h.stepAccum -= stride;
      this.soundCallbacks.onFootstep?.(h.position, isUrgent);
    }

    return false;
  }

  private switchAnim(h: HunterAgent, next: HunterAgent['currentAnim'], fade = 0.16): void {
    if (h.currentAnim === next) return;
    const prevAction = h.actions[h.currentAnim];
    const nextAction = h.actions[next];
    nextAction.reset().play();
    prevAction.crossFadeTo(nextAction, fade, false);
    h.currentAnim = next;
  }
}
