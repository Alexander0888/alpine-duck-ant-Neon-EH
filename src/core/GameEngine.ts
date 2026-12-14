import * as THREE from 'three';
import { AmbientWildlife } from '../animals/AmbientWildlife';
import { CowSystem } from '../animals/CowSystem';
import { AudioManager } from '../audio/AudioManager';
import { createArchitectureMaterials } from '../buildings/SwissArchitecture';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { GAME_CONFIG, GRAPHICS_PRESETS } from '../config/gameConfig';
import { CorkSystem } from '../hunters/CorkSystem';
import { HunterSystem } from '../hunters/HunterSystem';
import { NavigationGrid } from '../hunters/NavigationGrid';
import { CollisionWorld } from '../physics/CollisionWorld';
import { DuckController, type DuckInputState } from '../player/DuckController';
import { BarnManager } from '../systems/BarnManager';
import { HintSystem } from '../systems/HintSystem';
import {
  loadBestTime,
  loadSettings,
  saveSettings,
  updateBestTime,
  type UserSettings,
} from '../systems/SettingsStore';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { type GameScreenState, UIManager } from '../ui/UIManager';
import { StreamSystem } from '../world/StreamSystem';
import { VegetationSystem } from '../world/VegetationSystem';
import { VillageBuilder } from '../world/VillageBuilder';
import { AssetManager, type LoadedAssets } from './AssetManager';

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly uiRoot: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private sunLight!: THREE.DirectionalLight;
  private sunTarget = new THREE.Object3D();

  private settings: UserSettings;
  private ui!: UIManager;
  private audio!: AudioManager;
  private cameraCtrl!: ThirdPersonCamera;
  private readonly assetsMgr = new AssetManager();
  private loadedAssets: LoadedAssets | null = null;

  private readonly terrain = new TerrainSystem();
  private readonly collision = new CollisionWorld();
  private readonly navGrid = new NavigationGrid();
  private readonly village = new VillageBuilder();
  private readonly vegetation = new VegetationSystem();
  private readonly streamSky = new StreamSystem();
  private readonly cows = new CowSystem();
  private readonly wildlife = new AmbientWildlife();
  private readonly corks = new CorkSystem();
  private readonly hunters = new HunterSystem();
  private readonly hints = new HintSystem();

  private barnMgr!: BarnManager;
  private duck!: DuckController;

  private screenState: GameScreenState = 'loading';
  private initialized = false;
  private animFrameId = 0;
  private lastFrameTime = 0;
  private accumulator = 0;
  private worldElapsed = 0;

  // Attempt & session stats (barn spot persists across retries; changes on New Game!)
  private attemptElapsed = 0;
  private attemptCount = 1;

  private readonly input: DuckInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    flyHeld: false,
  };

  // Bound event listeners (registered once, cleaned up cleanly on dispose!)
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onResizeBound: () => void;
  private readonly onVisibilityBound: () => void;
  private readonly onBlurBound: () => void;
  private readonly onFirstGestureBound: () => void;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.settings = loadSettings();
    this.audio = new AudioManager(this.settings);

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onResizeBound = () => this.handleResize();
    this.onVisibilityBound = () => this.handleVisibilityChange();
    this.onBlurBound = () => this.handleWindowBlur();
    this.onFirstGestureBound = () => this.audio.unlock();
  }

  public async init(): Promise<void> {
    this.ui = new UIManager(this.uiRoot, this.settings, {
      onStartPlay: () => this.startOrResumeFromMenu(),
      onDismissTutorial: () => this.finishTutorial(),
      onResume: () => this.resumeFromPause(),
      onRetryAttempt: () => this.retryCurrentAttempt(),
      onNewGame: () => this.startNewGame(),
      onReturnToMenu: () => this.returnToMainMenu(),
      onSettingsChanged: (next) => this.applySettings(next),
      onToggleFullscreen: () => this.toggleFullscreen(),
      onReloadPage: () => window.location.reload(),
    });
    this.ui.setScreen('loading');
    this.ui.setBestTime(loadBestTime());

    // Check WebGL capability gracefully
    if (!this.checkWebGLSupport()) {
      this.ui.showLoadingError(
        'Ваш браузер не поддерживает WebGL, необходимый для запуска трёхмерной графики «Утки в Альпах». Попробуйте обновить браузер или включить аппаратное ускорение.',
      );
      return;
    }

    try {
      this.setupRendererAndLights();
      this.cameraCtrl = new ThirdPersonCamera(this.canvas);
      this.cameraCtrl.sensitivity = this.settings.mouseSensitivity;

      this.loadedAssets = await this.assetsMgr.loadAll(this.renderer, (ratio, label) => {
        this.ui.setLoadingProgress(ratio * 0.85, label);
      });

      this.ui.setLoadingProgress(0.88, 'Формирование альпийского рельефа и деревни...');
      await this.nextTick();
      this.buildWorld(this.loadedAssets);

      this.ui.setLoadingProgress(0.97, 'Настройка навигации и звукового окружения...');
      await this.nextTick();
      this.navGrid.build(this.terrain, this.collision);
      this.barnMgr.selectRandomNewSpot(this.terrain, this.collision, this.navGrid);
      this.duck.reset(this.terrain);
      this.hunters.resetAll(this.terrain);
      this.cameraCtrl.resetBehindDuck(this.duck.position, this.duck.yaw);

      this.applySettings(this.settings);
      this.registerGlobalListeners();

      this.ui.setLoadingProgress(1.0, 'Готово!');
      this.initialized = true;
      this.setScreen('menu');

      this.lastFrameTime = performance.now();
      this.animFrameId = requestAnimationFrame((now) => this.loop(now));
    } catch (err) {
      console.error('Initialization failed:', err);
      this.ui.showLoadingError(
        `Ошибка загрузки ресурсов: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private nextTick(): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, 16));
  }

  private checkWebGLSupport(): boolean {
    try {
      const test = document.createElement('canvas');
      return Boolean(window.WebGLRenderingContext && (test.getContext('webgl2') || test.getContext('webgl')));
    } catch {
      return false;
    }
  }

  private setupRendererAndLights(): void {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = this.settings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Atmospheric summer Alpine aerial perspective fog
    this.scene.background = new THREE.Color(0xc5e1f5);
    this.scene.fog = new THREE.FogExp2(0xc4ddf0, 0.00105);

    // Warm sunlit Bernese Alps sky-to-meadow hemisphere lighting
    const hemi = new THREE.HemisphereLight(0xcde7ff, 0x5c7242, 0.72);
    this.scene.add(hemi);

    // Primary Alpine summer sun casting crisp dynamic shadows around the duck!
    this.sunLight = new THREE.DirectionalLight(0xfff4dd, 2.35);
    this.sunLight.position.set(85, 118, 65);
    this.sunLight.castShadow = this.settings.shadowsEnabled;
    const shadowBound = 46;
    this.sunLight.shadow.camera.left = -shadowBound;
    this.sunLight.shadow.camera.right = shadowBound;
    this.sunLight.shadow.camera.top = shadowBound;
    this.sunLight.shadow.camera.bottom = -shadowBound;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.target = this.sunTarget;
    this.scene.add(this.sunLight, this.sunTarget);
  }

  private buildWorld(assets: LoadedAssets): void {
    if (assets.envMap) {
      this.scene.environment = assets.envMap;
      this.scene.environmentIntensity = 0.55;
    }

    // 1. Register chalet & shed flat pads BEFORE generating terrain mesh!
    this.village.registerTerrainPads(this.terrain);

    // 2. Build 300x300m PBR splatted valley terrain + 360° snow-capped Alps panorama
    const terrainMesh = this.terrain.buildPlayableTerrainMesh({
      grassDiff: assets.textures.grassDiff,
      grassNor: assets.textures.grassNor,
      dirtDiff: assets.textures.dirtDiff,
      cobbleDiff: assets.textures.cobbleDiff,
      rockDiff: assets.textures.rockDiff,
    });
    const mountainMesh = this.terrain.buildAlpineMountainPanorama(assets.textures.rockDiff);
    this.scene.add(terrainMesh, mountainMesh);

    // 3. Stream water, sunny sky dome & drifting cumulus clouds
    const preset = GRAPHICS_PRESETS[this.settings.graphicsQuality];
    this.streamSky.buildStream(this.terrain);
    this.streamSky.buildSkyAndClouds(preset.cloudCount);
    this.scene.add(this.streamSky.group);

    // 4. Swiss Chalets, Village Church, Fountain, Bridges & Fences
    const archMats = createArchitectureMaterials(assets);
    this.village.buildVillage(archMats, this.terrain, this.collision);
    this.scene.add(this.village.group);

    // 5. Forest (spruce/pine/deciduous), meadow grass, wildflowers, haystacks, boulders, soft-cover bushes
    this.vegetation.buildWorldNature(assets, this.terrain, this.collision, this.settings.graphicsQuality);
    this.scene.add(this.vegetation.group);

    // 6. Living Alpine Cows & Wildlife (birds + butterflies)
    this.cows.spawnHerd(assets, this.terrain);
    this.cows.setSoundCallbacks({
      onCowBell: (pos) => this.audio.playCowBell(pos),
      onCowMoo: (pos) => this.audio.playCowMoo(pos),
    });
    this.scene.add(this.cows.group);

    this.wildlife.spawn(assets, this.terrain);
    this.scene.add(this.wildlife.group);

    // 7. Player Mallard Duck
    this.duck = new DuckController(assets.models.duck, assets.textures.duckBodyDiff, assets.textures.duckWingDiff);
    this.duck.setAudioCallbacks({
      onFootstep: (surface) => this.audio.playDuckFootstep(surface),
      onWingFlap: () => this.audio.playWingFlap(false),
      onTakeoff: () => {
        this.audio.playWingFlap(true);
        this.audio.playDuckQuack(false);
      },
      onLand: () => this.audio.playDuckLand(),
      onQuack: (distressed) => this.audio.playDuckQuack(distressed),
      onGrassRustle: () => this.audio.playGrassRustle(),
    });
    this.scene.add(this.duck.root);

    // 8. Champagne Cork Pool & 6 Alpine Hunters
    this.corks.initPool(assets);
    this.corks.setEvents({
      onCorkHitDuck: () => {
        this.ui.triggerDamageFlash();
        if (this.duck.hearts <= 0) {
          this.triggerDefeat();
        }
      },
      onCorkImpactObstacle: (pos) => this.audio.playCorkImpact(pos),
      onCorkFlyBy: (pos) => this.audio.playCorkFlyBy(pos),
    });
    this.scene.add(this.corks.group);

    this.hunters.spawnHunters(assets, this.terrain);
    this.hunters.setSoundCallbacks({
      onAlert: (pos) => this.audio.playHunterAlert(pos),
      onTelegraph: (pos) => this.audio.playCorkTelegraph(pos),
      onCorkPop: (pos) => this.audio.playCorkPop(pos),
      onFootstep: (pos, run) => this.audio.playHunterFootstep(pos, run),
    });
    this.scene.add(this.hunters.group);

    // 9. Target Hidden Barn & 8-Spot Decoy Manager
    this.barnMgr = new BarnManager(assets);
    this.scene.add(this.barnMgr.group);
  }

  private registerGlobalListeners(): void {
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('resize', this.onResizeBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('pointerdown', this.onFirstGestureBound);
    window.addEventListener('keydown', this.onFirstGestureBound);
  }

  private clearInputs(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.flyHeld = false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // Physical KeyboardEvent.code guarantees full Russian & Latin layout support (Section 10)!
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'Space':
        if (this.screenState === 'playing') {
          e.preventDefault();
          this.input.flyHeld = true;
        } else if (this.screenState === 'tutorial') {
          e.preventDefault();
          this.finishTutorial();
        }
        break;
      case 'Escape':
        if (this.screenState === 'playing') {
          this.pauseGame();
        } else if (this.screenState === 'paused') {
          this.resumeFromPause();
        }
        break;
      case 'KeyH':
        if (this.screenState === 'playing' && !e.repeat) {
          this.hints.requestHint(this.barnMgr.currentSpot);
        }
        break;
      case 'KeyM':
        if (!e.repeat && this.initialized) {
          this.settings.muted = !this.settings.muted;
          saveSettings(this.settings);
          this.audio.applySettings(this.settings);
          this.ui.updateSettingsExternal(this.settings);
        }
        break;
      case 'KeyR':
        if (this.screenState === 'defeat' && !e.repeat) {
          this.retryCurrentAttempt();
        }
        break;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'Space':
        this.input.flyHeld = false;
        break;
    }
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.cameraCtrl?.handleResize(w, h);
  }

  private handleVisibilityChange(): void {
    if (document.hidden && this.screenState === 'playing') {
      this.pauseGame();
    }
  }

  private handleWindowBlur(): void {
    this.clearInputs();
    if (this.screenState === 'playing') {
      this.pauseGame();
    }
  }

  private setScreen(state: GameScreenState): void {
    this.screenState = state;
    this.ui.setScreen(state);
    this.cameraCtrl?.setEnabled(state === 'playing');
    this.audio.setPaused(state === 'paused');

    if (state !== 'playing') {
      this.clearInputs();
      this.cameraCtrl?.releasePointerLock();
    }
  }

  private startOrResumeFromMenu(): void {
    this.audio.unlock();
    this.attemptCount = 1;
    this.resetAttemptEntities();
    if (!this.settings.tutorialSeen) {
      this.setScreen('tutorial');
    } else {
      this.setScreen('playing');
      this.cameraCtrl.requestPointerLock();
    }
  }

  private finishTutorial(): void {
    this.audio.unlock();
    this.settings.tutorialSeen = true;
    saveSettings(this.settings);
    this.setScreen('playing');
    this.cameraCtrl.requestPointerLock();
  }

  private pauseGame(): void {
    if (this.screenState !== 'playing') return;
    this.setScreen('paused');
  }

  private resumeFromPause(): void {
    if (this.screenState !== 'paused') return;
    this.lastFrameTime = performance.now();
    this.accumulator = 0;
    this.setScreen('playing');
    this.cameraCtrl.requestPointerLock();
  }

  /**
   * "Попробовать снова" — fast restart keeping the EXACT SAME hidden barn location! (Section 19)
   */
  private retryCurrentAttempt(): void {
    this.audio.unlock();
    this.attemptCount++;
    this.resetAttemptEntities();
    this.setScreen('playing');
    this.cameraCtrl.requestPointerLock();
  }

  /**
   * "Новая игра" — moves the hidden barn to a DIFFERENT random location out of the 8 spots! (Section 19)
   */
  private startNewGame(): void {
    this.audio.unlock();
    this.attemptCount = 1;
    this.barnMgr.selectRandomNewSpot(this.terrain, this.collision, this.navGrid);
    this.resetAttemptEntities();
    this.setScreen('playing');
    this.cameraCtrl.requestPointerLock();
  }

  private returnToMainMenu(): void {
    this.resetAttemptEntities();
    this.ui.setBestTime(loadBestTime());
    this.setScreen('menu');
  }

  private resetAttemptEntities(): void {
    this.attemptElapsed = 0;
    this.accumulator = 0;
    this.lastFrameTime = performance.now();
    this.clearInputs();
    this.corks.clearAll();
    this.hints.reset();
    this.barnMgr.resetAttemptState();
    this.duck.reset(this.terrain);
    this.hunters.resetAll(this.terrain);
    this.cameraCtrl.resetBehindDuck(this.duck.position, this.duck.yaw);
  }

  private triggerDefeat(): void {
    this.ui.showDefeat(this.attemptElapsed);
    this.screenState = 'defeat';
    this.cameraCtrl.setEnabled(false);
    this.cameraCtrl.releasePointerLock();
    this.clearInputs();
  }

  private triggerVictory(): void {
    this.corks.clearAll();
    const bestTime = updateBestTime(this.attemptElapsed);
    this.ui.setBestTime(bestTime);
    this.audio.playVictoryFanfare();

    this.screenState = 'victory';
    this.cameraCtrl.setEnabled(false);
    this.cameraCtrl.releasePointerLock();
    this.clearInputs();

    this.ui.showVictory({
      elapsedSeconds: this.attemptElapsed,
      attempts: this.attemptCount,
      heartsRemaining: this.duck.hearts,
      hitsTaken: this.duck.hitsTaken,
      flightsUsed: this.duck.flightCount,
      distanceMeters: this.duck.distanceTraveled,
      hintsUsed: this.hints.hintsUsed,
      bestTimeSeconds: bestTime,
    });
  }

  private applySettings(next: UserSettings): void {
    const qualityChanged = next.graphicsQuality !== this.settings.graphicsQuality;
    this.settings = { ...next };
    saveSettings(this.settings);

    this.audio.applySettings(this.settings);
    if (this.cameraCtrl) {
      this.cameraCtrl.sensitivity = this.settings.mouseSensitivity;
    }

    const preset = GRAPHICS_PRESETS[this.settings.graphicsQuality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatioMax));
    this.renderer.shadowMap.enabled = this.settings.shadowsEnabled;
    this.sunLight.castShadow = this.settings.shadowsEnabled;

    if (
      this.sunLight.shadow.mapSize.width !== preset.shadowMapSize ||
      this.sunLight.shadow.radius !== preset.shadowRadius
    ) {
      this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sunLight.shadow.radius = preset.shadowRadius;
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    if (qualityChanged && this.initialized) {
      this.vegetation.rebuildGrassAndFlowers(this.settings.graphicsQuality);
      this.streamSky.buildSkyAndClouds(preset.cloudCount);
    }
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else {
      void document.exitFullscreen?.().catch(() => undefined);
    }
  }

  private updateSunShadowFocus(): void {
    // Keep crisp dynamic shadow frustum centered cleanly around the duck!
    const px = Math.round(this.duck.position.x * 0.5) * 2;
    const pz = Math.round(this.duck.position.z * 0.5) * 2;
    const py = this.duck.position.y;
    this.sunTarget.position.set(px, py, pz);
    this.sunLight.position.set(px + 68, py + 96, pz + 52);
  }

  /** Fixed-timestep simulation step (1/60s) ensuring identical gameplay at 30, 60, or 144 Hz! */
  private fixedStep(dt: number): void {
    if (this.screenState === 'paused' || this.screenState === 'loading') {
      return;
    }

    this.worldElapsed += dt;
    this.streamSky.update(dt, this.worldElapsed);
    this.vegetation.update(this.worldElapsed);
    this.cows.update(dt, this.terrain, this.collision);
    this.wildlife.update(dt, this.worldElapsed, this.terrain);

    if (this.screenState === 'menu' || this.screenState === 'tutorial') {
      // Gentle living duck breathing & head looking in menu background
      this.duck.update(
        dt,
        { forward: false, backward: false, left: false, right: false, flyHeld: false },
        this.cameraCtrl.yaw,
        this.terrain,
        this.collision,
      );
      this.hunters.update(dt, this.duck, this.terrain, this.collision, this.navGrid, this.corks, true);
      this.cameraCtrl.updateMenuFlyover(dt, this.duck.position, this.terrain);
      this.updateSunShadowFocus();
      return;
    }

    if (this.screenState === 'victory') {
      this.duck.update(dt, this.input, this.cameraCtrl.yaw, this.terrain, this.collision, true);
      this.barnMgr.targetBarn.updateAdaptiveInteriorView(dt, true);
      this.cameraCtrl.updateVictoryOrbit(dt, this.duck.position);
      this.updateSunShadowFocus();
      return;
    }

    if (this.screenState === 'defeat') {
      // World stays frozen calmly on defeat screen
      return;
    }

    // ACTIVE PLAYING STATE
    this.attemptElapsed += dt;
    this.hints.update(dt);

    this.duck.update(dt, this.input, this.cameraCtrl.yaw, this.terrain, this.collision, false);
    this.hunters.update(dt, this.duck, this.terrain, this.collision, this.navGrid, this.corks, false);
    this.corks.update(dt, this.duck, this.terrain, this.collision);

    // Check 6-condition hidden barn victory state!
    const hideState = this.barnMgr.updateVictoryCheck(
      dt,
      this.duck.isInsideBarn,
      this.duck.altitude < 0.15 && !this.duck.isFlying,
      this.duck.isInBarnHideZone,
      this.hunters.isDuckVisibleToAnyHunter(),
    );

    this.cameraCtrl.updateGameplay(
      dt,
      this.duck.position,
      this.duck.isFlying,
      this.duck.isInsideBarn,
      this.terrain,
      this.collision,
    );
    this.updateSunShadowFocus();

    const threat = this.hunters.getPrimaryThreatIndicator(this.duck.position, this.cameraCtrl.yaw);
    this.ui.updateHud({
      dt,
      hearts: this.duck.hearts,
      flightRatio: this.duck.getFlightEnergyRatio(),
      isFlying: this.duck.isFlying,
      isWaitingCooldown: this.duck.isWaitingForRegenDelay(),
      isRecharging: this.duck.isRegeneratingFlight(),
      cameraYaw: this.cameraCtrl.yaw,
      pointerLocked: this.cameraCtrl.isLocked(),
      inCover: this.duck.isInSoftCover || this.duck.isInBarnHideZone,
      threat,
      hint: this.hints.getSnapshot(),
      isHiding: hideState.isHiding,
      hideRatio: hideState.progressRatio,
    });

    if (hideState.victoryReached) {
      this.triggerVictory();
    }
  }

  private loop(now: number): void {
    this.animFrameId = requestAnimationFrame((t) => this.loop(t));

    const rawDt = Math.max(0, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    const clampedDt = Math.min(rawDt, GAME_CONFIG.simulation.maxFrameDelta);
    if (this.screenState !== 'paused') {
      this.accumulator += clampedDt;
      const fixedDt = GAME_CONFIG.simulation.fixedTimeStep;
      let steps = 0;
      while (this.accumulator >= fixedDt && steps < 6) {
        this.fixedStep(fixedDt);
        this.accumulator -= fixedDt;
        steps++;
      }
    }

    this.audio.update(
      clampedDt,
      this.cameraCtrl.camera,
      this.duck.position,
      this.terrain,
      this.hunters.isAnyHunterPursuing(),
      this.screenState === 'playing',
    );

    this.renderer.render(this.scene, this.cameraCtrl.camera);
  }

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('resize', this.onResizeBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('pointerdown', this.onFirstGestureBound);
    window.removeEventListener('keydown', this.onFirstGestureBound);
    this.cameraCtrl?.dispose();
    this.renderer?.dispose();
  }
}
