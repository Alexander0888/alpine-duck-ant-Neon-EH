import path from 'node:path';
import * as THREE from 'three';
import { exportToGlb } from './lib/glb-export.ts';

const MODELS_DIR = path.join(process.cwd(), 'public/assets/models');

interface LoftRing {
  center: [number, number, number];
  rx: number;
  ry: number;
  /** Optional vertical asymmetry (positive = fuller bottom, negative = fuller top) */
  flattenBottom?: number;
  /** Pitch rotation of cross-section ring around X axis in radians */
  pitch?: number;
  v: number;
}

/**
 * Generates a smooth, organically lofted closed/open tubular mesh with clean normals and UVs.
 * u=0 and u=1 lie on the dorsal top (+Y); u=0.5 lies on the ventral belly (-Y).
 */
function createLoftedGeometry(rings: LoftRing[], radialSegs = 24, capStart = true, capEnd = true): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = radialSegs + 1;

  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    const [cx, cy, cz] = ring.center;
    const pitch = ring.pitch ?? 0;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const flat = ring.flattenBottom ?? 0;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2; // 0 = top (+Y), PI/2 = +X, PI = bottom (-Y), 3PI/2 = -X
      const lx = Math.sin(theta) * ring.rx;
      let ly = Math.cos(theta) * ring.ry;
      if (ly < 0 && flat > 0) {
        ly *= 1 - flat * (-ly / Math.max(1e-4, ring.ry));
      }
      const wy = cy + ly * cosP;
      const wz = cz - ly * sinP;
      positions.push(cx + lx, wy, wz);
      uvs.push(u, ring.v);
    }
  }

  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  if (capStart && rings.length > 0) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.center[0], first.center[1], first.center[2]);
    uvs.push(0.5, first.v);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(centerIdx, j, j + 1);
    }
  }

  if (capEnd && rings.length > 0) {
    const last = rings[rings.length - 1];
    const base = (rings.length - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(last.center[0], last.center[1], last.center[2]);
    uvs.push(0.5, last.v);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(centerIdx, base + j + 1, base + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to create quaternion keyframe tracks from Euler angles [x, y, z] in radians.
 */
function eulerTrack(nodeName: string, times: number[], eulers: Array<[number, number, number]>): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [x, y, z] of eulers) {
    e.set(x, y, z, 'XYZ');
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

function posTrack(nodeName: string, times: number[], positions: Array<[number, number, number]>): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const [x, y, z] of positions) values.push(x, y, z);
  return new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values);
}

// ============================================================================
// 1. REALISTIC MALLARD DRAKE DUCK (~0.60m nose-to-tail)
// ============================================================================
async function buildMallardDuckModel(): Promise<void> {
  const root = new THREE.Group();
  root.name = 'DuckRoot';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, 0.21, 0);
  root.add(bodyPivot);

  // Materials (runtime binds high-res feather textures by material name)
  const matBody = new THREE.MeshStandardMaterial({
    name: 'DuckBodyMat',
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
  });
  const matHeadGreen = new THREE.MeshStandardMaterial({
    name: 'DuckHeadMat',
    color: 0x0f5c3a,
    roughness: 0.36,
    metalness: 0.28,
  });
  const matNeckCollar = new THREE.MeshStandardMaterial({
    name: 'DuckCollarMat',
    color: 0xf4f2ec,
    roughness: 0.78,
    metalness: 0.0,
  });
  const matBill = new THREE.MeshStandardMaterial({
    name: 'DuckBillMat',
    color: 0xe6b830,
    roughness: 0.42,
    metalness: 0.05,
  });
  const matBillTip = new THREE.MeshStandardMaterial({
    name: 'DuckBillTipMat',
    color: 0x26221e,
    roughness: 0.35,
    metalness: 0.08,
  });
  const matEye = new THREE.MeshStandardMaterial({
    name: 'DuckEyeMat',
    color: 0x11100e,
    roughness: 0.08,
    metalness: 0.2,
  });
  const matWing = new THREE.MeshStandardMaterial({
    name: 'DuckWingMat',
    color: 0xffffff,
    roughness: 0.66,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const matTail = new THREE.MeshStandardMaterial({
    name: 'DuckTailMat',
    color: 0x222624,
    roughness: 0.68,
    metalness: 0.12,
  });
  const matFoot = new THREE.MeshStandardMaterial({
    name: 'DuckFootMat',
    color: 0xe86c1c,
    roughness: 0.56,
    metalness: 0.02,
  });

  // Sculpted plump organic duck torso (+Z is forward, -Z is tail)
  const torsoGeo = createLoftedGeometry(
    [
      { center: [0, 0.045, -0.22], rx: 0.016, ry: 0.012, v: 0.02 },
      { center: [0, 0.032, -0.17], rx: 0.045, ry: 0.034, flattenBottom: 0.12, v: 0.14 },
      { center: [0, 0.012, -0.10], rx: 0.082, ry: 0.068, flattenBottom: 0.22, v: 0.30 },
      { center: [0, 0.002, -0.02], rx: 0.105, ry: 0.088, flattenBottom: 0.24, v: 0.48 },
      { center: [0, 0.005, 0.06], rx: 0.104, ry: 0.092, flattenBottom: 0.2, v: 0.68 },
      { center: [0, 0.024, 0.13], rx: 0.084, ry: 0.078, flattenBottom: 0.12, v: 0.84 },
      { center: [0, 0.056, 0.172], rx: 0.052, ry: 0.048, v: 0.94 },
      { center: [0, 0.082, 0.184], rx: 0.034, ry: 0.034, v: 1.0 },
    ],
    28,
    true,
    true,
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, matBody);
  torsoMesh.name = 'DuckTorso';
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyPivot.add(torsoMesh);

  // Tail pivot + fan of layered tail feathers + curled drake tail curl
  const tailPivot = new THREE.Group();
  tailPivot.name = 'TailPivot';
  tailPivot.position.set(0, 0.045, -0.205);
  bodyPivot.add(tailPivot);

  const tailGeo = createLoftedGeometry(
    [
      { center: [0, 0.0, 0.01], rx: 0.046, ry: 0.024, v: 0 },
      { center: [0, 0.018, -0.055], rx: 0.044, ry: 0.012, v: 0.5 },
      { center: [0, 0.036, -0.105], rx: 0.018, ry: 0.005, v: 1.0 },
    ],
    16,
  );
  const tailMesh = new THREE.Mesh(tailGeo, matTail);
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);

  // Curled drake sex feathers (classic Mallard male detail!)
  const curlCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.016, -0.02),
    new THREE.Vector3(0, 0.042, -0.068),
    new THREE.Vector3(0, 0.066, -0.06),
    new THREE.Vector3(0, 0.068, -0.032),
  ]);
  const curlGeo = new THREE.TubeGeometry(curlCurve, 14, 0.006, 8, false);
  const curlL = new THREE.Mesh(curlGeo, matTail);
  curlL.position.x = -0.008;
  const curlR = new THREE.Mesh(curlGeo, matTail);
  curlR.position.x = 0.008;
  tailPivot.add(curlL, curlR);

  // Neck & Head pivot
  const neckPivot = new THREE.Group();
  neckPivot.name = 'NeckPivot';
  neckPivot.position.set(0, 0.068, 0.168);
  bodyPivot.add(neckPivot);

  // Crisp white neck ring nestled naturally right around base of green neck
  const collarGeo = new THREE.TorusGeometry(0.036, 0.0085, 10, 22);
  collarGeo.rotateX(Math.PI / 2 - 0.08);
  const collarMesh = new THREE.Mesh(collarGeo, matNeckCollar);
  collarMesh.position.set(0, 0.022, 0.01);
  neckPivot.add(collarMesh);

  // Smooth S-curved iridescent emerald-green Mallard neck
  const neckGeo = createLoftedGeometry(
    [
      { center: [0, 0.015, 0.008], rx: 0.036, ry: 0.037, v: 0 },
      { center: [0, 0.056, 0.012], rx: 0.032, ry: 0.034, v: 0.35 },
      { center: [0, 0.102, 0.006], rx: 0.031, ry: 0.033, v: 0.72 },
      { center: [0, 0.132, 0.012], rx: 0.036, ry: 0.037, v: 1.0 },
    ],
    22,
  );
  const neckMesh = new THREE.Mesh(neckGeo, matHeadGreen);
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 0.145, 0.016);
  neckPivot.add(headPivot);

  // Anatomically sculpted Mallard drake head (rounded crown, fuller cheeks, tapered toward bill)
  const headGeo = createLoftedGeometry(
    [
      { center: [0, 0.002, -0.052], rx: 0.022, ry: 0.022, v: 0 },
      { center: [0, 0.012, -0.026], rx: 0.041, ry: 0.043, v: 0.28 },
      { center: [0, 0.018, 0.004], rx: 0.045, ry: 0.046, v: 0.55 },
      { center: [0, 0.010, 0.032], rx: 0.036, ry: 0.036, v: 0.80 },
      { center: [0, 0.002, 0.050], rx: 0.023, ry: 0.020, v: 1.0 },
    ],
    24,
  );
  const headMesh = new THREE.Mesh(headGeo, matHeadGreen);
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Sculpted flattened spatulate yellow duck bill
  const billGeo = createLoftedGeometry(
    [
      { center: [0, 0.001, 0.044], rx: 0.022, ry: 0.018, flattenBottom: 0.55, v: 0 },
      { center: [0, -0.003, 0.072], rx: 0.022, ry: 0.013, flattenBottom: 0.65, v: 0.35 },
      { center: [0, -0.006, 0.104], rx: 0.024, ry: 0.011, flattenBottom: 0.72, v: 0.78 },
      { center: [0, -0.007, 0.118], rx: 0.016, ry: 0.008, flattenBottom: 0.75, v: 1.0 },
    ],
    20,
  );
  const billMesh = new THREE.Mesh(billGeo, matBill);
  billMesh.castShadow = true;
  headPivot.add(billMesh);

  // Dark bill nail at very tip + subtle nostril notches
  const nailGeo = new THREE.SphereGeometry(0.0085, 10, 8);
  nailGeo.scale(1.1, 0.55, 0.85);
  const nailMesh = new THREE.Mesh(nailGeo, matBillTip);
  nailMesh.position.set(0, -0.006, 0.119);
  headPivot.add(nailMesh);

  // Glossy dark eyes on both sides of head
  const eyeGeo = new THREE.SphereGeometry(0.0082, 12, 10);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, matEye);
    eye.position.set(side * 0.036, 0.022, 0.022);
    headPivot.add(eye);
  }

  // Sculpted airfoil curved feather wings (Inner + Outer segments per side!)
  const buildWingMesh = (side: -1 | 1, innerLen: number, outerLen: number) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'WingL_Shoulder' : 'WingR_Shoulder';
    shoulder.position.set(side * 0.082, 0.056, 0.044);

    // Build curved wing blade with realistic airfoil camber & feather sweep
    const makeSegment = (
      xStart: number,
      xEnd: number,
      uStart: number,
      uEnd: number,
      chordStart: number,
      chordEnd: number,
      thickStart: number,
      thickEnd: number,
      sweepStart: number,
      sweepEnd: number,
    ) => {
      const segsU = 10;
      const segsV = 12;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];

      // Create top and bottom surfaces stitched smoothly at leading & trailing edges
      for (let i = 0; i <= segsU; i++) {
        const t = i / segsU;
        const x = (xStart + (xEnd - xStart) * t) * side;
        const chord = chordStart + (chordEnd - chordStart) * t;
        const thick = thickStart + (thickEnd - thickStart) * t;
        const sweepZ = sweepStart + (sweepEnd - sweepStart) * t;
        const camberY = Math.sin(t * Math.PI) * 0.012;
        const uCoord = uStart + (uEnd - uStart) * t;

        for (let j = 0; j <= segsV; j++) {
          const ang = (j / segsV) * Math.PI * 2; // 0 = leading edge, PI = trailing edge
          const cNorm = 0.5 - 0.5 * Math.cos(ang); // 0..1 from leading to trailing
          const z = sweepZ + 0.045 - cNorm * chord;
          const profileY = Math.sin(ang) * thick * (1 - cNorm * 0.55) + Math.sin(cNorm * Math.PI) * 0.015;
          pos.push(x, camberY + profileY, z);
          uv.push(uCoord, cNorm);
        }
      }

      const row = segsV + 1;
      for (let i = 0; i < segsU; i++) {
        for (let j = 0; j < segsV; j++) {
          const a = i * row + j;
          const b = a + 1;
          const c = (i + 1) * row + j;
          const d = c + 1;
          if (side > 0) {
            idx.push(a, b, c, b, d, c);
          } else {
            idx.push(a, c, b, b, c, d);
          }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, matWing);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const innerMesh = makeSegment(0, innerLen, 0.0, 0.52, 0.165, 0.155, 0.022, 0.014, 0.0, -0.025);
    shoulder.add(innerMesh);

    const outerPivot = new THREE.Group();
    outerPivot.name = side < 0 ? 'WingL_Outer' : 'WingR_Outer';
    outerPivot.position.set(side * innerLen, 0.004, -0.02);
    const outerMesh = makeSegment(0, outerLen, 0.52, 1.0, 0.152, 0.036, 0.013, 0.004, 0.0, -0.07);
    outerPivot.add(outerMesh);
    shoulder.add(outerPivot);

    return shoulder;
  };

  const wingL = buildWingMesh(-1, 0.145, 0.155);
  const wingR = buildWingMesh(1, 0.145, 0.155);
  bodyPivot.add(wingL, wingR);

  // Articulated legs + realistic webbed 3-toe orange feet!
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'LegL_Hip' : 'LegR_Hip';
    hip.position.set(side * 0.056, -0.055, -0.012);

    const upperLegGeo = new THREE.CylinderGeometry(0.016, 0.011, 0.085, 10);
    upperLegGeo.translate(0, -0.042, 0);
    const upperLeg = new THREE.Mesh(upperLegGeo, matFoot);
    upperLeg.castShadow = true;
    hip.add(upperLeg);

    const ankle = new THREE.Group();
    ankle.name = side < 0 ? 'LegL_Ankle' : 'LegR_Ankle';
    ankle.position.set(0, -0.082, 0);
    hip.add(ankle);

    const shinGeo = new THREE.CylinderGeometry(0.010, 0.009, 0.068, 10);
    shinGeo.translate(0, -0.034, 0);
    const shin = new THREE.Mesh(shinGeo, matFoot);
    shin.castShadow = true;
    ankle.add(shin);

    // Webbed foot pivot
    const foot = new THREE.Group();
    foot.name = side < 0 ? 'FootL' : 'FootR';
    foot.position.set(0, -0.068, 0.005);
    ankle.add(foot);

    // Flat webbed duck foot shape
    const webShape = new THREE.Shape();
    webShape.moveTo(0, 0);
    webShape.lineTo(-0.028, 0.062);
    webShape.quadraticCurveTo(-0.014, 0.056, 0, 0.072);
    webShape.quadraticCurveTo(0.014, 0.056, 0.028, 0.062);
    webShape.closePath();
    const webGeo = new THREE.ExtrudeGeometry(webShape, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
    webGeo.rotateX(Math.PI / 2);
    webGeo.translate(0, 0.006, 0);
    const webMesh = new THREE.Mesh(webGeo, matFoot);
    webMesh.castShadow = true;
    foot.add(webMesh);

    return hip;
  };

  bodyPivot.add(buildLeg(-1), buildLeg(1));

  // Folded wing pose constants vs Spread flight wing pose constants
  // Folded: tucked high and sleekly flush along the duck's rounded dorsal flanks!
  const FOLD_L: [number, number, number] = [-0.06, -1.52, 1.48];
  const FOLD_R: [number, number, number] = [-0.06, 1.52, -1.48];
  const FOLD_OUT_L: [number, number, number] = [0.02, -0.18, 0.08];
  const FOLD_OUT_R: [number, number, number] = [0.02, 0.18, -0.08];

  // Build all 13 rich AnimationClips baked directly into mallard_duck.glb!
  const clips: THREE.AnimationClip[] = [];

  // 1. idle — calm breathing & subtle tail/head life
  clips.push(
    new THREE.AnimationClip('idle', 2.4, [
      posTrack('BodyPivot', [0, 1.2, 2.4], [[0, 0.208, 0], [0, 0.214, 0], [0, 0.208, 0]]),
      eulerTrack('BodyPivot', [0, 1.2, 2.4], [[0.02, 0, 0], [-0.01, 0, 0], [0.02, 0, 0]]),
      eulerTrack('NeckPivot', [0, 1.2, 2.4], [[0.03, 0, 0], [-0.02, 0.04, 0], [0.03, 0, 0]]),
      eulerTrack('HeadPivot', [0, 0.8, 1.6, 2.4], [[0, 0, 0], [0.04, 0.12, 0.02], [-0.03, -0.10, -0.02], [0, 0, 0]]),
      eulerTrack('TailPivot', [0, 1.2, 2.4], [[0, 0, 0], [0.06, 0, 0], [0, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 2.4], [FOLD_L, FOLD_L]),
      eulerTrack('WingR_Shoulder', [0, 2.4], [FOLD_R, FOLD_R]),
      eulerTrack('WingL_Outer', [0, 2.4], [FOLD_OUT_L, FOLD_OUT_L]),
      eulerTrack('WingR_Outer', [0, 2.4], [FOLD_OUT_R, FOLD_OUT_R]),
      eulerTrack('LegL_Hip', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
    ]),
  );

  // 2. idle_look — curious alert Alpine look-around
  clips.push(
    new THREE.AnimationClip('idle_look', 3.0, [
      posTrack('BodyPivot', [0, 1.5, 3.0], [[0, 0.21, 0], [0, 0.218, 0], [0, 0.21, 0]]),
      eulerTrack('NeckPivot', [0, 0.75, 1.5, 2.25, 3.0], [
        [0, 0, 0],
        [-0.08, 0.34, 0.04],
        [-0.05, 0.0, 0],
        [-0.08, -0.36, -0.04],
        [0, 0, 0],
      ]),
      eulerTrack('HeadPivot', [0, 0.75, 1.5, 2.25, 3.0], [
        [0, 0, 0],
        [-0.06, 0.42, 0.08],
        [0.05, 0, 0],
        [-0.06, -0.44, -0.08],
        [0, 0, 0],
      ]),
      eulerTrack('TailPivot', [0, 0.3, 0.6, 1.8, 3.0], [[0, 0, 0], [0, 0.22, 0], [0, -0.22, 0], [0, 0, 0], [0, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 3.0], [FOLD_L, FOLD_L]),
      eulerTrack('WingR_Shoulder', [0, 3.0], [FOLD_R, FOLD_R]),
      eulerTrack('WingL_Outer', [0, 3.0], [FOLD_OUT_L, FOLD_OUT_L]),
      eulerTrack('WingR_Outer', [0, 3.0], [FOLD_OUT_R, FOLD_OUT_R]),
    ]),
  );

  // 3. walk — realistic duck waddle with synced leg stride
  clips.push(
    new THREE.AnimationClip('walk', 0.64, [
      posTrack('BodyPivot', [0, 0.16, 0.32, 0.48, 0.64], [
        [0, 0.205, 0],
        [0.008, 0.215, 0],
        [0, 0.205, 0],
        [-0.008, 0.215, 0],
        [0, 0.205, 0],
      ]),
      eulerTrack('BodyPivot', [0, 0.16, 0.32, 0.48, 0.64], [
        [0.05, 0, 0],
        [0.04, 0.04, -0.08],
        [0.05, 0, 0],
        [0.04, -0.04, 0.08],
        [0.05, 0, 0],
      ]),
      eulerTrack('NeckPivot', [0, 0.16, 0.32, 0.48, 0.64], [
        [0.06, 0, 0],
        [-0.04, -0.03, 0.05],
        [0.06, 0, 0],
        [-0.04, 0.03, -0.05],
        [0.06, 0, 0],
      ]),
      eulerTrack('LegL_Hip', [0, 0.16, 0.32, 0.48, 0.64], [[-0.42, 0, 0], [0.05, 0, 0], [0.44, 0, 0], [0.05, 0, 0], [-0.42, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 0.16, 0.32, 0.48, 0.64], [[0.44, 0, 0], [0.05, 0, 0], [-0.42, 0, 0], [0.05, 0, 0], [0.44, 0, 0]]),
      eulerTrack('LegL_Ankle', [0, 0.16, 0.32, 0.48, 0.64], [[0.2, 0, 0], [-0.35, 0, 0], [0.08, 0, 0], [0.3, 0, 0], [0.2, 0, 0]]),
      eulerTrack('LegR_Ankle', [0, 0.16, 0.32, 0.48, 0.64], [[0.08, 0, 0], [0.3, 0, 0], [0.2, 0, 0], [-0.35, 0, 0], [0.08, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.64], [FOLD_L, FOLD_L]),
      eulerTrack('WingR_Shoulder', [0, 0.64], [FOLD_R, FOLD_R]),
      eulerTrack('WingL_Outer', [0, 0.64], [FOLD_OUT_L, FOLD_OUT_L]),
      eulerTrack('WingR_Outer', [0, 0.64], [FOLD_OUT_R, FOLD_OUT_R]),
    ]),
  );

  // 4. run — energetic forward-leaning duck sprint with quick strides & slight wing balance
  clips.push(
    new THREE.AnimationClip('run', 0.36, [
      posTrack('BodyPivot', [0, 0.09, 0.18, 0.27, 0.36], [
        [0, 0.20, 0],
        [0.01, 0.218, 0],
        [0, 0.20, 0],
        [-0.01, 0.218, 0],
        [0, 0.20, 0],
      ]),
      eulerTrack('BodyPivot', [0, 0.09, 0.18, 0.27, 0.36], [
        [0.18, 0, 0],
        [0.16, 0.06, -0.11],
        [0.18, 0, 0],
        [0.16, -0.06, 0.11],
        [0.18, 0, 0],
      ]),
      eulerTrack('NeckPivot', [0, 0.18, 0.36], [[0.14, 0, 0], [0.06, 0, 0], [0.14, 0, 0]]),
      eulerTrack('HeadPivot', [0, 0.18, 0.36], [[-0.22, 0, 0], [-0.14, 0, 0], [-0.22, 0, 0]]),
      eulerTrack('LegL_Hip', [0, 0.09, 0.18, 0.27, 0.36], [[-0.78, 0, 0], [0.1, 0, 0], [0.82, 0, 0], [0.1, 0, 0], [-0.78, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 0.09, 0.18, 0.27, 0.36], [[0.82, 0, 0], [0.1, 0, 0], [-0.78, 0, 0], [0.1, 0, 0], [0.82, 0, 0]]),
      eulerTrack('LegL_Ankle', [0, 0.09, 0.18, 0.27, 0.36], [[0.35, 0, 0], [-0.55, 0, 0], [0.15, 0, 0], [0.45, 0, 0], [0.35, 0, 0]]),
      eulerTrack('LegR_Ankle', [0, 0.09, 0.18, 0.27, 0.36], [[0.15, 0, 0], [0.45, 0, 0], [0.35, 0, 0], [-0.55, 0, 0], [0.15, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.18, 0.36], [[0.08, -1.42, 1.32], [0.1, -1.36, 1.26], [0.08, -1.42, 1.32]]),
      eulerTrack('WingR_Shoulder', [0, 0.18, 0.36], [[0.08, 1.42, -1.32], [0.1, 1.36, -1.26], [0.08, 1.42, -1.32]]),
      eulerTrack('WingL_Outer', [0, 0.36], [FOLD_OUT_L, FOLD_OUT_L]),
      eulerTrack('WingR_Outer', [0, 0.36], [FOLD_OUT_R, FOLD_OUT_R]),
    ]),
  );

  // 5 & 6. turn_left & turn_right
  for (const dir of [-1, 1] as const) {
    clips.push(
      new THREE.AnimationClip(dir < 0 ? 'turn_left' : 'turn_right', 0.4, [
        eulerTrack('BodyPivot', [0, 0.2, 0.4], [[0.08, 0, dir * 0.18], [0.08, 0, dir * 0.22], [0.08, 0, dir * 0.18]]),
        eulerTrack('NeckPivot', [0, 0.2, 0.4], [[0.05, -dir * 0.24, 0], [0.05, -dir * 0.28, 0], [0.05, -dir * 0.24, 0]]),
        eulerTrack('HeadPivot', [0, 0.4], [[0, -dir * 0.22, 0], [0, -dir * 0.22, 0]]),
        eulerTrack('WingL_Shoulder', [0, 0.4], [FOLD_L, FOLD_L]),
        eulerTrack('WingR_Shoulder', [0, 0.4], [FOLD_R, FOLD_R]),
      ]),
    );
  }

  // 7. wing_spread — dramatic opening of full Mallard wings before lift-off
  clips.push(
    new THREE.AnimationClip('wing_spread', 0.35, [
      posTrack('BodyPivot', [0, 0.35], [[0, 0.20, 0], [0, 0.24, 0]]),
      eulerTrack('BodyPivot', [0, 0.35], [[0.06, 0, 0], [-0.22, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.35], [FOLD_L, [0.1, -0.05, -0.25]]),
      eulerTrack('WingR_Shoulder', [0, 0.35], [FOLD_R, [0.1, 0.05, 0.25]]),
      eulerTrack('WingL_Outer', [0, 0.35], [FOLD_OUT_L, [0, 0, 0.08]]),
      eulerTrack('WingR_Outer', [0, 0.35], [FOLD_OUT_R, [0, 0, -0.08]]),
    ]),
  );

  // 8. takeoff — steep upward burst with powerful downstroke & tucking legs
  clips.push(
    new THREE.AnimationClip('takeoff', 0.42, [
      posTrack('BodyPivot', [0, 0.2, 0.42], [[0, 0.22, 0], [0, 0.27, 0], [0, 0.25, 0]]),
      eulerTrack('BodyPivot', [0, 0.2, 0.42], [[-0.26, 0, 0], [-0.34, 0, 0], [-0.18, 0, 0]]),
      eulerTrack('NeckPivot', [0, 0.42], [[0.42, 0, 0], [0.58, 0, 0]]),
      eulerTrack('HeadPivot', [0, 0.42], [[-0.36, 0, 0], [-0.46, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.14, 0.28, 0.42], [
        [0.12, -0.04, -0.78],
        [-0.14, -0.08, 0.72],
        [0.12, -0.04, -0.72],
        [-0.1, -0.06, 0.56],
      ]),
      eulerTrack('WingR_Shoulder', [0, 0.14, 0.28, 0.42], [
        [0.12, 0.04, 0.78],
        [-0.14, 0.08, -0.72],
        [0.12, 0.04, 0.72],
        [-0.1, 0.06, -0.56],
      ]),
      eulerTrack('WingL_Outer', [0, 0.14, 0.28, 0.42], [[0, 0, 0.35], [0, 0, -0.25], [0, 0, 0.32], [0, 0, -0.2]]),
      eulerTrack('WingR_Outer', [0, 0.14, 0.28, 0.42], [[0, 0, -0.35], [0, 0, 0.25], [0, 0, -0.32], [0, 0, 0.2]]),
      eulerTrack('LegL_Hip', [0, 0.42], [[0.4, 0, 0], [1.28, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 0.42], [[0.4, 0, 0], [1.28, 0, 0]]),
    ]),
  );

  // 9. fly — realistic rapid Mallard flight wingbeat cycle (neck outstretched, feet tucked!)
  clips.push(
    new THREE.AnimationClip('fly', 0.32, [
      posTrack('BodyPivot', [0, 0.16, 0.32], [[0, 0.23, 0], [0, 0.26, 0], [0, 0.23, 0]]),
      eulerTrack('BodyPivot', [0, 0.16, 0.32], [[0.04, 0, 0], [-0.04, 0, 0], [0.04, 0, 0]]),
      eulerTrack('NeckPivot', [0, 0.32], [[0.68, 0, 0], [0.68, 0, 0]]),
      eulerTrack('HeadPivot', [0, 0.32], [[-0.58, 0, 0], [-0.58, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.08, 0.16, 0.24, 0.32], [
        [0.08, -0.05, -0.78],
        [-0.08, -0.04, 0.05],
        [-0.14, -0.08, 0.72],
        [0.02, -0.06, -0.15],
        [0.08, -0.05, -0.78],
      ]),
      eulerTrack('WingR_Shoulder', [0, 0.08, 0.16, 0.24, 0.32], [
        [0.08, 0.05, 0.78],
        [-0.08, 0.04, -0.05],
        [-0.14, 0.08, -0.72],
        [0.02, 0.06, 0.15],
        [0.08, 0.05, 0.78],
      ]),
      eulerTrack('WingL_Outer', [0, 0.08, 0.16, 0.24, 0.32], [
        [0, 0, 0.38],
        [0, 0, -0.16],
        [0, 0, -0.28],
        [0, 0, 0.44],
        [0, 0, 0.38],
      ]),
      eulerTrack('WingR_Outer', [0, 0.08, 0.16, 0.24, 0.32], [
        [0, 0, -0.38],
        [0, 0, 0.16],
        [0, 0, 0.28],
        [0, 0, -0.44],
        [0, 0, -0.38],
      ]),
      // Legs neatly tucked backwards during flight!
      eulerTrack('LegL_Hip', [0, 0.32], [[1.32, 0, 0], [1.32, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 0.32], [[1.32, 0, 0], [1.32, 0, 0]]),
      eulerTrack('LegL_Ankle', [0, 0.32], [[-0.28, 0, 0], [-0.28, 0, 0]]),
      eulerTrack('LegR_Ankle', [0, 0.32], [[-0.28, 0, 0], [-0.28, 0, 0]]),
    ]),
  );

  // 10. glide — descending gracefully with wings angled in shallow dihedral, feet starting to drop
  clips.push(
    new THREE.AnimationClip('glide', 0.6, [
      posTrack('BodyPivot', [0, 0.3, 0.6], [[0, 0.24, 0], [0, 0.25, 0], [0, 0.24, 0]]),
      eulerTrack('BodyPivot', [0, 0.6], [[0.14, 0, 0], [0.14, 0, 0]]),
      eulerTrack('NeckPivot', [0, 0.6], [[0.45, 0, 0], [0.45, 0, 0]]),
      eulerTrack('HeadPivot', [0, 0.6], [[-0.36, 0, 0], [-0.36, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.3, 0.6], [[0.06, -0.06, -0.18], [0.06, -0.06, -0.26], [0.06, -0.06, -0.18]]),
      eulerTrack('WingR_Shoulder', [0, 0.3, 0.6], [[0.06, 0.06, 0.18], [0.06, 0.06, 0.26], [0.06, 0.06, 0.18]]),
      eulerTrack('WingL_Outer', [0, 0.6], [[0, 0, 0.14], [0, 0, 0.14]]),
      eulerTrack('WingR_Outer', [0, 0.6], [[0, 0, -0.14], [0, 0, -0.14]]),
      eulerTrack('LegL_Hip', [0, 0.6], [[0.55, 0, 0], [0.25, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 0.6], [[0.55, 0, 0], [0.25, 0, 0]]),
    ]),
  );

  // 11. land — braking wing flutter + feet extending down + folding wings cleanly
  clips.push(
    new THREE.AnimationClip('land', 0.45, [
      posTrack('BodyPivot', [0, 0.22, 0.45], [[0, 0.23, 0], [0, 0.18, 0], [0, 0.21, 0]]),
      eulerTrack('BodyPivot', [0, 0.22, 0.45], [[-0.24, 0, 0], [0.08, 0, 0], [0.02, 0, 0]]),
      eulerTrack('NeckPivot', [0, 0.45], [[0.2, 0, 0], [0.03, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.18, 0.45], [[0.18, -0.1, -0.45], [0.2, -0.65, 0.65], FOLD_L]),
      eulerTrack('WingR_Shoulder', [0, 0.18, 0.45], [[0.18, 0.1, 0.45], [0.2, 0.65, -0.65], FOLD_R]),
      eulerTrack('WingL_Outer', [0, 0.45], [[0, 0, 0.15], FOLD_OUT_L]),
      eulerTrack('WingR_Outer', [0, 0.45], [[0, 0, -0.15], FOLD_OUT_R]),
      eulerTrack('LegL_Hip', [0, 0.2, 0.45], [[-0.35, 0, 0], [0.05, 0, 0], [0, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 0.2, 0.45], [[-0.35, 0, 0], [0.05, 0, 0], [0, 0, 0]]),
    ]),
  );

  // 12. hit — startled comical cork bump recoil + wing ruffle
  clips.push(
    new THREE.AnimationClip('hit', 0.45, [
      posTrack('BodyPivot', [0, 0.12, 0.28, 0.45], [[0, 0.21, 0], [0, 0.28, -0.04], [0, 0.19, 0], [0, 0.21, 0]]),
      eulerTrack('BodyPivot', [0, 0.12, 0.28, 0.45], [[0, 0, 0], [-0.36, 0.22, 0.25], [0.12, -0.1, -0.12], [0, 0, 0]]),
      eulerTrack('NeckPivot', [0, 0.12, 0.45], [[0, 0, 0], [-0.3, 0.25, 0], [0, 0, 0]]),
      eulerTrack('WingL_Shoulder', [0, 0.12, 0.45], [FOLD_L, [0.15, -0.35, -0.35], FOLD_L]),
      eulerTrack('WingR_Shoulder', [0, 0.12, 0.45], [FOLD_R, [0.15, 0.35, 0.35], FOLD_R]),
    ]),
  );

  // 13. hide — cozy crouched-down hiding pose tucked safely behind hay in the barn!
  clips.push(
    new THREE.AnimationClip('hide', 2.0, [
      posTrack('BodyPivot', [0, 1.0, 2.0], [[0, 0.135, 0], [0, 0.141, 0], [0, 0.135, 0]]),
      eulerTrack('BodyPivot', [0, 2.0], [[0.05, 0, 0], [0.05, 0, 0]]),
      eulerTrack('NeckPivot', [0, 1.0, 2.0], [[0.32, 0, 0], [0.35, 0.08, 0], [0.32, 0, 0]]),
      eulerTrack('HeadPivot', [0, 1.0, 2.0], [[-0.25, 0.08, 0], [-0.28, -0.12, 0], [-0.25, 0.08, 0]]),
      eulerTrack('WingL_Shoulder', [0, 2.0], [FOLD_L, FOLD_L]),
      eulerTrack('WingR_Shoulder', [0, 2.0], [FOLD_R, FOLD_R]),
      eulerTrack('WingL_Outer', [0, 2.0], [FOLD_OUT_L, FOLD_OUT_L]),
      eulerTrack('WingR_Outer', [0, 2.0], [FOLD_OUT_R, FOLD_OUT_R]),
      eulerTrack('LegL_Hip', [0, 2.0], [[0.72, 0, 0], [0.72, 0, 0]]),
      eulerTrack('LegR_Hip', [0, 2.0], [[0.72, 0, 0], [0.72, 0, 0]]),
      eulerTrack('LegL_Ankle', [0, 2.0], [[-0.72, 0, 0], [-0.72, 0, 0]]),
      eulerTrack('LegR_Ankle', [0, 2.0], [[-0.72, 0, 0], [-0.72, 0, 0]]),
    ]),
  );

  const size = await exportToGlb(root, path.join(MODELS_DIR, 'mallard_duck.glb'), clips);
  console.log(`  [GLB] mallard_duck.glb (${(size / 1024).toFixed(1)} KB, ${clips.length} animations)`);
}

// ============================================================================
// 2. REALISTIC SWISS ALPINE COW (~2.3m long, ~1.4m shoulder height)
// ============================================================================
async function buildAlpineCowModel(): Promise<void> {
  const root = new THREE.Group();
  root.name = 'CowRoot';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'CowBody';
  bodyPivot.position.set(0, 1.06, 0);
  root.add(bodyPivot);

  const matCoat = new THREE.MeshStandardMaterial({ name: 'CowCoatMat', color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  const matMuzzle = new THREE.MeshStandardMaterial({ name: 'CowMuzzleMat', color: 0xd4a49a, roughness: 0.55, metalness: 0.02 });
  const matHoof = new THREE.MeshStandardMaterial({ name: 'CowHoofMat', color: 0x2a2420, roughness: 0.65 });
  const matHorn = new THREE.MeshStandardMaterial({ name: 'CowHornMat', color: 0xe4d7ba, roughness: 0.45 });
  const matUdder = new THREE.MeshStandardMaterial({ name: 'CowUdderMat', color: 0xe8b8b0, roughness: 0.72 });
  const matEye = new THREE.MeshStandardMaterial({ name: 'CowEyeMat', color: 0x161210, roughness: 0.12 });
  const matLeather = new THREE.MeshStandardMaterial({ name: 'CowStrapMat', color: 0x5c361e, roughness: 0.75 });
  const matBrass = new THREE.MeshStandardMaterial({ name: 'CowBellMat', color: 0xd8a83c, roughness: 0.32, metalness: 0.78 });

  // Anatomically contoured bovine torso (+Z forward)
  const torsoGeo = createLoftedGeometry(
    [
      { center: [0, 0.14, -0.96], rx: 0.12, ry: 0.14, v: 0.0 },
      { center: [0, 0.14, -0.78], rx: 0.34, ry: 0.36, flattenBottom: 0.08, v: 0.14 },
      { center: [0, 0.08, -0.42], rx: 0.44, ry: 0.44, flattenBottom: 0.12, v: 0.36 },
      { center: [0, 0.06, 0.02], rx: 0.45, ry: 0.47, flattenBottom: 0.10, v: 0.60 },
      { center: [0, 0.10, 0.48], rx: 0.39, ry: 0.46, flattenBottom: 0.08, v: 0.82 },
      { center: [0, 0.16, 0.76], rx: 0.28, ry: 0.34, v: 0.96 },
      { center: [0, 0.18, 0.86], rx: 0.18, ry: 0.22, v: 1.0 },
    ],
    22,
  );
  const torso = new THREE.Mesh(torsoGeo, matCoat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Udder beneath rear belly
  const udderGeo = new THREE.SphereGeometry(0.18, 12, 10);
  udderGeo.scale(1.1, 0.75, 1.15);
  const udder = new THREE.Mesh(udderGeo, matUdder);
  udder.position.set(0, -0.34, -0.38);
  bodyPivot.add(udder);

  // Neck & Head assembly (articulates down to graze grass!)
  const neckPivot = new THREE.Group();
  neckPivot.name = 'CowNeck';
  neckPivot.position.set(0, 0.18, 0.72);
  bodyPivot.add(neckPivot);

  const neckGeo = createLoftedGeometry(
    [
      { center: [0, -0.02, 0.0], rx: 0.24, ry: 0.30, v: 0 },
      { center: [0, 0.06, 0.20], rx: 0.19, ry: 0.25, v: 0.5 },
      { center: [0, 0.14, 0.36], rx: 0.16, ry: 0.19, v: 1.0 },
    ],
    18,
  );
  const neckMesh = new THREE.Mesh(neckGeo, matCoat);
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  // Swiss Alpine Cowbell on leather collar (named so runtime can toggle on part of herd!)
  const bellGroup = new THREE.Group();
  bellGroup.name = 'CowBellGroup';
  const strapGeo = new THREE.TorusGeometry(0.22, 0.024, 8, 18);
  strapGeo.scale(0.86, 1.12, 1);
  const strap = new THREE.Mesh(strapGeo, matLeather);
  strap.position.set(0, 0.04, 0.18);
  bellGroup.add(strap);

  const bellGeo = new THREE.CylinderGeometry(0.055, 0.082, 0.14, 12);
  bellGeo.scale(1.15, 1, 0.75);
  const bell = new THREE.Mesh(bellGeo, matBrass);
  bell.position.set(0, -0.24, 0.20);
  bell.castShadow = true;
  bellGroup.add(bell);
  neckPivot.add(bellGroup);

  const headPivot = new THREE.Group();
  headPivot.name = 'CowHead';
  headPivot.position.set(0, 0.16, 0.36);
  neckPivot.add(headPivot);

  // Sculpted cow head & snout
  const headGeo = createLoftedGeometry(
    [
      { center: [0, 0.04, -0.06], rx: 0.14, ry: 0.15, v: 0 },
      { center: [0, 0.04, 0.08], rx: 0.15, ry: 0.16, v: 0.32 },
      { center: [0, -0.02, 0.24], rx: 0.115, ry: 0.12, v: 0.68 },
      { center: [0, -0.06, 0.36], rx: 0.11, ry: 0.095, v: 1.0 },
    ],
    18,
  );
  const headMesh = new THREE.Mesh(headGeo, matCoat);
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Soft wide pink-tan muzzle
  const muzzleGeo = new THREE.SphereGeometry(0.11, 14, 10);
  muzzleGeo.scale(1.08, 0.78, 0.72);
  const muzzle = new THREE.Mesh(muzzleGeo, matMuzzle);
  muzzle.position.set(0, -0.065, 0.39);
  headPivot.add(muzzle);

  // Ears, curved horns & eyes
  const earGeo = new THREE.SphereGeometry(0.085, 10, 8);
  earGeo.scale(1.45, 0.42, 0.62);
  const eyeGeo = new THREE.SphereGeometry(0.022, 10, 8);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, matCoat);
    ear.position.set(side * 0.19, 0.09, 0.02);
    ear.rotation.z = side * 0.25;
    headPivot.add(ear);

    const eye = new THREE.Mesh(eyeGeo, matEye);
    eye.position.set(side * 0.132, 0.045, 0.13);
    headPivot.add(eye);

    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.09, 0.14, 0.01),
      new THREE.Vector3(side * 0.20, 0.20, 0.03),
      new THREE.Vector3(side * 0.24, 0.28, 0.08),
    ]);
    const hornGeo = new THREE.TubeGeometry(hornCurve, 10, 0.022, 8, false);
    const horn = new THREE.Mesh(hornGeo, matHorn);
    headPivot.add(horn);
  }

  // Swinging tail with hair tuft
  const tailPivot = new THREE.Group();
  tailPivot.name = 'CowTail';
  tailPivot.position.set(0, 0.20, -0.92);
  bodyPivot.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.25, -0.08),
    new THREE.Vector3(0, -0.62, -0.06),
  ]);
  const tailShaft = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.022, 8, false), matCoat);
  tailPivot.add(tailShaft);
  const tuftGeo = new THREE.ConeGeometry(0.048, 0.18, 8);
  const tuft = new THREE.Mesh(tuftGeo, matHoof);
  tuft.position.set(0, -0.69, -0.06);
  tailPivot.add(tuft);

  // 4 Articulated Legs with hooves
  const legSpecs: Array<{ name: string; x: number; z: number; isRear: boolean }> = [
    { name: 'LegFL', x: -0.24, z: 0.56, isRear: false },
    { name: 'LegFR', x: 0.24, z: 0.56, isRear: false },
    { name: 'LegBL', x: -0.25, z: -0.62, isRear: true },
    { name: 'LegBR', x: 0.25, z: -0.62, isRear: true },
  ];

  for (const spec of legSpecs) {
    const legPivot = new THREE.Group();
    legPivot.name = spec.name;
    legPivot.position.set(spec.x, -0.14, spec.z);
    bodyPivot.add(legPivot);

    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(spec.isRear ? 0.125 : 0.105, 0.068, 0.48, 12),
      matCoat,
    );
    upper.position.set(0, -0.22, 0);
    upper.castShadow = true;
    legPivot.add(upper);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.048, 0.44, 10), matCoat);
    lower.position.set(0, -0.64, spec.isRear ? -0.03 : 0.0);
    lower.castShadow = true;
    legPivot.add(lower);

    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.09, 10), matHoof);
    hoof.position.set(0, -0.88, spec.isRear ? -0.02 : 0.01);
    legPivot.add(hoof);
  }

  // Animations: idle, walk, graze
  const clips: THREE.AnimationClip[] = [
    new THREE.AnimationClip('idle', 4.0, [
      eulerTrack('CowNeck', [0, 2.0, 4.0], [[0.06, 0, 0], [0.10, 0.14, 0], [0.06, 0, 0]]),
      eulerTrack('CowHead', [0, 1.5, 3.0, 4.0], [[0, 0, 0], [0.05, 0.22, 0.04], [-0.04, -0.18, -0.03], [0, 0, 0]]),
      eulerTrack('CowTail', [0, 0.8, 1.6, 2.8, 4.0], [[0, 0, 0], [0.08, 0, 0.32], [0.04, 0, -0.28], [0, 0, 0.12], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('walk', 1.5, [
      posTrack('CowBody', [0, 0.375, 0.75, 1.125, 1.5], [
        [0, 1.06, 0],
        [0, 1.09, 0],
        [0, 1.06, 0],
        [0, 1.09, 0],
        [0, 1.06, 0],
      ]),
      eulerTrack('CowNeck', [0, 0.75, 1.5], [[0.14, 0, 0], [0.22, 0, 0], [0.14, 0, 0]]),
      eulerTrack('CowTail', [0, 0.75, 1.5], [[0.06, 0, 0.16], [0.06, 0, -0.16], [0.06, 0, 0.16]]),
      eulerTrack('LegFL', [0, 0.375, 0.75, 1.125, 1.5], [[-0.32, 0, 0], [0, 0, 0], [0.32, 0, 0], [0, 0, 0], [-0.32, 0, 0]]),
      eulerTrack('LegBR', [0, 0.375, 0.75, 1.125, 1.5], [[-0.28, 0, 0], [0, 0, 0], [0.28, 0, 0], [0, 0, 0], [-0.28, 0, 0]]),
      eulerTrack('LegFR', [0, 0.375, 0.75, 1.125, 1.5], [[0.32, 0, 0], [0, 0, 0], [-0.32, 0, 0], [0, 0, 0], [0.32, 0, 0]]),
      eulerTrack('LegBL', [0, 0.375, 0.75, 1.125, 1.5], [[0.28, 0, 0], [0, 0, 0], [-0.28, 0, 0], [0, 0, 0], [0.28, 0, 0]]),
    ]),
    new THREE.AnimationClip('graze', 4.4, [
      eulerTrack('CowNeck', [0, 1.0, 2.2, 3.4, 4.4], [
        [0.12, 0, 0],
        [0.92, -0.08, 0],
        [0.98, 0.10, 0],
        [0.88, -0.05, 0],
        [0.12, 0, 0],
      ]),
      eulerTrack('CowHead', [0, 1.0, 1.6, 2.2, 2.8, 3.4, 4.4], [
        [0, 0, 0],
        [0.24, 0, 0],
        [0.34, 0.08, 0],
        [0.22, -0.08, 0],
        [0.34, 0.06, 0],
        [0.20, 0, 0],
        [0, 0, 0],
      ]),
      eulerTrack('CowTail', [0, 1.1, 2.2, 3.3, 4.4], [[0, 0, 0], [0.06, 0, 0.25], [0.06, 0, -0.22], [0.06, 0, 0.2], [0, 0, 0]]),
    ]),
  ];

  const size = await exportToGlb(root, path.join(MODELS_DIR, 'alpine_cow.glb'), clips);
  console.log(`  [GLB] alpine_cow.glb (${(size / 1024).toFixed(1)} KB, ${clips.length} animations)`);
}

// ============================================================================
// 3. REALISTIC ALPINE HUNTER (~1.78m adult) WITH CHAMPAGNE-CORK POPPER
// ============================================================================
async function buildAlpineHunterModel(): Promise<void> {
  const root = new THREE.Group();
  root.name = 'HunterRoot';

  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, 0.94, 0);
  root.add(hips);

  const matJacket = new THREE.MeshStandardMaterial({ name: 'HunterJacketMat', color: 0x3f5638, roughness: 0.84 });
  const matTrousers = new THREE.MeshStandardMaterial({ name: 'HunterTrousersMat', color: 0x4b4236, roughness: 0.88 });
  const matBoots = new THREE.MeshStandardMaterial({ name: 'HunterBootsMat', color: 0x3b2618, roughness: 0.68 });
  const matSkin = new THREE.MeshStandardMaterial({ name: 'HunterSkinMat', color: 0xdca884, roughness: 0.65 });
  const matHat = new THREE.MeshStandardMaterial({ name: 'HunterHatMat', color: 0x36442c, roughness: 0.85 });
  const matHair = new THREE.MeshStandardMaterial({ name: 'HunterHairMat', color: 0x4a3424, roughness: 0.82 });
  const matPack = new THREE.MeshStandardMaterial({ name: 'HunterPackMat', color: 0x705136, roughness: 0.78 });
  const matLeather = new THREE.MeshStandardMaterial({ name: 'HunterLeatherMat', color: 0x3d281a, roughness: 0.62 });
  const matLauncher = new THREE.MeshStandardMaterial({ name: 'HunterLauncherMat', color: 0x264b2c, roughness: 0.34, metalness: 0.25 });
  const matBrass = new THREE.MeshStandardMaterial({ name: 'HunterBrassMat', color: 0xd4a644, roughness: 0.3, metalness: 0.75 });
  const matFeather = new THREE.MeshStandardMaterial({ name: 'HunterFeatherMat', color: 0xc94232, roughness: 0.7 });

  // Spine + Alpine Jacket Torso
  const spine = new THREE.Group();
  spine.name = 'Spine';
  hips.add(spine);

  const torsoGeo = createLoftedGeometry(
    [
      { center: [0, -0.06, 0], rx: 0.17, ry: 0.13, pitch: Math.PI / 2, v: 0 },
      { center: [0, 0.10, 0], rx: 0.175, ry: 0.125, pitch: Math.PI / 2, v: 0.25 },
      { center: [0, 0.34, 0.01], rx: 0.215, ry: 0.145, pitch: Math.PI / 2, v: 0.68 },
      { center: [0, 0.48, 0], rx: 0.225, ry: 0.135, pitch: Math.PI / 2, v: 0.90 },
      { center: [0, 0.54, 0], rx: 0.11, ry: 0.095, pitch: Math.PI / 2, v: 1.0 },
    ],
    20,
  );
  const torso = new THREE.Mesh(torsoGeo, matJacket);
  torso.castShadow = true;
  torso.receiveShadow = true;
  spine.add(torso);

  // Coat hem skirt & waist belt with brass buckle
  const hemGeo = new THREE.CylinderGeometry(0.18, 0.20, 0.18, 16);
  const hem = new THREE.Mesh(hemGeo, matJacket);
  hem.position.set(0, -0.04, 0);
  hem.castShadow = true;
  spine.add(hem);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.05, 16), matLeather);
  belt.position.set(0, 0.05, 0);
  spine.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.058, 0.04), matBrass);
  buckle.position.set(0, 0.05, 0.165);
  spine.add(buckle);

  // Alpine canvas & leather rucksack on back
  const packGeo = new THREE.BoxGeometry(0.28, 0.36, 0.16);
  const pack = new THREE.Mesh(packGeo, matPack);
  pack.position.set(0, 0.28, -0.18);
  pack.castShadow = true;
  spine.add(pack);
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.12, 0.17), matLeather);
  packFlap.position.set(0, 0.42, -0.18);
  spine.add(packFlap);

  // Head + Alpine Tyrolean hat with red feather
  const headPivot = new THREE.Group();
  headPivot.name = 'Head';
  headPivot.position.set(0, 0.56, 0.01);
  spine.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.10, 12), matSkin);
  neck.position.set(0, 0.04, 0);
  headPivot.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), matSkin);
  cranium.scale.set(0.92, 1.08, 0.98);
  cranium.position.set(0, 0.17, 0.01);
  cranium.castShadow = true;
  headPivot.add(cranium);

  // Facial features (nose, eyes, bushy mustache/beard)
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.045, 8), matSkin);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.165, 0.12);
  headPivot.add(nose);

  const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.025, 0.03), matHair);
  mustache.position.set(0, 0.132, 0.105);
  headPivot.add(mustache);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b1917, roughness: 0.2 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), eyeMat);
    eye.position.set(s * 0.04, 0.188, 0.102);
    headPivot.add(eye);
  }

  // Classic Swiss Alpine Tyrolean hat
  const hatGroup = new THREE.Group();
  hatGroup.name = 'Hat';
  hatGroup.position.set(0, 0.25, 0.01);
  headPivot.add(hatGroup);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.20, 0.018, 20), matHat);
  brim.scale.set(0.94, 1, 1.12);
  brim.castShadow = true;
  hatGroup.add(brim);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.125, 0.12, 16), matHat);
  crown.position.set(0, 0.065, 0);
  crown.castShadow = true;
  hatGroup.add(crown);

  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.128, 0.025, 16), matLeather);
  hatBand.position.set(0, 0.022, 0);
  hatGroup.add(hatBand);

  const feather = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.11, 6), matFeather);
  feather.position.set(0.11, 0.09, -0.02);
  feather.rotation.set(-0.2, 0, -0.35);
  hatGroup.add(feather);

  // Arms + Champagne-Cork Bottle Launcher in right hand
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'ArmL' : 'ArmR';
    shoulder.position.set(side * 0.24, 0.45, 0);
    spine.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.30, 12), matJacket);
    upperArm.position.set(0, -0.14, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.name = side < 0 ? 'ForearmL' : 'ForearmR';
    forearmPivot.position.set(0, -0.29, 0);
    shoulder.add(forearmPivot);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.040, 0.27, 10), matJacket);
    forearm.position.set(0, -0.13, 0);
    forearm.castShadow = true;
    forearmPivot.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), matSkin);
    hand.position.set(0, -0.28, 0);
    forearmPivot.add(hand);

    // Attach comedic Alpine champagne-cork popper bottle to right hand!
    if (side > 0) {
      const popper = new THREE.Group();
      popper.name = 'CorkPopper';
      popper.position.set(0, -0.28, 0.06);
      popper.rotation.x = Math.PI / 2;

      // Deep green champagne bottle barrel with brass collar & foil wrap
      const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.28, 14), matLauncher);
      bottleBody.position.set(0, 0.06, 0);
      bottleBody.castShadow = true;
      popper.add(bottleBody);

      const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.046, 0.16, 12), matLauncher);
      bottleNeck.position.set(0, 0.26, 0);
      popper.add(bottleNeck);

      const goldFoil = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.08, 12), matBrass);
      goldFoil.position.set(0, 0.31, 0);
      popper.add(goldFoil);

      forearmPivot.add(popper);
    }

    return shoulder;
  };
  buildArm(-1);
  buildArm(1);

  // Articulated Legs + hiking boots
  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.name = side < 0 ? 'LegL' : 'LegR';
    leg.position.set(side * 0.105, -0.04, 0);
    hips.add(leg);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.44, 12), matTrousers);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    leg.add(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.name = side < 0 ? 'ShinL' : 'ShinR';
    shinPivot.position.set(0, -0.44, 0);
    leg.add(shinPivot);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.050, 0.36, 10), matTrousers);
    shin.position.set(0, -0.18, 0);
    shin.castShadow = true;
    shinPivot.add(shin);

    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.054, 0.14, 10), matBoots);
    bootShaft.position.set(0, -0.38, 0);
    shinPivot.add(bootShaft);

    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.24), matBoots);
    bootFoot.position.set(0, -0.42, 0.05);
    bootFoot.castShadow = true;
    shinPivot.add(bootFoot);

    return leg;
  };
  buildLeg(-1);
  buildLeg(1);

  // Animations: idle, patrol, chase, aim, shoot, search
  const clips: THREE.AnimationClip[] = [
    new THREE.AnimationClip('idle', 2.6, [
      posTrack('Hips', [0, 1.3, 2.6], [[0, 0.94, 0], [0, 0.955, 0], [0, 0.94, 0]]),
      eulerTrack('Head', [0, 0.9, 1.8, 2.6], [[0, 0, 0], [0.03, 0.24, 0], [0.02, -0.22, 0], [0, 0, 0]]),
      eulerTrack('ArmL', [0, 2.6], [[0.06, 0, 0.08], [0.06, 0, 0.08]]),
      eulerTrack('ArmR', [0, 2.6], [[-0.28, 0, -0.08], [-0.28, 0, -0.08]]),
      eulerTrack('ForearmR', [0, 2.6], [[-0.45, 0, 0], [-0.45, 0, 0]]),
    ]),
    new THREE.AnimationClip('patrol', 1.1, [
      posTrack('Hips', [0, 0.275, 0.55, 0.825, 1.1], [
        [0, 0.93, 0],
        [0, 0.96, 0],
        [0, 0.93, 0],
        [0, 0.96, 0],
        [0, 0.93, 0],
      ]),
      eulerTrack('Spine', [0, 0.55, 1.1], [[0.04, 0.05, 0], [0.04, -0.05, 0], [0.04, 0.05, 0]]),
      eulerTrack('LegL', [0, 0.275, 0.55, 0.825, 1.1], [[-0.42, 0, 0], [0.02, 0, 0], [0.42, 0, 0], [0.02, 0, 0], [-0.42, 0, 0]]),
      eulerTrack('LegR', [0, 0.275, 0.55, 0.825, 1.1], [[0.42, 0, 0], [0.02, 0, 0], [-0.42, 0, 0], [0.02, 0, 0], [0.42, 0, 0]]),
      eulerTrack('ShinL', [0, 0.275, 0.55, 0.825, 1.1], [[0.08, 0, 0], [0.35, 0, 0], [0.12, 0, 0], [0.02, 0, 0], [0.08, 0, 0]]),
      eulerTrack('ShinR', [0, 0.275, 0.55, 0.825, 1.1], [[0.12, 0, 0], [0.02, 0, 0], [0.08, 0, 0], [0.35, 0, 0], [0.12, 0, 0]]),
      eulerTrack('ArmL', [0, 0.55, 1.1], [[0.32, 0, 0.06], [-0.30, 0, 0.06], [0.32, 0, 0.06]]),
      eulerTrack('ArmR', [0, 0.55, 1.1], [[-0.36, 0, -0.06], [-0.18, 0, -0.06], [-0.36, 0, -0.06]]),
      eulerTrack('ForearmR', [0, 1.1], [[-0.5, 0, 0], [-0.5, 0, 0]]),
    ]),
    new THREE.AnimationClip('chase', 0.62, [
      posTrack('Hips', [0, 0.155, 0.31, 0.465, 0.62], [
        [0, 0.91, 0],
        [0, 0.97, 0],
        [0, 0.91, 0],
        [0, 0.97, 0],
        [0, 0.91, 0],
      ]),
      eulerTrack('Spine', [0, 0.31, 0.62], [[0.16, 0.10, 0], [0.16, -0.10, 0], [0.16, 0.10, 0]]),
      eulerTrack('LegL', [0, 0.155, 0.31, 0.465, 0.62], [[-0.78, 0, 0], [0.04, 0, 0], [0.76, 0, 0], [0.04, 0, 0], [-0.78, 0, 0]]),
      eulerTrack('LegR', [0, 0.155, 0.31, 0.465, 0.62], [[0.76, 0, 0], [0.04, 0, 0], [-0.78, 0, 0], [0.04, 0, 0], [0.76, 0, 0]]),
      eulerTrack('ShinL', [0, 0.155, 0.31, 0.465, 0.62], [[0.15, 0, 0], [0.72, 0, 0], [0.22, 0, 0], [0.05, 0, 0], [0.15, 0, 0]]),
      eulerTrack('ShinR', [0, 0.155, 0.31, 0.465, 0.62], [[0.22, 0, 0], [0.05, 0, 0], [0.15, 0, 0], [0.72, 0, 0], [0.22, 0, 0]]),
      eulerTrack('ArmL', [0, 0.31, 0.62], [[0.65, 0, 0.1], [-0.62, 0, 0.1], [0.65, 0, 0.1]]),
      eulerTrack('ForearmL', [0, 0.62], [[-0.65, 0, 0], [-0.65, 0, 0]]),
      eulerTrack('ArmR', [0, 0.31, 0.62], [[-0.65, 0, -0.08], [-0.45, 0, -0.08], [-0.65, 0, -0.08]]),
      eulerTrack('ForearmR', [0, 0.62], [[-0.62, 0, 0], [-0.62, 0, 0]]),
    ]),
    // Clear unmistakable telegraph animation raising champagne bottle with both hands naturally!
    new THREE.AnimationClip('aim', 0.8, [
      posTrack('Hips', [0, 0.4, 0.8], [[0, 0.94, 0], [0, 0.91, 0], [0, 0.91, 0]]),
      eulerTrack('Spine', [0, 0.4, 0.8], [[0.06, 0, 0], [0.12, -0.16, 0], [0.10, -0.14, 0]]),
      eulerTrack('ArmR', [0, 0.35, 0.8], [[-0.4, 0, -0.1], [-0.95, 0.22, -0.06], [-1.02, 0.24, -0.06]]),
      eulerTrack('ForearmR', [0, 0.35, 0.8], [[-0.5, 0, 0], [-0.55, 0, 0], [-0.52, 0, 0]]),
      eulerTrack('ArmL', [0, 0.35, 0.8], [[0.08, 0, 0.08], [-0.85, -0.52, 0.18], [-0.92, -0.58, 0.18]]),
      eulerTrack('ForearmL', [0, 0.8], [[-0.4, 0, 0], [-0.62, 0, 0]]),
      eulerTrack('LegL', [0, 0.8], [[-0.18, 0, 0], [-0.18, 0, 0]]),
      eulerTrack('LegR', [0, 0.8], [[0.18, 0, 0], [0.18, 0, 0]]),
    ]),
    new THREE.AnimationClip('shoot', 0.4, [
      eulerTrack('Spine', [0, 0.12, 0.4], [[0.12, -0.18, 0], [-0.08, -0.12, 0], [0.05, 0, 0]]),
      eulerTrack('ArmR', [0, 0.12, 0.4], [[-1.38, 0.18, -0.06], [-1.68, 0.12, -0.08], [-0.6, 0, -0.08]]),
      eulerTrack('ForearmR', [0, 0.12, 0.4], [[-0.10, 0, 0], [-0.32, 0, 0], [-0.45, 0, 0]]),
      eulerTrack('ArmL', [0, 0.12, 0.4], [[-1.1, -0.48, 0.25], [-1.25, -0.35, 0.2], [-0.2, 0, 0.08]]),
    ]),
    new THREE.AnimationClip('search', 2.4, [
      eulerTrack('Spine', [0, 0.6, 1.2, 1.8, 2.4], [[0.12, 0, 0], [0.14, 0.36, 0], [0.12, 0, 0], [0.14, -0.36, 0], [0.12, 0, 0]]),
      eulerTrack('Head', [0, 0.6, 1.2, 1.8, 2.4], [[0.08, 0, 0], [0.06, 0.55, 0], [0.12, 0, 0], [0.06, -0.55, 0], [0.08, 0, 0]]),
      eulerTrack('ArmL', [0, 1.2, 2.4], [[-0.3, 0, 0.15], [-0.55, 0.2, 0.2], [-0.3, 0, 0.15]]),
      eulerTrack('ArmR', [0, 2.4], [[-0.5, 0, -0.08], [-0.5, 0, -0.08]]),
    ]),
  ];

  const size = await exportToGlb(root, path.join(MODELS_DIR, 'alpine_hunter.glb'), clips);
  console.log(`  [GLB] alpine_hunter.glb (${(size / 1024).toFixed(1)} KB, ${clips.length} animations)`);
}

// ============================================================================
// 4. CHAMPAGNE CORK PROJECTILE (recognizable mushroom silhouette!)
// ============================================================================
async function buildChampagneCorkModel(): Promise<void> {
  const root = new THREE.Group();
  root.name = 'ChampagneCorkRoot';

  const matCork = new THREE.MeshStandardMaterial({ name: 'CorkMat', color: 0xffffff, roughness: 0.88, metalness: 0.0 });
  const matWire = new THREE.MeshStandardMaterial({ name: 'CorkWireMat', color: 0xc9a84a, roughness: 0.32, metalness: 0.82 });

  // Classic mushroom-head champagne cork oriented along +Z (flies cap-first!)
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.14),
    new THREE.Vector2(0.056, -0.14), // bottom chamfered base
    new THREE.Vector2(0.064, -0.115),
    new THREE.Vector2(0.058, -0.055), // stem
    new THREE.Vector2(0.050, -0.015), // pinched waist below mushroom cap
    new THREE.Vector2(0.078, 0.018), // mushroom flare
    new THREE.Vector2(0.092, 0.055), // widest cap rim
    new THREE.Vector2(0.084, 0.098),
    new THREE.Vector2(0.055, 0.125),
    new THREE.Vector2(0.001, 0.135), // domed top
  ];
  const corkGeo = new THREE.LatheGeometry(profile, 24);
  corkGeo.rotateX(Math.PI / 2); // point mushroom cap forward along +Z
  const corkMesh = new THREE.Mesh(corkGeo, matCork);
  corkMesh.castShadow = true;
  root.add(corkMesh);

  // Subtle brass muselet wire ring around the neck waist for unmistakable silhouette
  const wireRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.005, 8, 20), matWire);
  wireRing.position.set(0, 0, -0.012);
  root.add(wireRing);

  const size = await exportToGlb(root, path.join(MODELS_DIR, 'champagne_cork.glb'));
  console.log(`  [GLB] champagne_cork.glb (${(size / 1024).toFixed(1)} KB)`);
}

// ============================================================================
// 5. ORGANIC HAY BALE & ALPINE HAYSTACK
// ============================================================================
async function buildHayModels(): Promise<void> {
  const matHay = new THREE.MeshStandardMaterial({ name: 'HayMat', color: 0xffffff, roughness: 0.94 });
  const matTwine = new THREE.MeshStandardMaterial({ name: 'TwineMat', color: 0x705832, roughness: 0.92 });

  // Cylindrical round alpine hay bale (~1.5m diameter, ~1.3m wide)
  const baleRoot = new THREE.Group();
  baleRoot.name = 'HayBaleRoot';
  const cylGeo = new THREE.CylinderGeometry(0.74, 0.76, 1.32, 22, 8);
  const pos = cylGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    // Slight organic straw lumpiness & pillowed edges
    const edgeRound = Math.abs(y) > 0.56 ? 0.93 : 1.0;
    const bump = 1 + Math.sin(ang * 7 + y * 5) * 0.032 + Math.cos(ang * 13 - y * 9) * 0.02;
    if (r > 0.05) {
      pos.setX(i, x * edgeRound * bump);
      pos.setZ(i, z * edgeRound * bump);
    }
  }
  cylGeo.computeVertexNormals();
  cylGeo.rotateZ(Math.PI / 2); // lying horizontally like classic Swiss meadow hay rolls
  cylGeo.translate(0, 0.74, 0);
  const baleMesh = new THREE.Mesh(cylGeo, matHay);
  baleMesh.castShadow = true;
  baleMesh.receiveShadow = true;
  baleRoot.add(baleMesh);

  for (const offset of [-0.36, 0.36]) {
    const twine = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.014, 6, 22), matTwine);
    twine.rotation.y = Math.PI / 2;
    twine.position.set(offset, 0.74, 0);
    baleRoot.add(twine);
  }
  const baleSize = await exportToGlb(baleRoot, path.join(MODELS_DIR, 'hay_bale.glb'));
  console.log(`  [GLB] hay_bale.glb (${(baleSize / 1024).toFixed(1)} KB)`);

  // Tall domed traditional Alpine haystack (great hard cover for duck stealth!)
  const stackRoot = new THREE.Group();
  stackRoot.name = 'HayStackRoot';
  const stackProfile: THREE.Vector2[] = [
    new THREE.Vector2(1.48, 0.0),
    new THREE.Vector2(1.62, 0.45),
    new THREE.Vector2(1.56, 1.05),
    new THREE.Vector2(1.28, 1.65),
    new THREE.Vector2(0.84, 2.15),
    new THREE.Vector2(0.32, 2.48),
    new THREE.Vector2(0.01, 2.62),
  ];
  const stackGeo = new THREE.LatheGeometry(stackProfile, 24);
  const sp = stackGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const y = sp.getY(i);
    const z = sp.getZ(i);
    const ang = Math.atan2(z, x);
    const bump = 1 + Math.sin(ang * 5 + y * 2.5) * 0.045 + Math.cos(ang * 9 - y * 4) * 0.025;
    sp.setX(i, x * bump);
    sp.setZ(i, z * bump);
  }
  stackGeo.computeVertexNormals();
  const stackMesh = new THREE.Mesh(stackGeo, matHay);
  stackMesh.castShadow = true;
  stackMesh.receiveShadow = true;
  stackRoot.add(stackMesh);
  const stackSize = await exportToGlb(stackRoot, path.join(MODELS_DIR, 'hay_stack.glb'));
  console.log(`  [GLB] hay_stack.glb (${(stackSize / 1024).toFixed(1)} KB)`);
}

// ============================================================================
// 6. NATURAL GRANITE ALPINE BOULDER
// ============================================================================
async function buildRockBoulderModel(): Promise<void> {
  const root = new THREE.Group();
  root.name = 'RockBoulderRoot';
  const matRock = new THREE.MeshStandardMaterial({ name: 'AlpineRockMat', color: 0xffffff, roughness: 0.9 });

  const geo = new THREE.IcosahedronGeometry(1.0, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n1 = Math.sin(x * 2.7 + y * 1.9) * Math.cos(z * 2.4 - x * 1.3);
    const n2 = Math.sin(x * 5.8 - z * 4.7) * Math.cos(y * 5.1);
    const faceting = 1.0 + n1 * 0.18 + n2 * 0.06;
    let ny = y * 0.72 * faceting;
    if (ny < -0.35) ny = -0.35 + (ny + 0.35) * 0.25; // naturally bedded base
    p.setXYZ(i, x * 1.15 * faceting, ny + 0.38, z * 0.96 * faceting);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, matRock);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);

  const size = await exportToGlb(root, path.join(MODELS_DIR, 'rock_boulder.glb'));
  console.log(`  [GLB] rock_boulder.glb (${(size / 1024).toFixed(1)} KB)`);
}

// ============================================================================
// 7. AMBIENT ALPINE SKY BIRD (soaring swift/eagle)
// ============================================================================
async function buildAmbientBirdModel(): Promise<void> {
  const root = new THREE.Group();
  root.name = 'BirdRoot';
  const matBody = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.75 });
  const matWing = new THREE.MeshStandardMaterial({ color: 0x4b423a, roughness: 0.72, side: THREE.DoubleSide });

  const body = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.42, 8), matBody);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? 'BirdWingL' : 'BirdWingR';
    pivot.position.set(side * 0.03, 0.01, 0.02);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(side * 0.52, -0.08);
    shape.lineTo(side * 0.36, -0.18);
    shape.lineTo(0, -0.12);
    shape.closePath();
    const wGeo = new THREE.ShapeGeometry(shape);
    wGeo.rotateX(Math.PI / 2);
    pivot.add(new THREE.Mesh(wGeo, matWing));
    root.add(pivot);
  }

  const clip = new THREE.AnimationClip('fly', 0.7, [
    eulerTrack('BirdWingL', [0, 0.35, 0.7], [[0, 0, -0.52], [0, 0, 0.48], [0, 0, -0.52]]),
    eulerTrack('BirdWingR', [0, 0.35, 0.7], [[0, 0, 0.52], [0, 0, -0.48], [0, 0, 0.52]]),
  ]);

  const size = await exportToGlb(root, path.join(MODELS_DIR, 'alpine_bird.glb'), [clip]);
  console.log(`  [GLB] alpine_bird.glb (${(size / 1024).toFixed(1)} KB, 1 animation)`);
}

async function main() {
  console.log('Building organically sculpted animated GLB models...');
  await buildMallardDuckModel();
  await buildAlpineCowModel();
  await buildAlpineHunterModel();
  await buildChampagneCorkModel();
  await buildHayModels();
  await buildRockBoulderModel();
  await buildAmbientBirdModel();
  console.log('All GLB models exported cleanly to public/assets/models/!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
