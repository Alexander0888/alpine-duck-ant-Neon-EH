import * as THREE from 'three';
import { TerrainSystem } from '../terrain/TerrainSystem';

export class StreamSystem {
  public readonly group = new THREE.Group();
  private waterMaterial: THREE.ShaderMaterial | null = null;
  private clouds: Array<{ mesh: THREE.Group; speed: number; baseX: number }> = [];

  constructor() {
    this.group.name = 'StreamAndSkyGroup';
  }

  public buildStream(terrain: TerrainSystem): void {
    const segsX = 160;
    const segsZ = 8;
    const startX = -156;
    const endX = 156;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let ix = 0; ix <= segsX; ix++) {
      const tx = ix / segsX;
      const x = startX + (endX - startX) * tx;
      const cz = terrain.getStreamCenterZ(x);
      const halfW = terrain.getStreamHalfWidth(x) + 0.55;
      const waterY = terrain.getStreamWaterLevel(x);

      for (let iz = 0; iz <= segsZ; iz++) {
        const tz = iz / segsZ;
        const z = cz - halfW + tz * halfW * 2;
        positions.push(x, waterY, z);
        uvs.push(tx * 24, tz);
      }
    }

    const row = segsZ + 1;
    for (let ix = 0; ix < segsX; ix++) {
      for (let iz = 0; iz < segsZ; iz++) {
        const a = ix * row + iz;
        const b = a + 1;
        const c = (ix + 1) * row + iz;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
        uDeepColor: { value: new THREE.Color(0x286a78) },
        uShallowColor: { value: new THREE.Color(0x5ea5a8) },
        uSkyColor: { value: new THREE.Color(0xbce2f7) },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.y += sin(p.x * 1.4 - uTime * 3.1 + p.z * 0.9) * 0.028;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float wave(vec2 p) {
          return sin(p.x * 2.8 + sin(p.y * 2.2) * 0.8) * cos(p.y * 3.4 - p.x * 0.9);
        }

        void main() {
          // Flowing crystal-clear alpine meltwater ripples
          vec2 flow1 = vec2(vUv.x * 2.4 - uTime * 1.15, vUv.y * 5.2);
          vec2 flow2 = vec2(vUv.x * 4.1 - uTime * 1.85, vUv.y * 8.4 + 1.3);
          float r1 = wave(flow1);
          float r2 = wave(flow2) * 0.55;
          float ripple = (r1 + r2) * 0.5;

          // Edge foam & bank fade
          float edgeDist = abs(vUv.y - 0.5) * 2.0;
          float bankAlpha = smoothstep(1.0, 0.74, edgeDist);
          float foam = smoothstep(0.62, 0.88, edgeDist) * smoothstep(0.1, 0.5, ripple) * 0.48;
          float midFoam = smoothstep(0.58, 0.82, ripple) * 0.18;

          vec3 N = normalize(vec3(ripple * 0.16, 1.0, r2 * 0.18));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 96.0) * 0.85;

          vec3 baseCol = mix(uDeepColor, uShallowColor, smoothstep(0.25, 0.82, edgeDist));
          vec3 col = mix(baseCol, uSkyColor, fresnel * 0.55 + 0.12);
          col += vec3(1.0, 0.98, 0.92) * (spec + foam + midFoam);

          gl_FragColor = vec4(col, bankAlpha * (0.76 + fresnel * 0.2));
        }
      `,
    });

    const streamMesh = new THREE.Mesh(geo, this.waterMaterial);
    streamMesh.name = 'AlpineStreamWater';
    streamMesh.renderOrder = 2;
    this.group.add(streamMesh);
  }

  /** Creates a realistic sunny Alpine sky dome + soft drifting cumulus clouds */
  public buildSkyAndClouds(cloudCount: number): void {
    // Clear previous sky/clouds if quality changes
    for (const c of this.clouds) {
      this.group.remove(c.mesh);
    }
    this.clouds = [];

    if (!this.group.getObjectByName('AlpineSkyDome')) {
      const skyGeo = new THREE.SphereGeometry(1650, 32, 20);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
          uZenithColor: { value: new THREE.Color(0x2e72b8) },
          uHorizonColor: { value: new THREE.Color(0xcde5f6) },
          uGroundColor: { value: new THREE.Color(0xaec4d4) },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uSunDir;
          uniform vec3 uZenithColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uGroundColor;
          varying vec3 vDir;
          void main() {
            float h = vDir.y;
            vec3 sky = mix(uHorizonColor, uZenithColor, pow(max(h, 0.0), 0.58));
            if (h < 0.0) {
              sky = mix(uHorizonColor, uGroundColor, min(1.0, -h * 4.0));
            }
            float sunAmt = max(dot(vDir, uSunDir), 0.0);
            sky += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 16.0) * 0.25;
            sky += vec3(1.0, 0.98, 0.92) * pow(sunAmt, 360.0) * 1.1;
            gl_FragColor = vec4(sky, 1.0);
          }
        `,
      });
      const skyDome = new THREE.Mesh(skyGeo, skyMat);
      skyDome.name = 'AlpineSkyDome';
      this.group.add(skyDome);
    }

    // Soft sculpted summer Alpine cumulus clouds drifting lazily high above the snowy peaks
    const puffGeo = new THREE.SphereGeometry(1, 14, 10);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      emissive: 0xe6f0fa,
      emissiveIntensity: 0.34,
      transparent: true,
      opacity: 0.84,
    });

    for (let i = 0; i < cloudCount; i++) {
      const cg = new THREE.Group();
      const angle = (i / cloudCount) * Math.PI * 2 + (i % 3) * 0.21;
      const dist = 320 + ((i * 137) % 680);
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist;
      const cy = 335 + ((i * 53) % 120);

      const puffCount = 5 + (i % 3);
      for (let p = 0; p < puffCount; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        const px = (p - puffCount * 0.5) * 18 + ((p * 17) % 9);
        const py = Math.sin((p / puffCount) * Math.PI) * 8;
        const pz = ((p * 23) % 14) - 7;
        const sx = 20 + ((i + p * 7) % 14);
        const sy = 8 + ((i + p * 3) % 6);
        const sz = 16 + ((i + p * 5) % 12);
        puff.position.set(px, py, pz);
        puff.scale.set(sx, sy, sz);
        cg.add(puff);
      }

      cg.position.set(cx, cy, cz);
      this.group.add(cg);
      this.clouds.push({ mesh: cg, speed: 1.8 + (i % 5) * 0.45, baseX: cx });
    }
  }

  public update(dt: number, elapsed: number): void {
    if (this.waterMaterial) {
      this.waterMaterial.uniforms.uTime.value = elapsed;
    }
    for (const c of this.clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 900) {
        c.mesh.position.x = -900;
      }
    }
  }
}
