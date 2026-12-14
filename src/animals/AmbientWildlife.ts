import * as THREE from 'three';
import { type LoadedAssets } from '../core/AssetManager';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { createSeededRng } from '../utils/math';

interface SoaringBird {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  centerX: number;
  centerZ: number;
  radius: number;
  altitude: number;
  speed: number;
  phase: number;
}

interface Butterfly {
  root: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  homeX: number;
  homeZ: number;
  phase: number;
  speed: number;
}

export class AmbientWildlife {
  public readonly group = new THREE.Group();
  private readonly birds: SoaringBird[] = [];
  private readonly butterflies: Butterfly[] = [];

  constructor() {
    this.group.name = 'AmbientAlpineWildlife';
  }

  public spawn(assets: LoadedAssets, terrain: TerrainSystem): void {
    const rng = createSeededRng(73311);

    // 10 soaring Alpine birds wheeling smoothly across the sunny valley sky
    for (let i = 0; i < 10; i++) {
      const model = assets.models.bird.scene.clone(true);
      const scale = 0.85 + rng() * 0.65;
      model.scale.setScalar(scale);
      const mixer = new THREE.AnimationMixer(model);
      if (assets.models.bird.animations[0]) {
        const action = mixer.clipAction(assets.models.bird.animations[0]);
        action.timeScale = 0.8 + rng() * 0.5;
        action.play();
      }
      this.group.add(model);

      this.birds.push({
        root: model,
        mixer,
        centerX: -65 + rng() * 130,
        centerZ: -65 + rng() * 145,
        radius: 26 + rng() * 48,
        altitude: 24 + rng() * 26,
        speed: (0.14 + rng() * 0.12) * (i % 2 === 0 ? 1 : -1),
        phase: rng() * Math.PI * 2,
      });
    }

    // 22 delicate meadow butterflies fluttering over wildflowers in the South & West meadows
    const wingGeo = new THREE.PlaneGeometry(0.08, 0.06);
    wingGeo.translate(0.04, 0, 0);
    const colors = [0xf7d854, 0xf8f5eb, 0xee9652, 0x7eb8f0];

    for (let i = 0; i < 22; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
      });
      const bRoot = new THREE.Group();
      const wingL = new THREE.Mesh(wingGeo, mat);
      const wingR = new THREE.Mesh(wingGeo, mat);
      wingR.scale.x = -1;
      bRoot.add(wingL, wingR);

      const hx = -95 + rng() * 175;
      const hz = 20 + rng() * 110;
      const hy = terrain.getHeight(hx, hz, false);
      bRoot.position.set(hx, hy + 0.8, hz);
      this.group.add(bRoot);

      this.butterflies.push({
        root: bRoot,
        wingL,
        wingR,
        homeX: hx,
        homeZ: hz,
        phase: rng() * Math.PI * 2,
        speed: 0.7 + rng() * 0.7,
      });
    }
  }

  public update(dt: number, elapsed: number, terrain: TerrainSystem): void {
    for (const b of this.birds) {
      b.phase += b.speed * dt;
      const x = b.centerX + Math.cos(b.phase) * b.radius;
      const z = b.centerZ + Math.sin(b.phase) * b.radius;
      const y = b.altitude + Math.sin(b.phase * 2.1) * 3.2;
      b.root.position.set(x, y, z);

      // Face tangent direction of circular glide path
      const dir = b.speed >= 0 ? 1 : -1;
      const tx = -Math.sin(b.phase) * dir;
      const tz = Math.cos(b.phase) * dir;
      b.root.rotation.y = Math.atan2(tx, tz);
      b.root.rotation.z = -dir * 0.22;
      b.mixer.update(dt);
    }

    for (const bf of this.butterflies) {
      const t = elapsed * bf.speed + bf.phase;
      const x = bf.homeX + Math.sin(t) * 2.2 + Math.cos(t * 1.7) * 0.9;
      const z = bf.homeZ + Math.cos(t * 0.9) * 2.1;
      const gy = terrain.getHeight(x, z, false);
      const y = gy + 0.65 + Math.sin(t * 3.2) * 0.28;
      bf.root.position.set(x, y, z);
      bf.root.rotation.y = t + Math.PI * 0.5;
      const flap = Math.sin(elapsed * 18 + bf.phase) * 0.95;
      bf.wingL.rotation.z = flap;
      bf.wingR.rotation.z = -flap;
    }
  }
}
