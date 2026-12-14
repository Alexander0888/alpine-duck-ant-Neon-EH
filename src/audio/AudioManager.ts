import * as THREE from 'three';
import { CHURCH_POS, type SurfaceType, TerrainSystem } from '../terrain/TerrainSystem';
import { type UserSettings } from '../systems/SettingsStore';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private windGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private streamPanner: PannerNode | null = null;

  private initialized = false;
  private settings: UserSettings;

  // Ambient & music schedulers
  private birdTimer = 2.5;
  private bellTimer = 28;
  private musicNoteTimer = 0.6;
  private musicStep = 0;
  private tensionBlend = 0;
  private isPaused = false;

  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();

  constructor(settings: UserSettings) {
    this.settings = { ...settings };
  }

  /** Must be called inside a user gesture handler (click/keydown) per browser autoplay policy */
  public unlock(): void {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.ambientGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createPinkNoiseBuffer(this.ctx, 3.0);
      this.startAmbientBeds();
      this.applySettings(this.settings);
      this.initialized = true;
    } catch (err) {
      console.warn('Web Audio init skipped:', err);
    }
  }

  public applySettings(settings: UserSettings): void {
    this.settings = { ...settings };
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.ambientGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = settings.muted ? 0 : settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.musicGain.gain.setTargetAtTime(settings.musicVolume * 0.42, now, 0.06);
    this.ambientGain.gain.setTargetAtTime(settings.ambientVolume * 0.65, now, 0.06);
    this.sfxGain.gain.setTargetAtTime(0.88, now, 0.04);
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (!this.ctx || !this.masterGain) return;
    const target = this.settings.muted ? 0 : paused ? this.settings.masterVolume * 0.25 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const out = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private startAmbientBeds(): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer) return;

    // 1. Gentle Alpine breeze & rustling trees bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.9;

    // Gentle LFO wind swells
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.12;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain);
    lfoGain.connect(windFilter.frequency);
    lfo.start();

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.24;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientGain);
    windSrc.start();

    // 2. Spatialized babbling Alpine stream bed
    const streamSrc = this.ctx.createBufferSource();
    streamSrc.buffer = this.noiseBuffer;
    streamSrc.loop = true;
    const streamFilter = this.ctx.createBiquadFilter();
    streamFilter.type = 'bandpass';
    streamFilter.frequency.value = 1150;
    streamFilter.Q.value = 1.4;

    this.streamPanner = this.createPanner(this.ctx, 0, 1, 90, 26);
    this.streamGain = this.ctx.createGain();
    this.streamGain.gain.value = 0.42;
    streamSrc.connect(streamFilter);
    streamFilter.connect(this.streamGain);
    this.streamGain.connect(this.streamPanner);
    this.streamPanner.connect(this.ambientGain);
    streamSrc.start();
  }

  private createPanner(ctx: AudioContext, x: number, y: number, z: number, refDist = 10): PannerNode {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDist;
    p.maxDistance = 110;
    p.rolloffFactor = 1.35;
    p.positionX.setValueAtTime(x, ctx.currentTime);
    p.positionY.setValueAtTime(y, ctx.currentTime);
    p.positionZ.setValueAtTime(z, ctx.currentTime);
    return p;
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    terrain: TerrainSystem,
    inChase: boolean,
    isPlaying: boolean,
  ): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;

    // Update 3D Web Audio listener position & orientation from camera
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    camera.getWorldDirection(this.tmpForward);
    this.tmpUp.copy(camera.up).applyQuaternion(camera.quaternion);

    if (listener.positionX) {
      listener.positionX.setValueAtTime(camera.position.x, now);
      listener.positionY.setValueAtTime(camera.position.y, now);
      listener.positionZ.setValueAtTime(camera.position.z, now);
      listener.forwardX.setValueAtTime(this.tmpForward.x, now);
      listener.forwardY.setValueAtTime(this.tmpForward.y, now);
      listener.forwardZ.setValueAtTime(this.tmpForward.z, now);
      listener.upX.setValueAtTime(this.tmpUp.x, now);
      listener.upY.setValueAtTime(this.tmpUp.y, now);
      listener.upZ.setValueAtTime(this.tmpUp.z, now);
    }

    // Track nearest point along the winding stream for crisp spatial brook audio
    if (this.streamPanner) {
      const sx = playerPos.x;
      const sz = terrain.getStreamCenterZ(sx);
      const sy = terrain.getStreamWaterLevel(sx);
      this.streamPanner.positionX.setTargetAtTime(sx, now, 0.1);
      this.streamPanner.positionY.setTargetAtTime(sy, now, 0.1);
      this.streamPanner.positionZ.setTargetAtTime(sz, now, 0.1);
    }

    if (this.isPaused) return;

    // Periodic Alpine birdsong chirps
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 3.2 + Math.random() * 5.2;
      const angle = Math.random() * Math.PI * 2;
      const dist = 10 + Math.random() * 24;
      this.playBirdChirp(
        playerPos.x + Math.cos(angle) * dist,
        playerPos.y + 8 + Math.random() * 10,
        playerPos.z + Math.sin(angle) * dist,
      );
    }

    // Distant Swiss village church bell every ~38-55 seconds
    this.bellTimer -= dt;
    if (this.bellTimer <= 0) {
      this.bellTimer = 38 + Math.random() * 22;
      this.playChurchBell();
    }

    // Smooth adaptive atmospheric Alpine background music (calm harp/pad + rhythmic pulse during chase!)
    this.tensionBlend += ((inChase && isPlaying ? 1 : 0) - this.tensionBlend) * Math.min(1, dt * 1.8);
    this.musicNoteTimer -= dt;
    if (this.musicNoteTimer <= 0) {
      this.musicNoteTimer = this.tensionBlend > 0.45 ? 0.36 : 0.72;
      this.playMusicStep();
    }
  }

  private playMusicStep(): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    // Serene Alpine D-major / Lydian pentatonic harp progression
    const calmNotes = [293.66, 369.99, 440.0, 587.33, 493.88, 440.0, 369.99, 329.63];
    const tenseNotes = [293.66, 329.63, 349.23, 440.0, 349.23, 329.63, 293.66, 261.63];
    const scale = this.tensionBlend > 0.5 ? tenseNotes : calmNotes;
    const freq = scale[this.musicStep % scale.length];

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 1.35);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1450;

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 1.4);

    // Subtle warm Alpine bass drone on every 4th beat (tighter pulse when hunters pursue!)
    if (this.musicStep % (this.tensionBlend > 0.5 ? 2 : 4) === 0) {
      const bass = this.ctx.createOscillator();
      bass.type = 'sine';
      const bassFreq = this.tensionBlend > 0.5 ? (this.musicStep % 4 === 0 ? 110 : 130.81) : 146.83;
      bass.frequency.setValueAtTime(bassFreq, now);
      const bg = this.ctx.createGain();
      const vol = 0.09 + this.tensionBlend * 0.14;
      bg.gain.setValueAtTime(0.0001, now);
      bg.gain.linearRampToValueAtTime(vol, now + 0.04);
      bg.gain.exponentialRampToValueAtTime(0.0008, now + (this.tensionBlend > 0.5 ? 0.34 : 1.8));
      bass.connect(bg);
      bg.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 1.9);
    }

    this.musicStep++;
  }

  public playVictoryFanfare(): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const chord = [293.66, 369.99, 440.0, 587.33, 739.99];
    chord.forEach((f, idx) => {
      if (!this.ctx || !this.musicGain) return;
      const t = now + idx * 0.14;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + 2.3);
    });
  }

  private playBirdChirp(x: number, y: number, z: number): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, x, y, z, 14);
    pan.connect(this.ambientGain);

    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i++) {
      const t = now + i * 0.13;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const base = 2400 + Math.random() * 1400;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.28, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.11);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.12);
      osc.connect(g);
      g.connect(pan);
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  private playChurchBell(): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, CHURCH_POS.x, 18, CHURCH_POS.z, 35);
    pan.connect(this.ambientGain);

    const partials = [
      { f: 392, a: 0.12, d: 3.4 },
      { f: 784, a: 0.06, d: 2.2 },
      { f: 1175, a: 0.03, d: 1.5 },
    ];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.f, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.a, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0004, now + p.d);
      osc.connect(g);
      g.connect(pan);
      osc.start(now);
      osc.stop(now + p.d + 0.1);
    }
  }

  public playCowBell(pos: THREE.Vector3): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y + 1.0, pos.z, 12);
    pan.connect(this.ambientGain);

    const base = 420 + Math.random() * 140;
    for (const mult of [1, 1.48, 2.15]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base * mult, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.08 / mult, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.45 / mult);
      osc.connect(g);
      g.connect(pan);
      osc.start(now);
      osc.stop(now + 0.5);
    }
  }

  public playCowMoo(pos: THREE.Vector3): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y + 1.2, pos.z, 18);
    pan.connect(this.ambientGain);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const base = 115 + Math.random() * 25;
    osc.frequency.setValueAtTime(base * 0.9, now);
    osc.frequency.linearRampToValueAtTime(base * 1.15, now + 0.4);
    osc.frequency.linearRampToValueAtTime(base * 0.85, now + 1.35);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(360, now);
    formant.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 1.4);

    osc.connect(formant);
    formant.connect(g);
    g.connect(pan);
    osc.start(now);
    osc.stop(now + 1.45);
  }

  /** Realistic Mallard duck quack (formant-filtered harmonic vocal burst!) */
  public playDuckQuack(distressed = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const bursts = distressed ? 2 : 1;

    for (let i = 0; i < bursts; i++) {
      const t = now + i * 0.14;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const f0 = distressed ? 360 : 285;
      osc.frequency.setValueAtTime(f0 * 1.15, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.78, t + 0.16);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(distressed ? 1280 : 1020, t);
      bp.frequency.exponentialRampToValueAtTime(680, t + 0.15);
      bp.Q.value = 3.8;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(distressed ? 0.34 : 0.22, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.19);
    }
  }

  public playDuckFootstep(surface: SurfaceType): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    if (surface === 'wood_bridge') {
      // Hollow wooden plank tap
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165 + Math.random() * 30, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.08);
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = surface === 'stream' ? 1600 : surface === 'cobble' ? 920 : 620;
    filter.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(surface === 'stream' ? 0.18 : 0.1, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.5, 0.09);
  }

  public playGrassRustle(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.5, 0.25);
  }

  public playWingFlap(strong = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(strong ? 360 : 280, now);
    f.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    f.Q.value = 1.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(strong ? 0.34 : 0.22, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.5, 0.18);
  }

  public playDuckLand(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playHunterFootstep(pos: THREE.Vector3, running: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y + 0.2, pos.z, 7);
    pan.connect(this.sfxGain);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(running ? 112 : 90, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(running ? 0.24 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(pan);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playHunterAlert(pos: THREE.Vector3): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y + 1.6, pos.z, 14);
    pan.connect(this.sfxGain);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(460, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(pan);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  /** Distinct 0.8s telegraph sound before launching a champagne cork! */
  public playCorkTelegraph(pos: THREE.Vector3): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y + 1.5, pos.z, 18);
    pan.connect(this.sfxGain);

    // Rising cork-twist tension squeak / warning tone
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.24);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(pan);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Iconic crisp CHAMPAGNE CORK POP! */
  public playCorkPop(pos: THREE.Vector3): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y, pos.z, 18);
    pan.connect(this.sfxGain);

    // Hollow bottle "bloop-POP!" resonance
    const popOsc = this.ctx.createOscillator();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(220, now);
    popOsc.frequency.exponentialRampToValueAtTime(640, now + 0.032);
    popOsc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    const popGain = this.ctx.createGain();
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.55, now + 0.006);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    popOsc.connect(popGain);
    popGain.connect(pan);
    popOsc.start(now);
    popOsc.stop(now + 0.12);

    // Crisp pressurized champagne fizz burst
    const fizz = this.ctx.createBufferSource();
    fizz.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 2400;
    hp.Q.value = 0.8;
    const fg = this.ctx.createGain();
    fg.gain.setValueAtTime(0.32, now);
    fg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    fizz.connect(hp);
    hp.connect(fg);
    fg.connect(pan);
    fizz.start(now, Math.random(), 0.2);
  }

  public playCorkFlyBy(pos: THREE.Vector3): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y, pos.z, 6);
    pan.connect(this.sfxGain);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp);
    bp.connect(g);
    g.connect(pan);
    src.start(now, Math.random(), 0.25);
  }

  public playCorkImpact(pos: THREE.Vector3): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner(this.ctx, pos.x, pos.y, pos.z, 10);
    pan.connect(this.sfxGain);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.07);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(pan);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}
