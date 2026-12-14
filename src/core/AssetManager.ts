import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export interface LoadedAssets {
  envMap: THREE.Texture | null;
  textures: {
    grassDiff: THREE.Texture;
    grassNor: THREE.Texture;
    dirtDiff: THREE.Texture;
    cobbleDiff: THREE.Texture;
    rockDiff: THREE.Texture;
    rockNor: THREE.Texture;
    chaletWoodDiff: THREE.Texture;
    chaletWoodNor: THREE.Texture;
    barnWoodDiff: THREE.Texture;
    barnWoodNor: THREE.Texture;
    chaletStoneDiff: THREE.Texture;
    chaletStoneNor: THREE.Texture;
    chaletPlasterDiff: THREE.Texture;
    roofTilesDiff: THREE.Texture;
    roofTilesNor: THREE.Texture;
    pineBarkDiff: THREE.Texture;
    pineBarkNor: THREE.Texture;
    hayDiff: THREE.Texture;
    hayNor: THREE.Texture;
    corkDiff: THREE.Texture;
    corkNor: THREE.Texture;
    pineFrond: THREE.Texture;
    leafCluster: THREE.Texture;
    fernFrond: THREE.Texture;
    cowBrown: THREE.Texture;
    cowSimmental: THREE.Texture;
    cowHolstein: THREE.Texture;
    cowFawn: THREE.Texture;
    barnDuckCarving: THREE.Texture;
    duckBodyDiff: THREE.Texture;
    duckWingDiff: THREE.Texture;
    windowChalet: THREE.Texture;
  };
  models: {
    duck: GLTF;
    cow: GLTF;
    hunter: GLTF;
    cork: GLTF;
    hayBale: GLTF;
    hayStack: GLTF;
    rockBoulder: GLTF;
    bird: GLTF;
  };
}

export function resolveAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${normalizedBase}${cleanRel}`;
}

function createFallbackTexture(hex: number): THREE.DataTexture {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class AssetManager {
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly gltfLoader = new GLTFLoader();
  private readonly rgbeLoader = new RGBELoader();

  public async loadAll(
    renderer: THREE.WebGLRenderer,
    onProgress: (ratio: number, label: string) => void,
  ): Promise<LoadedAssets> {
    const texSpecs: Array<{
      key: keyof LoadedAssets['textures'];
      path: string;
      srgb: boolean;
      repeat?: boolean;
      fallbackHex: number;
      critical?: boolean;
    }> = [
      { key: 'grassDiff', path: 'assets/textures/grass_meadow_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x5c8240, critical: true },
      { key: 'grassNor', path: 'assets/textures/grass_meadow_nor.jpg', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'dirtDiff', path: 'assets/textures/dirt_path_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x8b775c },
      { key: 'cobbleDiff', path: 'assets/textures/cobblestone_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x8a8780 },
      { key: 'rockDiff', path: 'assets/textures/alpine_rock_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x767570 },
      { key: 'rockNor', path: 'assets/textures/alpine_rock_nor.jpg', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'chaletWoodDiff', path: 'assets/textures/chalet_wood_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x5e412c, critical: true },
      { key: 'chaletWoodNor', path: 'assets/textures/chalet_wood_nor.jpg', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'barnWoodDiff', path: 'assets/textures/barn_wood_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x6f5a46, critical: true },
      { key: 'barnWoodNor', path: 'assets/textures/barn_wood_nor.jpg', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'chaletStoneDiff', path: 'assets/textures/chalet_stone_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x8e8b82 },
      { key: 'chaletStoneNor', path: 'assets/textures/chalet_stone_nor.jpg', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'chaletPlasterDiff', path: 'assets/textures/chalet_plaster_diff.jpg', srgb: true, repeat: true, fallbackHex: 0xe9e2d2 },
      { key: 'roofTilesDiff', path: 'assets/textures/roof_tiles_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x5c3d32 },
      { key: 'roofTilesNor', path: 'assets/textures/roof_tiles_nor.jpg', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'pineBarkDiff', path: 'assets/textures/pine_bark_diff.jpg', srgb: true, repeat: true, fallbackHex: 0x563e2e },
      { key: 'pineBarkNor', path: 'assets/textures/pine_bark_nor.jpg', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'hayDiff', path: 'assets/textures/hay_straw_diff.png', srgb: true, repeat: true, fallbackHex: 0xc29e4c, critical: true },
      { key: 'hayNor', path: 'assets/textures/hay_straw_nor.png', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'corkDiff', path: 'assets/textures/cork_diff.png', srgb: true, repeat: true, fallbackHex: 0xc49c6e },
      { key: 'corkNor', path: 'assets/textures/cork_nor.png', srgb: false, repeat: true, fallbackHex: 0x8080ff },
      { key: 'pineFrond', path: 'assets/textures/pine_frond.png', srgb: true, repeat: false, fallbackHex: 0x2f532c },
      { key: 'leafCluster', path: 'assets/textures/leaf_cluster.png', srgb: true, repeat: false, fallbackHex: 0x4b7732 },
      { key: 'fernFrond', path: 'assets/textures/fern_frond.png', srgb: true, repeat: false, fallbackHex: 0x3b6b2c },
      { key: 'cowBrown', path: 'assets/textures/cow_brown.png', srgb: true, repeat: true, fallbackHex: 0x725642 },
      { key: 'cowSimmental', path: 'assets/textures/cow_simmental.png', srgb: true, repeat: true, fallbackHex: 0xc47e4e },
      { key: 'cowHolstein', path: 'assets/textures/cow_holstein.png', srgb: true, repeat: true, fallbackHex: 0xd8d5cd },
      { key: 'cowFawn', path: 'assets/textures/cow_fawn.png', srgb: true, repeat: true, fallbackHex: 0xb68e66 },
      { key: 'barnDuckCarving', path: 'assets/textures/barn_duck_carving.png', srgb: true, repeat: false, fallbackHex: 0x8b6b48, critical: true },
      { key: 'duckBodyDiff', path: 'assets/textures/duck_body_diff.png', srgb: true, repeat: false, fallbackHex: 0x8b7e72, critical: true },
      { key: 'duckWingDiff', path: 'assets/textures/duck_wing_diff.png', srgb: true, repeat: false, fallbackHex: 0x6e645a, critical: true },
      { key: 'windowChalet', path: 'assets/textures/window_chalet.png', srgb: true, repeat: false, fallbackHex: 0x485e70 },
    ];

    const modelSpecs: Array<{
      key: keyof LoadedAssets['models'];
      path: string;
      label: string;
    }> = [
      { key: 'duck', path: 'assets/models/mallard_duck.glb', label: 'Загрузка модели утки...' },
      { key: 'cow', path: 'assets/models/alpine_cow.glb', label: 'Загрузка альпийских коров...' },
      { key: 'hunter', path: 'assets/models/alpine_hunter.glb', label: 'Загрузка охотников...' },
      { key: 'cork', path: 'assets/models/champagne_cork.glb', label: 'Загрузка пробок...' },
      { key: 'hayBale', path: 'assets/models/hay_bale.glb', label: 'Загрузка тюков сена...' },
      { key: 'hayStack', path: 'assets/models/hay_stack.glb', label: 'Загрузка стогов сена...' },
      { key: 'rockBoulder', path: 'assets/models/rock_boulder.glb', label: 'Загрузка альпийских валунов...' },
      { key: 'bird', path: 'assets/models/alpine_bird.glb', label: 'Загрузка птиц...' },
    ];

    const totalItems = texSpecs.length + modelSpecs.length + 1; // +1 for HDRI
    let completed = 0;
    const tick = (label: string) => {
      completed++;
      onProgress(Math.min(1, completed / totalItems), label);
    };

    onProgress(0.02, 'Загрузка альпийского неба и освещения...');

    // 1. Load HDRI environment map (non-fatal fallback if WebGL float textures unsupported)
    let envMap: THREE.Texture | null = null;
    try {
      const hdrTex = await this.rgbeLoader.loadAsync(resolveAssetUrl('assets/environment/alps_field_1k.hdr'));
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      envMap = pmrem.fromEquirectangular(hdrTex).texture;
      hdrTex.dispose();
      pmrem.dispose();
    } catch (err) {
      console.warn('HDRI load fallback activated:', err);
    }
    tick('Загрузка текстур альпийской деревни...');

    // 2. Load textures in parallel batches
    const loadedTextures = {} as LoadedAssets['textures'];
    await Promise.all(
      texSpecs.map(async (spec) => {
        try {
          const tex = await this.textureLoader.loadAsync(resolveAssetUrl(spec.path));
          tex.colorSpace = spec.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          if (spec.repeat) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
          }
          tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          loadedTextures[spec.key] = tex;
        } catch (err) {
          if (spec.critical) {
            throw new Error(`Не удалось загрузить критически важную текстуру: ${spec.path}`);
          }
          console.warn(`Fallback texture for ${spec.path}:`, err);
          loadedTextures[spec.key] = createFallbackTexture(spec.fallbackHex);
        }
        tick('Загрузка текстур природы и шале...');
      }),
    );

    // 3. Load all critical GLB models
    const loadedModels = {} as LoadedAssets['models'];
    await Promise.all(
      modelSpecs.map(async (spec) => {
        try {
          const gltf = await this.gltfLoader.loadAsync(resolveAssetUrl(spec.path));
          loadedModels[spec.key] = gltf;
          tick(spec.label);
        } catch (err) {
          throw new Error(`Не удалось загрузить 3D-модель ${spec.path}: ${String(err)}`);
        }
      }),
    );

    return {
      envMap,
      textures: loadedTextures,
      models: loadedModels,
    };
  }
}
