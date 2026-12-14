import * as THREE from 'three';
import { type LoadedAssets } from '../core/AssetManager';
import { CollisionWorld } from '../physics/CollisionWorld';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { createSeededRng, dampAngle } from '../utils/math';

interface CowAgent {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<'idle' | 'walk' | 'graze', THREE.AnimationAction>;
  state: 'idle' | 'walk' | 'graze';
  stateTimer: number;
  homeX: number;
  homeZ: number;
  pastureRadius: number;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  hasBell: boolean;
  bellCooldown: number;
}

export interface CowSoundCallback {
  onCowBell?: (pos: THREE.Vector3) => void;
  onCowMoo?: (pos: THREE.Vector3) => void;
}

export class CowSystem {
  public readonly group = new THREE.Group();
  private readonly cows: CowAgent[] = [];
  private readonly rng = createSeededRng(41109);
  private mooTimer = 14;
  private soundCallbacks: CowSoundCallback = {};

  constructor() {
    this.group.name = 'SwissAlpineCows';
  }

  public setSoundCallbacks(cb: CowSoundCallback): void {
    this.soundCallbacks = cb;
  }

  public spawnHerd(assets: LoadedAssets, terrain: TerrainSystem): void {
    // 4 realistic natural Alpine cattle coats (NEVER green!)
    const coatTextures = [
      assets.textures.cowBrown,
      assets.textures.cowSimmental,
      assets.textures.cowHolstein,
      assets.textures.cowFawn,
    ];

    // 10 cows grazing peacefully across West pastures, NW hills, and SW meadow!
    const pastureSpots: Array<{ x: number; z: number; radius: number; coat: number; hasBell: boolean }> = [
      { x: -94, z: -8, radius: 11, coat: 0, hasBell: true },
      { x: -102, z: -16, radius: 10, coat: 1, hasBell: true },
      { x: -86, z: -18, radius: 10, coat: 2, hasBell: false },
      { x: -98, z: 2, radius: 9, coat: 3, hasBell: true },
      { x: -86, z: 62, radius: 11, coat: 1, hasBell: true },
      { x: -98, z: 66, radius: 10, coat: 0, hasBell: false },
      { x: -72, z: 68, radius: 9, coat: 2, hasBell: true },
      { x: -56, z: -62, radius: 11, coat: 3, hasBell: false },
      { x: -64, z: -78, radius: 10, coat: 1, hasBell: true },
      { x: -38, z: 74, radius: 10, coat: 0, hasBell: false },
    ];

    for (let i = 0; i < pastureSpots.length; i++) {
      const sp = pastureSpots[i];
      const model = assets.models.cow.scene.clone(true);
      const coatTex = coatTextures[sp.coat % coatTextures.length];

      model.traverse((obj) => {
        if (obj.name === 'CowBellGroup') {
          obj.visible = sp.hasBell;
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (mat?.name === 'CowCoatMat') {
            const cloned = mat.clone();
            cloned.map = coatTex;
            cloned.color.setHex(0xffffff);
            cloned.needsUpdate = true;
            mesh.material = cloned;
          }
        }
      });

      const scale = 0.94 + this.rng() * 0.14;
      model.scale.setScalar(scale);

      const y = terrain.getHeight(sp.x, sp.z, false);
      const yaw = this.rng() * Math.PI * 2;
      model.position.set(sp.x, y, sp.z);
      model.rotation.y = yaw;
      this.group.add(model);

      const mixer = new THREE.AnimationMixer(model);
      const idleClip = assets.models.cow.animations.find((c) => c.name === 'idle') ?? assets.models.cow.animations[0];
      const walkClip = assets.models.cow.animations.find((c) => c.name === 'walk') ?? idleClip;
      const grazeClip = assets.models.cow.animations.find((c) => c.name === 'graze') ?? idleClip;

      const actions = {
        idle: mixer.clipAction(idleClip),
        walk: mixer.clipAction(walkClip),
        graze: mixer.clipAction(grazeClip),
      };

      const initialState: 'idle' | 'graze' = i % 2 === 0 ? 'graze' : 'idle';
      actions[initialState].play();
      mixer.setTime(this.rng() * 3.0);

      this.cows.push({
        root: model,
        mixer,
        actions,
        state: initialState,
        stateTimer: 3 + this.rng() * 7,
        homeX: sp.x,
        homeZ: sp.z,
        pastureRadius: sp.radius,
        x: sp.x,
        z: sp.z,
        yaw,
        targetX: sp.x,
        targetZ: sp.z,
        hasBell: sp.hasBell,
        bellCooldown: 4 + this.rng() * 10,
      });
    }
  }

  public getCowPositions(): THREE.Vector3[] {
    return this.cows.map((c) => c.root.position);
  }

  public update(dt: number, terrain: TerrainSystem, collision: CollisionWorld): void {
    const walkSpeed = 0.72;

    this.mooTimer -= dt;
    if (this.mooTimer <= 0 && this.cows.length > 0) {
      this.mooTimer = 18 + this.rng() * 22;
      const chosen = this.cows[Math.floor(this.rng() * this.cows.length)];
      this.soundCallbacks.onCowMoo?.(chosen.root.position);
    }

    for (let i = 0; i < this.cows.length; i++) {
      const cow = this.cows[i];
      cow.stateTimer -= dt;

      if (cow.hasBell) {
        cow.bellCooldown -= dt;
        if (cow.bellCooldown <= 0) {
          cow.bellCooldown = (cow.state === 'walk' ? 3.2 : 8.5) + this.rng() * 6.0;
          this.soundCallbacks.onCowBell?.(cow.root.position);
        }
      }

      if (cow.state === 'walk') {
        const dx = cow.targetX - cow.x;
        const dz = cow.targetZ - cow.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.75 || cow.stateTimer <= 0) {
          this.switchState(cow, this.rng() < 0.65 ? 'graze' : 'idle', 5 + this.rng() * 8);
        } else {
          const desiredYaw = Math.atan2(dx, dz);
          cow.yaw = dampAngle(cow.yaw, desiredYaw, 2.4, dt);
          const nextX = cow.x + Math.sin(cow.yaw) * walkSpeed * dt;
          const nextZ = cow.z + Math.cos(cow.yaw) * walkSpeed * dt;
          const gy = terrain.getHeight(nextX, nextZ, false);
          const res = collision.resolveActorMovement(nextX, nextZ, 0.95, gy, gy + 1.5, true);

          if (res.collided || terrain.isInsideStream(res.x, res.z)) {
            this.switchState(cow, 'graze', 4 + this.rng() * 6);
          } else {
            cow.x = res.x;
            cow.z = res.z;
          }
        }
      } else if (cow.stateTimer <= 0) {
        const r = this.rng();
        if (r < 0.42) {
          const ang = this.rng() * Math.PI * 2;
          const dist = 2.5 + this.rng() * (cow.pastureRadius - 2.5);
          cow.targetX = cow.homeX + Math.cos(ang) * dist;
          cow.targetZ = cow.homeZ + Math.sin(ang) * dist;
          this.switchState(cow, 'walk', 6 + this.rng() * 8);
        } else if (r < 0.78) {
          this.switchState(cow, 'graze', 5 + this.rng() * 8);
        } else {
          this.switchState(cow, 'idle', 3 + this.rng() * 5);
        }
      }

      // Gently separate overlapping cows
      for (let j = i + 1; j < this.cows.length; j++) {
        const other = this.cows[j];
        const dx = cow.x - other.x;
        const dz = cow.z - other.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 2.2) {
          const push = (2.2 - d) * 0.5 * dt * 2;
          cow.x += (dx / d) * push;
          cow.z += (dz / d) * push;
          other.x -= (dx / d) * push;
          other.z -= (dz / d) * push;
        }
      }

      const groundY = terrain.getHeight(cow.x, cow.z, false);
      cow.root.position.set(cow.x, groundY, cow.z);
      cow.root.rotation.y = cow.yaw;
      cow.mixer.update(dt);
    }
  }

  private switchState(cow: CowAgent, next: 'idle' | 'walk' | 'graze', duration: number): void {
    cow.stateTimer = duration;
    if (cow.state === next) return;
    const prevAction = cow.actions[cow.state];
    const nextAction = cow.actions[next];
    nextAction.reset().play();
    prevAction.crossFadeTo(nextAction, 0.45, false);
    cow.state = next;
  }
}
