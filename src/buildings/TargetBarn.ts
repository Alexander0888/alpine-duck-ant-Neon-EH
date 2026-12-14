import * as THREE from 'three';
import { type BarnSpotConfig, GAME_CONFIG } from '../config/gameConfig';
import { type LoadedAssets } from '../core/AssetManager';
import { CollisionWorld } from '../physics/CollisionWorld';
import { TerrainSystem } from '../terrain/TerrainSystem';

export class TargetBarn {
  public readonly root = new THREE.Group();
  private readonly roofAndUpperGroup = new THREE.Group();
  private roofFade = 0; // 0 = opaque roof, 1 = hidden for clear interior visibility

  private readonly wallMat: THREE.MeshStandardMaterial;
  private readonly roofMat: THREE.MeshStandardMaterial;
  private readonly beamMat: THREE.MeshStandardMaterial;
  private readonly hayMat: THREE.MeshStandardMaterial;
  private readonly crateMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly duckCarvingMat: THREE.MeshStandardMaterial;
  private readonly ironMat: THREE.MeshStandardMaterial;
  private readonly sunbeamMat: THREE.MeshBasicMaterial;

  constructor(assets: LoadedAssets) {
    this.root.name = 'TargetHiddenBarn';
    this.roofAndUpperGroup.name = 'BarnRoofAdaptiveGroup';

    const rep = (t: THREE.Texture, rx: number, ry: number) => {
      const c = t.clone();
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      return c;
    };

    this.wallMat = new THREE.MeshStandardMaterial({
      map: rep(assets.textures.barnWoodDiff, 2.5, 1.5),
      normalMap: rep(assets.textures.barnWoodNor, 2.5, 1.5),
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0x8b7660,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });

    this.roofMat = new THREE.MeshStandardMaterial({
      map: rep(assets.textures.barnWoodDiff, 3, 2),
      normalMap: rep(assets.textures.barnWoodNor, 3, 2),
      color: 0x625447,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });

    this.beamMat = new THREE.MeshStandardMaterial({
      map: rep(assets.textures.chaletWoodDiff, 1, 2),
      color: 0x563f2c,
      roughness: 0.86,
    });

    this.hayMat = new THREE.MeshStandardMaterial({
      map: assets.textures.hayDiff,
      normalMap: assets.textures.hayNor,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.95,
    });

    this.crateMat = new THREE.MeshStandardMaterial({
      map: rep(assets.textures.chaletWoodDiff, 1, 1),
      color: 0x9c7b52,
      roughness: 0.88,
    });

    this.stoneMat = new THREE.MeshStandardMaterial({
      map: rep(assets.textures.chaletStoneDiff, 3, 1),
      roughness: 0.92,
    });

    this.duckCarvingMat = new THREE.MeshStandardMaterial({
      map: assets.textures.barnDuckCarving,
      roughness: 0.8,
      metalness: 0.02,
    });

    this.ironMat = new THREE.MeshStandardMaterial({
      color: 0x2a2928,
      roughness: 0.55,
      metalness: 0.72,
    });

    this.sunbeamMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b8,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.buildGeometry(assets);
  }

  private buildGeometry(assets: LoadedAssets): void {
    const W = GAME_CONFIG.barn.width; // 5.2m
    const L = GAME_CONFIG.barn.length; // 7.2m
    const wallH = 3.1;
    const gableH = 1.65;
    const wallT = 0.22;
    const doorW = 1.85;
    const doorH = 2.25;

    // 1. Stone foundation & wooden interior floor flush with terrain
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 1.8, L + 0.3), this.stoneMat);
    foundation.position.y = -0.92;
    foundation.receiveShadow = true;
    this.root.add(foundation);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.08, L - 0.1), this.beamMat);
    floor.position.y = 0.02;
    floor.receiveShadow = true;
    this.root.add(floor);

    // 2. Solid wooden side & back walls
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, wallH, wallT), this.wallMat);
    backWall.position.set(0, wallH * 0.5, -L * 0.5 + wallT * 0.5);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.root.add(backWall);

    for (const side of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, L), this.wallMat);
      sideWall.position.set(side * (W * 0.5 - wallT * 0.5), wallH * 0.5, 0);
      sideWall.castShadow = true;
      sideWall.receiveShadow = true;
      this.root.add(sideWall);
    }

    // Front wall (+Z) with generous ajar doorway opening in the center!
    const frontSideW = (W - doorW) * 0.5;
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(frontSideW, wallH, wallT), this.wallMat);
      panel.position.set(side * (doorW * 0.5 + frontSideW * 0.5), wallH * 0.5, L * 0.5 - wallT * 0.5);
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.root.add(panel);
    }

    // Header lintel above doorway
    const lintelH = wallH - doorH;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, lintelH, wallT), this.wallMat);
    lintel.position.set(0, doorH + lintelH * 0.5, L * 0.5 - wallT * 0.5);
    lintel.castShadow = true;
    this.root.add(lintel);

    // Heavy timber door posts & crossbeam
    for (const side of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.16, doorH + 0.1, 0.28), this.beamMat);
      jamb.position.set(side * (doorW * 0.5), doorH * 0.5, L * 0.5 - 0.08);
      jamb.castShadow = true;
      this.root.add(jamb);
    }
    const doorBeam = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.34, 0.18, 0.3), this.beamMat);
    doorBeam.position.set(0, doorH + 0.06, L * 0.5 - 0.08);
    this.root.add(doorBeam);

    // 3. AJAR WOODEN BARN DOOR WITH HAND-CARVED DUCK EMBLEM!
    // Swung invitingly open outward ~58 degrees on the left hinge so the player sees the carved duck cleanly!
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-doorW * 0.5, 0, L * 0.5);
    doorPivot.rotation.y = -1.02; // Ajar outward!
    this.root.add(doorPivot);

    const doorLeafW = doorW * 0.72;
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorLeafW, doorH - 0.06, 0.1), this.wallMat);
    doorLeaf.position.set(doorLeafW * 0.5, (doorH - 0.06) * 0.5, 0.05);
    doorLeaf.castShadow = true;
    doorLeaf.receiveShadow = true;
    doorPivot.add(doorLeaf);

    // Rustic Z-brace framing on door
    const braceTop = new THREE.Mesh(new THREE.BoxGeometry(doorLeafW - 0.08, 0.12, 0.14), this.beamMat);
    braceTop.position.set(doorLeafW * 0.5, doorH - 0.32, 0.05);
    const braceBot = new THREE.Mesh(new THREE.BoxGeometry(doorLeafW - 0.08, 0.12, 0.14), this.beamMat);
    braceBot.position.set(doorLeafW * 0.5, 0.32, 0.05);
    doorPivot.add(braceTop, braceBot);

    // Iron strap hinges
    for (const hy of [0.45, doorH - 0.45]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.15), this.ironMat);
      hinge.position.set(0.22, hy, 0.05);
      doorPivot.add(hinge);
    }

    // THE DISTINCTIVE CARVED DUCK EMBLEM ON THE DOOR (visible on both faces of door + header plaque!)
    const duckPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.045), this.duckCarvingMat);
    duckPlaque.position.set(doorLeafW * 0.54, 1.25, 0.11);
    doorPivot.add(duckPlaque);

    // Subtle second carved duck wood plaque right beside the right doorway frame at low duck eye-level!
    const sidePlaque = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.05), this.duckCarvingMat);
    sidePlaque.position.set(doorW * 0.5 + 0.58, 1.12, L * 0.5 + 0.03);
    this.root.add(sidePlaque);

    // 4. EXPOSED INTERIOR TIMBER BEAMS & POSTS
    for (const sx of [-1, 1]) {
      for (const pz of [-L * 0.46, -L * 0.14, L * 0.18, L * 0.46]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, wallH, 0.2), this.beamMat);
        post.position.set(sx * (W * 0.5 - 0.22), wallH * 0.5, pz);
        post.castShadow = true;
        this.root.add(post);
      }
    }

    // 5. ADAPTIVE ROOF, GABLES & OVERHEAD BEAMS (fade cleanly when duck steps inside!)
    for (const pz of [-L * 0.22, L * 0.18]) {
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(W - 0.25, 0.22, 0.2), this.beamMat);
      crossBeam.position.set(0, wallH - 0.12, pz);
      this.roofAndUpperGroup.add(crossBeam);
    }

    // Triangular front and back gables
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-W * 0.5, 0);
    gableShape.lineTo(W * 0.5, 0);
    gableShape.lineTo(0, gableH);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: wallT, bevelEnabled: false });
    for (const sz of [-1, 1]) {
      const gWall = new THREE.Mesh(gableGeo, this.wallMat);
      gWall.position.set(0, wallH, sz * (L * 0.5 - wallT * 0.5) - wallT * 0.5);
      gWall.castShadow = true;
      this.roofAndUpperGroup.add(gWall);
    }

    // Pitched weathered timber roof slopes with deep Alpine eaves
    const eaveX = 0.65;
    const eaveZ = 0.72;
    const halfSpan = W * 0.5 + eaveX;
    const ang = Math.atan2(gableH, W * 0.5);
    const slopeLen = Math.hypot(halfSpan, gableH * (halfSpan / (W * 0.5)));
    const roofLen = L + eaveZ * 2;
    const ridgeY = wallH + gableH + 0.08;

    const rGeo = new THREE.BoxGeometry(slopeLen, 0.18, roofLen);
    for (const side of [-1, 1]) {
      const rp = new THREE.Mesh(rGeo, this.roofMat);
      rp.position.set(
        side * Math.cos(ang) * slopeLen * 0.5,
        ridgeY - Math.sin(ang) * slopeLen * 0.5,
        0,
      );
      rp.rotation.z = -side * ang;
      rp.castShadow = true;
      rp.receiveShadow = true;
      this.roofAndUpperGroup.add(rp);
    }
    this.root.add(this.roofAndUpperGroup);

    // 6. FULL COZY INTERIOR: HAY BALES, HIDING ALCOVE, CRATES, FARM TOOLS & SUNBEAMS!
    const cloneBale = (x: number, y: number, z: number, rotY: number, scale = 1.0) => {
      const bale = assets.models.hayBale.scene.clone(true);
      bale.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          if ((m.material as THREE.MeshStandardMaterial)?.name === 'HayMat') {
            m.material = this.hayMat;
          }
        }
      });
      bale.position.set(x, y, z);
      bale.rotation.y = rotY;
      bale.scale.setScalar(scale);
      this.root.add(bale);
    };

    // Main interior hay bale barrier across left-center & center-rear:
    // Leaves a clear cozy walkway along the right interior wall into the sheltered rear alcove (z = -2.2..-3.2)!
    cloneBale(-1.2, 0.04, -0.75, 0.08, 0.96);
    cloneBale(0.15, 0.04, -0.85, -0.06, 0.96);
    cloneBale(-0.85, 1.32, -0.9, 0.2, 0.84); // Second bale stacked on top for genuine full-height cover!

    // Loose golden hay bed tucked organically inside the rear hiding nook!
    const hayBedGeo = new THREE.SphereGeometry(1.55, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);
    const hayBed = new THREE.Mesh(hayBedGeo, this.hayMat);
    hayBed.scale.set(1.05, 0.22, 0.92);
    hayBed.position.set(-0.4, 0.03, -2.55);
    hayBed.receiveShadow = true;
    this.root.add(hayBed);

    // Extra side hay bales & wooden crates inside for authentic Swiss barn interior!
    cloneBale(-1.65, 0.04, 1.45, 1.45, 0.72);
    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.82, 0.85), this.crateMat);
    crate1.position.set(1.85, 0.45, 1.75);
    crate1.rotation.y = 0.15;
    crate1.castShadow = true;
    crate1.receiveShadow = true;
    this.root.add(crate1);

    const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.62, 0.65), this.crateMat);
    crate2.position.set(1.9, 1.15, 1.8);
    crate2.rotation.y = -0.35;
    crate2.castShadow = true;
    this.root.add(crate2);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.95, 12), this.beamMat);
    barrel.position.set(1.85, 0.52, -2.6);
    barrel.castShadow = true;
    this.root.add(barrel);

    // Warm sunlit shafts slanting diagonally through wooden plank chinks into the barn interior!
    for (let i = 0; i < 3; i++) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 4.4), this.sunbeamMat);
      beam.position.set(-0.9 + i * 0.95, 1.85, -1.6 + i * 1.1);
      beam.rotation.set(0.35, 0.45, -0.38);
      beam.renderOrder = 3;
      this.root.add(beam);
    }

    // 7. SUBTLE EXTERIOR ENVIRONMENTAL CLUES (organic scattered hay mounds, wooden crate, leaning farm wheel!)
    const hayScatterGeo = new THREE.SphereGeometry(0.68, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
    const exteriorHayCoords: Array<[number, number, number, number]> = [
      [1.2, 0.01, L * 0.5 + 1.1, 1.1],
      [-0.7, 0.01, L * 0.5 + 2.4, 0.92],
      [0.45, 0.01, L * 0.5 + 4.2, 0.78],
      [-0.3, 0.01, L * 0.5 + 6.5, 0.65],
      [1.7, 0.01, L * 0.5 + 0.6, 0.85],
    ];
    for (const [hx, hy, hz, sc] of exteriorHayCoords) {
      const clump = new THREE.Mesh(hayScatterGeo, this.hayMat);
      clump.position.set(hx, hy, hz);
      clump.scale.set(1.15 * sc, 0.24 * sc, 0.88 * sc);
      clump.receiveShadow = true;
      this.root.add(clump);
    }

    // Wooden wagon wheel leaning casually against the right exterior wall
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(W * 0.5 + 0.16, 0.58, L * 0.25);
    wheelGroup.rotation.set(0, Math.PI * 0.5, -0.18);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 8, 16), this.beamMat);
    rim.castShadow = true;
    wheelGroup.add(rim);
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.06, 6), this.beamMat);
      spoke.rotation.z = (s / 4) * Math.PI;
      wheelGroup.add(spoke);
    }
    this.root.add(wheelGroup);

    // Exterior wooden crate right beside the doorway
    const extCrate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.76), this.crateMat);
    extCrate.position.set(W * 0.5 - 0.55, 0.36, L * 0.5 + 0.62);
    extCrate.rotation.y = 0.25;
    extCrate.castShadow = true;
    extCrate.receiveShadow = true;
    this.root.add(extCrate);
  }

  /** Places the target barn cleanly at the selected spot and registers all solid walls, hay cover & hide zones */
  public placeAtSpot(spot: BarnSpotConfig, terrain: TerrainSystem, collision: CollisionWorld): void {
    const baseY = terrain.getHeight(spot.x, spot.z, false);
    this.root.position.set(spot.x, baseY, spot.z);
    this.root.rotation.y = spot.rotationY;
    this.root.updateMatrixWorld(true);

    const W = GAME_CONFIG.barn.width;
    const L = GAME_CONFIG.barn.length;
    const wallH = 3.6;
    const wallT = 0.28;
    const doorW = 1.85;
    const cos = Math.cos(spot.rotationY);
    const sin = Math.sin(spot.rotationY);

    const toWorld = (lx: number, lz: number): [number, number] => [
      spot.x + lx * cos + lz * sin,
      spot.z - lx * sin + lz * cos,
    ];

    // 1. Back wall (-Z)
    const [bx, bz] = toWorld(0, -L * 0.5 + wallT * 0.5);
    collision.addObb({
      cx: bx,
      cz: bz,
      hx: W * 0.5,
      hz: wallT * 0.6,
      minY: baseY - 0.5,
      maxY: baseY + wallH,
      rotationY: spot.rotationY,
      category: 'barn_wall',
      tag: 'barn_dynamic',
    });

    // 2. Left & Right walls
    for (const side of [-1, 1]) {
      const [sx, sz] = toWorld(side * (W * 0.5 - wallT * 0.5), 0);
      collision.addObb({
        cx: sx,
        cz: sz,
        hx: wallT * 0.6,
        hz: L * 0.5,
        minY: baseY - 0.5,
        maxY: baseY + wallH,
        rotationY: spot.rotationY,
        category: 'barn_wall',
        tag: 'barn_dynamic',
      });
    }

    // 3. Front left & front right wall panels (leaving open 1.85m doorway!)
    const frontSideW = (W - doorW) * 0.5;
    for (const side of [-1, 1]) {
      const [fx, fz] = toWorld(side * (doorW * 0.5 + frontSideW * 0.5), L * 0.5 - wallT * 0.5);
      collision.addObb({
        cx: fx,
        cz: fz,
        hx: frontSideW * 0.5,
        hz: wallT * 0.6,
        minY: baseY - 0.5,
        maxY: baseY + wallH,
        rotationY: spot.rotationY,
        category: 'barn_wall',
        tag: 'barn_dynamic',
      });
    }

    // 4. Invisible hunter-only barrier across doorway (hunters NEVER enter barn, but CAN see/shoot through doorway!)
    const [dx, dz] = toWorld(0, L * 0.5 + 0.15);
    collision.barnDoorWorldPos.set(dx, baseY, dz);
    collision.addObb({
      cx: dx,
      cz: dz,
      hx: doorW * 0.6,
      hz: 0.35,
      minY: baseY - 0.5,
      maxY: baseY + 3.0,
      rotationY: spot.rotationY,
      category: 'barn_hunter_blocker',
      tag: 'barn_dynamic',
      blocksDuck: false,
      blocksHunters: true,
      blocksVision: false,
      blocksCorks: false,
      blocksCamera: false,
    });

    // 5. Interior Hay Bale Barrier (blocks duck, blocks hunter LOS from doorway, blocks corks!)
    const [hayX, hayZ] = toWorld(-0.55, -0.82);
    collision.addObb({
      cx: hayX,
      cz: hayZ,
      hx: 1.55,
      hz: 0.72,
      minY: baseY - 0.2,
      maxY: baseY + 2.45,
      rotationY: spot.rotationY,
      category: 'barn_interior_cover',
      tag: 'barn_dynamic',
      blocksDuck: true,
      blocksHunters: true,
      blocksVision: true,
      blocksCorks: true,
      blocksCamera: false, // Never obscures interior camera view!
    });

    // Interior corner crate & side bale colliders
    const [c1x, c1z] = toWorld(1.85, 1.75);
    collision.addObb({
      cx: c1x,
      cz: c1z,
      hx: 0.45,
      hz: 0.45,
      minY: baseY,
      maxY: baseY + 1.5,
      rotationY: spot.rotationY,
      category: 'solid',
      tag: 'barn_dynamic',
      blocksCamera: false,
    });

    const [sbx, sbz] = toWorld(-1.65, 1.45);
    collision.addObb({
      cx: sbx,
      cz: sbz,
      hx: 0.58,
      hz: 0.58,
      minY: baseY,
      maxY: baseY + 1.15,
      rotationY: spot.rotationY,
      category: 'solid',
      tag: 'barn_dynamic',
      blocksCamera: false,
    });

    // 6. Oriented Barn Interior Zone & Sheltered Back Hide Alcove Zone!
    collision.barnInteriorZone = {
      cx: spot.x,
      cz: spot.z,
      hx: W * 0.5 - 0.22,
      hz: L * 0.5 - 0.22,
      minY: baseY - 0.5,
      maxY: baseY + 3.6,
      rotationY: spot.rotationY,
      cos: Math.cos(spot.rotationY),
      sin: Math.sin(spot.rotationY),
    };

    const [hideX, hideZ] = toWorld(-0.45, -2.42);
    collision.barnHideZone = {
      cx: hideX,
      cz: hideZ,
      hx: 1.75,
      hz: 0.96,
      minY: baseY - 0.5,
      maxY: baseY + 2.2,
      rotationY: spot.rotationY,
      cos: Math.cos(spot.rotationY),
      sin: Math.sin(spot.rotationY),
    };
  }

  /** Smoothly hides roof meshes when duck enters the barn so interior view stays crystal clear! */
  public updateAdaptiveInteriorView(dt: number, duckInsideBarn: boolean): void {
    const target = duckInsideBarn ? 1 : 0;
    this.roofFade += (target - this.roofFade) * Math.min(1, dt * 10);
    this.roofAndUpperGroup.visible = this.roofFade < 0.45;
  }

  /** Returns the world position of the entrance threshold + hide alcove (helpful for automated tests) */
  public getWorldKeyPoints(spot: BarnSpotConfig, terrain: TerrainSystem): {
    approach: THREE.Vector3;
    entrance: THREE.Vector3;
    hideAlcove: THREE.Vector3;
  } {
    const y = terrain.getHeight(spot.x, spot.z, false);
    const cos = Math.cos(spot.rotationY);
    const sin = Math.sin(spot.rotationY);
    const pt = (lx: number, lz: number) => new THREE.Vector3(spot.x + lx * cos + lz * sin, y, spot.z - lx * sin + lz * cos);
    return {
      approach: pt(0, GAME_CONFIG.barn.length * 0.5 + 3.0),
      entrance: pt(0, GAME_CONFIG.barn.length * 0.5 - 0.8),
      hideAlcove: pt(-0.45, -2.42),
    };
  }
}
