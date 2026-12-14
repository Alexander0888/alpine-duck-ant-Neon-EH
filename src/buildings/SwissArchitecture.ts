import * as THREE from 'three';
import { type LoadedAssets } from '../core/AssetManager';

export interface ChaletStyleMaterials {
  stone: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  woodVariants: THREE.MeshStandardMaterial[];
  roofVariants: THREE.MeshStandardMaterial[];
  shutterVariants: THREE.MeshStandardMaterial[];
  windowMat: THREE.MeshStandardMaterial;
  doorMat: THREE.MeshStandardMaterial;
  flowerRed: THREE.MeshStandardMaterial;
  flowerPink: THREE.MeshStandardMaterial;
  foliageBox: THREE.MeshStandardMaterial;
  metalDark: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  firewood: THREE.MeshStandardMaterial;
  clockFace: THREE.MeshStandardMaterial;
}

export function createArchitectureMaterials(assets: LoadedAssets): ChaletStyleMaterials {
  const tex = assets.textures;

  const cloneRep = (t: THREE.Texture, rx: number, ry: number): THREE.Texture => {
    const c = t.clone();
    c.wrapS = THREE.RepeatWrapping;
    c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return c;
  };

  const stone = new THREE.MeshStandardMaterial({
    map: cloneRep(tex.chaletStoneDiff, 2, 1.5),
    normalMap: cloneRep(tex.chaletStoneNor, 2, 1.5),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.9,
  });

  const plaster = new THREE.MeshStandardMaterial({
    map: cloneRep(tex.chaletPlasterDiff, 2, 1.5),
    color: 0xf6efe2,
    roughness: 0.88,
  });

  // Warm sunlit Bernese Oberland larch, honey pine, chestnut & cedar timber tones
  const woodTints = [0xc8a074, 0xa87e58, 0xd8b484, 0x947052];
  const woodVariants = woodTints.map(
    (tint) =>
      new THREE.MeshStandardMaterial({
        map: cloneRep(tex.chaletWoodDiff, 2, 1.5),
        normalMap: cloneRep(tex.chaletWoodNor, 2, 1.5),
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: tint,
        roughness: 0.78,
      }),
  );

  const roofTints = [0x8b6050, 0x67666b, 0x965442, 0x765c4f];
  const roofVariants = roofTints.map(
    (tint) =>
      new THREE.MeshStandardMaterial({
        map: cloneRep(tex.roofTilesDiff, 3.5, 2.5),
        normalMap: cloneRep(tex.roofTilesNor, 3.5, 2.5),
        normalScale: new THREE.Vector2(0.6, 0.6),
        color: tint,
        roughness: 0.86,
      }),
  );

  const shutterVariants = [0x2f533a, 0x722d29, 0x4b3b2c, 0x354d59].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 }),
  );

  const windowMat = new THREE.MeshStandardMaterial({
    map: tex.windowChalet,
    roughness: 0.22,
    metalness: 0.18,
  });

  const doorMat = new THREE.MeshStandardMaterial({
    map: cloneRep(tex.barnWoodDiff, 1, 1.4),
    color: 0x6b472d,
    roughness: 0.78,
  });

  const flowerRed = new THREE.MeshStandardMaterial({ color: 0xc92c34, roughness: 0.75 });
  const flowerPink = new THREE.MeshStandardMaterial({ color: 0xde6486, roughness: 0.75 });
  const foliageBox = new THREE.MeshStandardMaterial({ color: 0x315c2c, roughness: 0.85 });
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.45, metalness: 0.75 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd4a644, roughness: 0.3, metalness: 0.8 });
  const firewood = new THREE.MeshStandardMaterial({
    map: tex.pineBarkDiff,
    color: 0x9b7955,
    roughness: 0.9,
  });

  // Procedural crisp Swiss church tower clock face texture (with safe fallback in headless tests)
  let clockFace: THREE.MeshStandardMaterial;
  if (typeof document !== 'undefined') {
    const clockCanvas = document.createElement('canvas');
    clockCanvas.width = 256;
    clockCanvas.height = 256;
    const ctx = clockCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#252932';
      ctx.beginPath();
      ctx.arc(128, 128, 122, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d9b154';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.fillStyle = '#f6f1e6';
      ctx.beginPath();
      ctx.arc(128, 128, 108, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#222222';
      for (let h = 0; h < 12; h++) {
        const a = (h / 12) * Math.PI * 2;
        ctx.lineWidth = h % 3 === 0 ? 6 : 3;
        ctx.beginPath();
        ctx.moveTo(128 + Math.sin(a) * 80, 128 - Math.cos(a) * 80);
        ctx.lineTo(128 + Math.sin(a) * 100, 128 - Math.cos(a) * 100);
        ctx.stroke();
      }
      ctx.strokeStyle = '#1b1d22';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 - 46, 128 - 28);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + 56, 128 - 48);
      ctx.stroke();
      ctx.fillStyle = '#d9b154';
      ctx.beginPath();
      ctx.arc(128, 128, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    const clockTex = new THREE.CanvasTexture(clockCanvas);
    clockTex.colorSpace = THREE.SRGBColorSpace;
    clockFace = new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.45 });
  } else {
    clockFace = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.45 });
  }

  return {
    stone,
    plaster,
    woodVariants,
    roofVariants,
    shutterVariants,
    windowMat,
    doorMat,
    flowerRed,
    flowerPink,
    foliageBox,
    metalDark,
    brass,
    firewood,
    clockFace,
  };
}

/** Helper to create a realistic extruded triangular gable wall matching roof slope */
function createGableGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/** Adds traditional Swiss window + open wooden shutters + wooden geranium flower box */
function addChaletWindow(
  parent: THREE.Group,
  mats: ChaletStyleMaterials,
  shutterMat: THREE.MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  rotY: number,
  withFlowerBox: boolean,
  flowerVariant: number,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const pane = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.12, 0.08), mats.windowMat);
  g.add(pane);

  // Louvered wooden shutters on left and right
  const shutterGeo = new THREE.BoxGeometry(0.44, 1.12, 0.06);
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(shutterGeo, shutterMat);
    sh.position.set(s * 0.72, 0, 0.02);
    sh.rotation.y = -s * 0.14;
    sh.castShadow = true;
    g.add(sh);
  }

  // Sill & colorful red/pink Alpine geranium box
  const sill = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.18), mats.woodVariants[1]);
  sill.position.set(0, -0.59, 0.05);
  g.add(sill);

  if (withFlowerBox) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.24), mats.woodVariants[0]);
    box.position.set(0, -0.55, 0.17);
    box.castShadow = true;
    g.add(box);

    const greens = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.16, 0.22), mats.foliageBox);
    greens.position.set(0, -0.40, 0.17);
    g.add(greens);

    const flowerMat = flowerVariant % 2 === 0 ? mats.flowerRed : mats.flowerPink;
    const bloomGeo = new THREE.DodecahedronGeometry(0.085, 0);
    for (let i = -3; i <= 3; i++) {
      const bloom = new THREE.Mesh(bloomGeo, flowerMat);
      bloom.position.set(i * 0.14, -0.32 + (Math.abs(i) % 2) * 0.04, 0.20 + (i % 2) * 0.04);
      g.add(bloom);
    }
  }

  parent.add(g);
}

/**
 * Builds one of 4 authentic Bernese Oberland Swiss Chalet architectural styles!
 */
export function buildSwissChalet(
  mats: ChaletStyleMaterials,
  variant: number,
  width: number,
  depth: number,
): THREE.Group {
  const g = new THREE.Group();
  const woodMat = mats.woodVariants[variant % mats.woodVariants.length];
  const darkBeamMat = mats.woodVariants[(variant + 3) % mats.woodVariants.length];
  const roofMat = mats.roofVariants[variant % mats.roofVariants.length];
  const shutterMat = mats.shutterVariants[variant % mats.shutterVariants.length];
  const groundMat = variant % 2 === 0 ? mats.plaster : mats.stone;

  const groundH = 2.65 + (variant % 2) * 0.25;
  const upperH = 2.55 + ((variant + 1) % 2) * 0.35;
  const gableH = 2.15 + width * 0.12;
  const wallTopY = groundH + upperH;

  // Deep foundation plinth so building never floats on alpine slopes
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.22, 2.2, depth + 0.22), mats.stone);
  plinth.position.y = -0.95;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Ground floor (plaster or Alpine stone masonry)
  const groundFloor = new THREE.Mesh(new THREE.BoxGeometry(width, groundH, depth), groundMat);
  groundFloor.position.y = groundH * 0.5;
  groundFloor.castShadow = true;
  groundFloor.receiveShadow = true;
  g.add(groundFloor);

  // Upper floor (classic overhanging dark timber story!)
  const upperW = width + 0.34;
  const upperD = depth + 0.34;
  const upperFloor = new THREE.Mesh(new THREE.BoxGeometry(upperW, upperH, upperD), woodMat);
  upperFloor.position.y = groundH + upperH * 0.5;
  upperFloor.castShadow = true;
  upperFloor.receiveShadow = true;
  g.add(upperFloor);

  // Decorative horizontal timber belly belt & corner timber posts
  const belt = new THREE.Mesh(new THREE.BoxGeometry(upperW + 0.12, 0.22, upperD + 0.12), darkBeamMat);
  belt.position.y = groundH + 0.08;
  g.add(belt);

  // Triangular wooden gable end walls
  const gableMesh = new THREE.Mesh(createGableGeometry(upperW, gableH, upperD), woodMat);
  gableMesh.position.y = wallTopY;
  gableMesh.castShadow = true;
  gableMesh.receiveShadow = true;
  g.add(gableMesh);

  // Wide sweeping Swiss overhanging pitched roof (deep eaves!)
  const eaveSide = 1.15;
  const eaveFront = 1.28;
  const halfSpan = upperW * 0.5 + eaveSide;
  const slopeLen = Math.hypot(halfSpan, gableH * (halfSpan / (upperW * 0.5)));
  const slopeAngle = Math.atan2(gableH, upperW * 0.5);
  const roofLen = upperD + eaveFront * 2;
  const ridgeY = wallTopY + gableH + 0.12;

  const slopeGeo = new THREE.BoxGeometry(slopeLen, 0.22, roofLen);
  for (const side of [-1, 1]) {
    const roofPlane = new THREE.Mesh(slopeGeo, roofMat);
    roofPlane.position.set(
      side * Math.cos(slopeAngle) * (slopeLen * 0.5),
      ridgeY - Math.sin(slopeAngle) * (slopeLen * 0.5),
      0,
    );
    roofPlane.rotation.z = -side * slopeAngle;
    roofPlane.castShadow = true;
    roofPlane.receiveShadow = true;
    g.add(roofPlane);
  }

  // Ridge beam & exposed decorative gable rafters / brackets
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, roofLen + 0.2), darkBeamMat);
  ridgeBeam.position.set(0, ridgeY + 0.06, 0);
  g.add(ridgeBeam);

  for (const zSign of [-1, 1]) {
    for (const frac of [-0.6, -0.3, 0.3, 0.6]) {
      const rx = upperW * 0.5 * frac;
      const ry = wallTopY + gableH * (1 - Math.abs(frac)) - 0.18;
      const purlin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 1.35), darkBeamMat);
      purlin.position.set(rx, ry, zSign * (upperD * 0.5 + 0.52));
      purlin.castShadow = true;
      g.add(purlin);
    }
  }

  // Full-width traditional front wooden balcony with carved balustrade & flower boxes
  const balcDepth = 1.15;
  const balcZ = upperD * 0.5 + balcDepth * 0.5;
  const balcFloor = new THREE.Mesh(new THREE.BoxGeometry(upperW + 0.15, 0.16, balcDepth), darkBeamMat);
  balcFloor.position.set(0, groundH + 0.08, balcZ);
  balcFloor.castShadow = true;
  balcFloor.receiveShadow = true;
  g.add(balcFloor);

  // Balcony support corbels
  for (const bx of [-upperW * 0.42, 0, upperW * 0.42]) {
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, balcDepth * 0.85), darkBeamMat);
    corbel.position.set(bx, groundH - 0.16, upperD * 0.5 + balcDepth * 0.4);
    g.add(corbel);
  }

  // Balcony railing + vertical balusters + geranium planters
  const railZ = upperD * 0.5 + balcDepth - 0.08;
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(upperW + 0.18, 0.1, 0.12), darkBeamMat);
  topRail.position.set(0, groundH + 1.04, railZ);
  g.add(topRail);

  const balusterCount = Math.max(8, Math.floor(upperW * 2.1));
  const balGeo = new THREE.BoxGeometry(0.11, 0.86, 0.06);
  for (let i = 0; i <= balusterCount; i++) {
    const bx = -upperW * 0.48 + (i / balusterCount) * (upperW * 0.96);
    const bal = new THREE.Mesh(balGeo, woodMat);
    bal.position.set(bx, groundH + 0.58, railZ);
    bal.castShadow = true;
    g.add(bal);
  }

  // Geranium boxes mounted along balcony railing
  const flowerMat = variant % 2 === 0 ? mats.flowerRed : mats.flowerPink;
  const boxCount = 2;
  for (let b = 0; b < boxCount; b++) {
    const bx = (b === 0 ? -1 : 1) * upperW * 0.26;
    const pBox = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.26), darkBeamMat);
    pBox.position.set(bx, groundH + 1.0, railZ + 0.14);
    g.add(pBox);
    const pLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.18, 0.25), mats.foliageBox);
    pLeaf.position.set(bx, groundH + 1.15, railZ + 0.14);
    g.add(pLeaf);
    for (let f = -3; f <= 3; f++) {
      const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.1, 0), flowerMat);
      fl.position.set(bx + f * 0.2, groundH + 1.24 + (Math.abs(f) % 2) * 0.05, railZ + 0.16);
      g.add(fl);
    }
  }

  // Stone chimney rising through the roof
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.2, 0.75), mats.stone);
  chimney.position.set(width * 0.22, ridgeY + 0.2, -depth * 0.16);
  chimney.castShadow = true;
  g.add(chimney);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.92), mats.stone);
  cap.position.set(width * 0.22, ridgeY + 1.32, -depth * 0.16);
  g.add(cap);

  // Heavy wooden front door + stone threshold step + neatly stacked Alpine firewood pile!
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.08, 0.12), mats.doorMat);
  door.position.set(0, 1.04, depth * 0.5 + 0.04);
  g.add(door);
  const doorStep = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.65), mats.stone);
  doorStep.position.set(0, 0.11, depth * 0.5 + 0.3);
  g.add(doorStep);

  // Stacked firewood rack along ground floor wall (iconic Swiss chalet detail!)
  const woodPile = new THREE.Group();
  woodPile.position.set(width * 0.5 + 0.34, 0, depth * 0.12);
  const logGeo = new THREE.CylinderGeometry(0.085, 0.09, 0.56, 7);
  logGeo.rotateZ(Math.PI / 2);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const log = new THREE.Mesh(logGeo, mats.firewood);
      log.position.set(0, 0.1 + row * 0.16, (col - 2) * 0.18 + (row % 2) * 0.06);
      log.castShadow = true;
      woodPile.add(log);
    }
  }
  g.add(woodPile);

  // Front, side, and back chalet windows with shutters & flowers
  addChaletWindow(g, mats, shutterMat, -width * 0.31, 1.48, depth * 0.5 + 0.04, 0, true, variant);
  addChaletWindow(g, mats, shutterMat, width * 0.31, 1.48, depth * 0.5 + 0.04, 0, true, variant + 1);
  addChaletWindow(g, mats, shutterMat, -upperW * 0.27, groundH + 1.35, upperD * 0.5 + 0.04, 0, false, variant);
  addChaletWindow(g, mats, shutterMat, upperW * 0.27, groundH + 1.35, upperD * 0.5 + 0.04, 0, false, variant);

  // Side windows
  for (const s of [-1, 1]) {
    addChaletWindow(g, mats, shutterMat, s * (width * 0.5 + 0.04), 1.48, -depth * 0.18, s * Math.PI * 0.5, true, variant + 1);
    addChaletWindow(g, mats, shutterMat, s * (upperW * 0.5 + 0.04), groundH + 1.35, depth * 0.16, s * Math.PI * 0.5, true, variant);
    addChaletWindow(g, mats, shutterMat, s * (upperW * 0.5 + 0.04), groundH + 1.35, -depth * 0.22, s * Math.PI * 0.5, true, variant + 1);
  }
  // Back windows
  addChaletWindow(g, mats, shutterMat, -width * 0.25, groundH + 1.35, -upperD * 0.5 - 0.04, Math.PI, true, variant);
  addChaletWindow(g, mats, shutterMat, width * 0.25, groundH + 1.35, -upperD * 0.5 - 0.04, Math.PI, true, variant + 1);

  return g;
}

/**
 * Builds the iconic Swiss Alpine village church with a tall 22m clock steeple (360° map landmark!).
 */
export function buildSwissChurch(mats: ChaletStyleMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = 'SwissVillageChurch';

  // Stone plinth foundation
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.4, 2.2, 16.4), mats.stone);
  plinth.position.y = -0.9;
  g.add(plinth);

  // Plastered white Alpine nave
  const naveW = 8.6;
  const naveH = 6.2;
  const naveD = 14.5;
  const nave = new THREE.Mesh(new THREE.BoxGeometry(naveW, naveH, naveD), mats.plaster);
  nave.position.set(0, naveH * 0.5, 0);
  nave.castShadow = true;
  nave.receiveShadow = true;
  g.add(nave);

  // Stone corner buttresses
  for (const sx of [-1, 1]) {
    for (const sz of [-5.8, -1.8, 2.2, 6.2]) {
      const but = new THREE.Mesh(new THREE.BoxGeometry(0.55, naveH * 0.88, 0.72), mats.stone);
      but.position.set(sx * (naveW * 0.5 + 0.18), naveH * 0.44, sz);
      but.castShadow = true;
      g.add(but);
    }
  }

  // Pitched nave roof
  const gableH = 3.6;
  const gable = new THREE.Mesh(createGableGeometry(naveW, gableH, naveD), mats.plaster);
  gable.position.y = naveH;
  gable.castShadow = true;
  g.add(gable);

  const halfSpan = naveW * 0.5 + 0.85;
  const slopeAngle = Math.atan2(gableH, naveW * 0.5);
  const slopeLen = Math.hypot(halfSpan, gableH * (halfSpan / (naveW * 0.5)));
  const roofGeo = new THREE.BoxGeometry(slopeLen, 0.24, naveD + 1.4);
  for (const side of [-1, 1]) {
    const rp = new THREE.Mesh(roofGeo, mats.roofVariants[2]);
    rp.position.set(
      side * Math.cos(slopeAngle) * slopeLen * 0.5,
      naveH + gableH + 0.1 - Math.sin(slopeAngle) * slopeLen * 0.5,
      0,
    );
    rp.rotation.z = -side * slopeAngle;
    rp.castShadow = true;
    rp.receiveShadow = true;
    g.add(rp);
  }

  // Tall Swiss Bell Tower rising gracefully on the north-front end!
  const towerW = 3.8;
  const towerH = 14.6;
  const towerZ = -naveD * 0.5 + 1.6;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(towerW, towerH, towerW), mats.plaster);
  tower.position.set(0, towerH * 0.5, towerZ);
  tower.castShadow = true;
  tower.receiveShadow = true;
  g.add(tower);

  // Stone tower base & trim bands
  const towerBase = new THREE.Mesh(new THREE.BoxGeometry(towerW + 0.24, 3.2, towerW + 0.24), mats.stone);
  towerBase.position.set(0, 1.6, towerZ);
  g.add(towerBase);

  // Clock faces on all 4 sides of the steeple
  const clockGeo = new THREE.CylinderGeometry(0.88, 0.88, 0.08, 24);
  clockGeo.rotateX(Math.PI / 2);
  const clockPositions: Array<[number, number, number, number]> = [
    [0, 10.6, towerZ + towerW * 0.5 + 0.05, 0],
    [0, 10.6, towerZ - towerW * 0.5 - 0.05, Math.PI],
    [towerW * 0.5 + 0.05, 10.6, towerZ, Math.PI * 0.5],
    [-towerW * 0.5 - 0.05, 10.6, towerZ, -Math.PI * 0.5],
  ];
  for (const [cx, cy, cz, ry] of clockPositions) {
    const cf = new THREE.Mesh(clockGeo, mats.clockFace);
    cf.position.set(cx, cy, cz);
    cf.rotation.y = ry;
    g.add(cf);
  }

  // Belfry open timber arch windows + hanging bronze Alpine church bell
  const belfryY = 13.0;
  const belfryArchMat = new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.9 });
  for (const [bx, bz, ry] of [
    [0, towerZ + towerW * 0.5 + 0.04, 0],
    [0, towerZ - towerW * 0.5 - 0.04, 0],
    [towerW * 0.5 + 0.04, towerZ, Math.PI * 0.5],
    [-towerW * 0.5 - 0.04, towerZ, Math.PI * 0.5],
  ]) {
    const arch = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.9, 0.12), belfryArchMat);
    arch.position.set(bx, belfryY, bz);
    arch.rotation.y = ry;
    g.add(arch);
  }

  // Tall graceful Swiss copper/slate spire (~22.8m total height!)
  const spireMat = new THREE.MeshStandardMaterial({ color: 0x455a52, roughness: 0.58, metalness: 0.25 });
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.65, 8.2, 4), spireMat);
  spire.rotation.y = Math.PI * 0.25;
  spire.position.set(0, towerH + 4.05, towerZ);
  spire.castShadow = true;
  g.add(spire);

  // Brass finial & cross atop the spire
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.5, 8), mats.brass);
  finial.position.set(0, towerH + 8.6, towerZ);
  g.add(finial);
  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.09, 0.09), mats.brass);
  crossBar.position.set(0, towerH + 8.95, towerZ);
  g.add(crossBar);

  // Tall arched church doors facing village square (+Z)
  const portal = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.1, 0.24), mats.doorMat);
  portal.position.set(0, 1.55, naveD * 0.5 + 0.05);
  g.add(portal);
  const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 1.5), mats.roofVariants[2]);
  porchRoof.position.set(0, 3.45, naveD * 0.5 + 0.72);
  porchRoof.rotation.x = 0.25;
  porchRoof.castShadow = true;
  g.add(porchRoof);

  // Tall side church windows
  for (const sx of [-1, 1]) {
    for (const wz of [-3.8, 0.2, 4.2]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 1.15), mats.windowMat);
      win.position.set(sx * (naveW * 0.5 + 0.04), 3.4, wz);
      g.add(win);
    }
  }

  return g;
}

/**
 * Builds a rustic farm outbuilding / woodshed / hayloft (visually distinct from the hidden target barn!).
 */
export function buildFarmOutbuilding(mats: ChaletStyleMaterials, variant: number): THREE.Group {
  const g = new THREE.Group();
  const w = 4.6 + (variant % 3) * 0.7;
  const d = 5.4 + ((variant + 1) % 2) * 1.0;
  const h = 2.85;
  const woodMat = mats.woodVariants[(variant + 1) % mats.woodVariants.length];
  const roofMat = mats.roofVariants[(variant + 2) % mats.roofVariants.length];

  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 1.8, d + 0.16), mats.stone);
  base.position.y = -0.65;
  g.add(base);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
  body.position.y = h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const gableH = 1.55;
  const gable = new THREE.Mesh(createGableGeometry(w, gableH, d), woodMat);
  gable.position.y = h;
  gable.castShadow = true;
  g.add(gable);

  const halfSpan = w * 0.5 + 0.6;
  const ang = Math.atan2(gableH, w * 0.5);
  const sLen = Math.hypot(halfSpan, gableH * (halfSpan / (w * 0.5)));
  const rGeo = new THREE.BoxGeometry(sLen, 0.18, d + 1.1);
  for (const s of [-1, 1]) {
    const rp = new THREE.Mesh(rGeo, roofMat);
    rp.position.set(s * Math.cos(ang) * sLen * 0.5, h + gableH + 0.08 - Math.sin(ang) * sLen * 0.5, 0);
    rp.rotation.z = -s * ang;
    rp.castShadow = true;
    rp.receiveShadow = true;
    g.add(rp);
  }

  // Closed bolted double shed door (NO carved duck emblem, NOT enterable)
  const closedDoor = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.05, 0.12), mats.doorMat);
  closedDoor.position.set(0, 1.05, d * 0.5 + 0.04);
  g.add(closedDoor);
  const ironBar = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.1, 0.16), mats.metalDark);
  ironBar.position.set(0, 1.12, d * 0.5 + 0.06);
  g.add(ironBar);

  return g;
}

/** Traditional Swiss village square stone fountain with central water pillar & flower accents */
export function buildVillageFountain(mats: ChaletStyleMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = 'VillageStoneFountain';

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.55, 0.35, 8), mats.stone);
  base.position.y = 0.175;
  base.receiveShadow = true;
  g.add(base);

  const outerWall = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.15, 0.92, 8), mats.stone);
  outerWall.position.y = 0.72;
  outerWall.castShadow = true;
  outerWall.receiveShadow = true;
  g.add(outerWall);

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x4b99ab,
    roughness: 0.14,
    metalness: 0.15,
    transparent: true,
    opacity: 0.86,
  });
  const water = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.78, 0.1, 16), waterMat);
  water.position.y = 1.08;
  g.add(water);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.5, 8), mats.stone);
  pillar.position.y = 1.5;
  pillar.castShadow = true;
  g.add(pillar);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mats.stone);
  cap.position.y = 2.82;
  g.add(cap);

  for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.55, 8), mats.brass);
    spout.rotation.z = Math.PI * 0.5;
    spout.rotation.y = ang;
    spout.position.set(Math.cos(ang) * 0.45, 2.02, -Math.sin(ang) * 0.45);
    g.add(spout);
  }

  return g;
}

/** Rustic Alpine wooden footbridge spanning the mountain stream */
export function buildWoodenBridge(
  mats: ChaletStyleMaterials,
  width: number,
  length: number,
): THREE.Group {
  const g = new THREE.Group();
  const wood = mats.woodVariants[1];
  const darkWood = mats.woodVariants[3];

  // Stone bank abutments
  for (const sz of [-1, 1]) {
    const abut = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 1.5, 1.2), mats.stone);
    abut.position.set(0, -0.55, sz * (length * 0.5 - 0.35));
    abut.receiveShadow = true;
    g.add(abut);
  }

  // Arched heavy timber deck planks
  const plankCount = 22;
  const plankGeo = new THREE.BoxGeometry(width, 0.14, length / plankCount - 0.04);
  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const z = -length * 0.5 + t * length;
    const archY = Math.cos((t - 0.5) * Math.PI) * 0.38;
    const plank = new THREE.Mesh(plankGeo, wood);
    plank.position.set(0, archY, z);
    plank.castShadow = true;
    plank.receiveShadow = true;
    g.add(plank);
  }

  // Side timber stringers & sturdy handrail posts (low enough to jump/fly over, natural handrails)
  for (const sx of [-1, 1]) {
    const rx = sx * (width * 0.5 - 0.12);
    const postCount = 6;
    for (let i = 0; i <= postCount; i++) {
      const t = i / postCount;
      const z = -length * 0.5 + t * length;
      const archY = Math.cos((t - 0.5) * Math.PI) * 0.38;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), darkWood);
      post.position.set(rx, archY + 0.52, z);
      post.castShadow = true;
      g.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, length + 0.2), darkWood);
    rail.position.set(rx, 1.22, 0);
    rail.castShadow = true;
    g.add(rail);
  }

  return g;
}

/** Wooden village bench */
export function buildWoodenBench(mats: ChaletStyleMaterials): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.52), mats.woodVariants[0]);
  seat.position.y = 0.48;
  seat.castShadow = true;
  seat.receiveShadow = true;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.42, 0.08), mats.woodVariants[0]);
  back.position.set(0, 0.78, -0.22);
  back.rotation.x = -0.14;
  back.castShadow = true;
  g.add(back);
  for (const sx of [-0.68, 0.68]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.48), mats.metalDark);
    leg.position.set(sx, 0.24, 0);
    g.add(leg);
  }
  return g;
}

/** Wrought-iron Swiss street lantern post */
export function buildStreetLamp(mats: ChaletStyleMaterials): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 3.4, 8), mats.metalDark);
  pole.position.y = 1.7;
  pole.castShadow = true;
  g.add(pole);
  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.13, 0.42, 6),
    new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd27d, emissiveIntensity: 0.45, roughness: 0.2 }),
  );
  lanternGlass.position.y = 3.55;
  g.add(lanternGlass);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.22, 6), mats.metalDark);
  roof.position.y = 3.86;
  g.add(roof);
  return g;
}
