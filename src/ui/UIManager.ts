import { type GraphicsQuality } from '../config/gameConfig';
import { type ThreatIndicatorData } from '../hunters/HunterSystem';
import { type HintStateSnapshot } from '../systems/HintSystem';
import { type UserSettings } from '../systems/SettingsStore';
import { formatTimeMMSS } from '../utils/math';

export type GameScreenState = 'loading' | 'menu' | 'tutorial' | 'playing' | 'paused' | 'defeat' | 'victory';

export interface VictoryStats {
  elapsedSeconds: number;
  attempts: number;
  heartsRemaining: number;
  hitsTaken: number;
  flightsUsed: number;
  distanceMeters: number;
  hintsUsed: number;
  bestTimeSeconds: number;
}

export interface UIActions {
  onStartPlay: () => void;
  onDismissTutorial: () => void;
  onResume: () => void;
  onRetryAttempt: () => void;
  onNewGame: () => void;
  onReturnToMenu: () => void;
  onSettingsChanged: (next: UserSettings) => void;
  onToggleFullscreen: () => void;
  onReloadPage: () => void;
}

const HEART_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
const WING_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 5c-4.5 1-8.5 4.2-11.5 8.5-2 2.8-4 4.5-6.5 5.5 3.5.5 7-.3 10-2.5 3.8-2.7 6.5-6.8 8-11.5z"/><path d="M15 9.5c-2.5 1.5-5 4.2-6.8 7"/><path d="M11.5 13c-1.5 1.2-3 2.7-4.5 4.2"/></svg>`;

export class UIManager {
  private readonly root: HTMLElement;
  private readonly actions: UIActions;
  private settings: UserSettings;
  private settingsReturnState: GameScreenState = 'menu';

  // Cached DOM nodes
  private loadingEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private loadingLabelEl!: HTMLElement;
  private loadingErrorEl!: HTMLElement;

  private menuEl!: HTMLElement;
  private menuBestTimeEl!: HTMLElement;
  private tutorialEl!: HTMLElement;
  private controlsModalEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private defeatEl!: HTMLElement;
  private defeatTimeEl!: HTMLElement;
  private victoryEl!: HTMLElement;
  private victoryStatsEl!: HTMLElement;

  private hudEl!: HTMLElement;
  private heartEls: HTMLElement[] = [];
  private mutePillEl!: HTMLElement;
  private compassStripEl!: HTMLElement;
  private flightWrapEl!: HTMLElement;
  private flightFillEl!: HTMLElement;
  private hintPromptEl!: HTMLElement;
  private hintToastEl!: HTMLElement;
  private hidingWrapEl!: HTMLElement;
  private hidingFillEl!: HTMLElement;
  private stealthBadgeEl!: HTMLElement;
  private cameraTipEl!: HTMLElement;
  private threatAnchorEl!: HTMLElement;
  private threatArcEl!: HTMLElement;
  private threatWarnPillEl!: HTMLElement;
  private damageVignetteEl!: HTMLElement;
  private damageFlashTimer = 0;

  constructor(root: HTMLElement, initialSettings: UserSettings, actions: UIActions) {
    this.root = root;
    this.settings = { ...initialSettings };
    this.actions = actions;
    this.renderBaseMarkup();
    this.bindEvents();
    this.syncSettingsInputs();
  }

  private renderBaseMarkup(): void {
    this.root.innerHTML = `
      <!-- LOADING SCREEN -->
      <section class="loading-screen" data-el="loading">
        <div class="loading-card">
          <div class="game-logo-title">УТКА В АЛЬПАХ</div>
          <div class="loading-subtitle">Alpine Duck</div>
          <div class="progress-track">
            <div class="progress-fill" data-el="progress-fill"></div>
          </div>
          <div class="loading-label" data-el="loading-label">Подготовка альпийской долины...</div>
          <div class="loading-error hidden" data-el="loading-error"></div>
        </div>
      </section>

      <!-- MAIN MENU OVERLAY -->
      <section class="menu-overlay hidden" data-el="menu">
        <div class="menu-hero">
          <h1 class="game-logo-title">УТКА В АЛЬПАХ</h1>
          <p class="menu-subtitle">Найди амбар. Избеги охотников. Спрячься</p>
          <div class="menu-buttons">
            <button class="btn btn-primary" data-act="play">Играть</button>
            <button class="btn" data-act="controls">Управление</button>
            <button class="btn" data-act="settings-menu">Настройки</button>
          </div>
        </div>
        <div class="menu-footer">
          <span data-el="menu-best-time"></span>
          <span>Бернские Альпы • 300 × 300 м</span>
        </div>
      </section>

      <!-- FIRST-RUN TUTORIAL MODAL -->
      <section class="modal-backdrop hidden" data-el="tutorial">
        <div class="modal-card">
          <h2 class="modal-title">Добро пожаловать в Альпы!</h2>
          <p class="modal-subtitle">
            Найди старый деревянный амбар с изображением утки на двери, зайди внутрь и спрячься за сеном.
          </p>
          <div class="tutorial-list">
            <div class="tutorial-item">
              <span class="tutorial-badge">WASD + Мышь</span>
              <span>Бегай по деревне и вращай камеру. Нажми на экран для захвата мыши или перетаскивай её.</span>
            </div>
            <div class="tutorial-item">
              <span class="tutorial-badge">Space</span>
              <span>Удерживай для полёта до 5 секунд (в 1,5 раза быстрее бега) — перелетай заборы, кусты и ручей.</span>
            </div>
            <div class="tutorial-item">
              <span class="tutorial-badge">Охотники</span>
              <span>Прячься за домами, стогами сена и кустами. Уклоняйся от медленно летящих пробок от шампанского.</span>
            </div>
            <div class="tutorial-item">
              <span class="tutorial-badge">Цель</span>
              <span>Зайди в амбар с вырезанной уткой на двери и продержись незаметно за тюками сена 2 секунды.</span>
            </div>
          </div>
          <div class="modal-actions">
            <button class="btn btn-primary" data-act="dismiss-tutorial">Понятно, в путь!</button>
          </div>
        </div>
      </section>

      <!-- CONTROLS MODAL -->
      <section class="modal-backdrop hidden" data-el="controls-modal">
        <div class="modal-card">
          <h2 class="modal-title">Управление</h2>
          <div class="controls-grid">
            <span class="key-cap">W A S D</span><span class="key-desc">Перемещение (работает при русской и английской раскладке)</span>
            <span class="key-cap">Мышь</span><span class="key-desc">Вращение камеры (клик — захват, или перетаскивание)</span>
            <span class="key-cap">Space</span><span class="key-desc">Удерживать — полёт (до 5 с); отпустить — посадка</span>
            <span class="key-cap">H</span><span class="key-desc">Получить подсказку (когда станет доступна)</span>
            <span class="key-cap">Esc</span><span class="key-desc">Пауза</span>
            <span class="key-cap">M</span><span class="key-desc">Включить / отключить звук</span>
            <span class="key-cap">R</span><span class="key-desc">Быстрый повтор попытки после поражения</span>
          </div>
          <div class="modal-actions">
            <button class="btn btn-primary" data-act="close-controls">Закрыть</button>
          </div>
        </div>
      </section>

      <!-- SETTINGS MODAL -->
      <section class="modal-backdrop hidden" data-el="settings-modal">
        <div class="modal-card">
          <h2 class="modal-title">Настройки</h2>
          <div class="settings-list">
            <div class="setting-row">
              <label for="set-master">Общая громкость</label>
              <div class="setting-control">
                <input id="set-master" type="range" min="0" max="100" step="1" />
                <span class="setting-value" data-val="master"></span>
              </div>
            </div>
            <div class="setting-row">
              <label for="set-music">Громкость музыки</label>
              <div class="setting-control">
                <input id="set-music" type="range" min="0" max="100" step="1" />
                <span class="setting-value" data-val="music"></span>
              </div>
            </div>
            <div class="setting-row">
              <label for="set-ambient">Громкость окружающего мира</label>
              <div class="setting-control">
                <input id="set-ambient" type="range" min="0" max="100" step="1" />
                <span class="setting-value" data-val="ambient"></span>
              </div>
            </div>
            <div class="setting-row">
              <label for="set-sens">Чувствительность мыши</label>
              <div class="setting-control">
                <input id="set-sens" type="range" min="30" max="220" step="5" />
                <span class="setting-value" data-val="sens"></span>
              </div>
            </div>
            <div class="setting-row">
              <label>Качество графики</label>
              <div class="segmented" data-el="quality-group">
                <button type="button" data-quality="low">Низкое</button>
                <button type="button" data-quality="medium">Среднее</button>
                <button type="button" data-quality="high">Высокое</button>
              </div>
            </div>
            <div class="setting-row">
              <label>Динамические тени</label>
              <button type="button" class="toggle-btn" data-act="toggle-shadows">Вкл</button>
            </div>
            <div class="setting-row">
              <label>Полноэкранный режим</label>
              <button type="button" class="toggle-btn" data-act="toggle-fullscreen">Переключить</button>
            </div>
          </div>
          <div class="modal-actions">
            <button class="btn btn-primary" data-act="close-settings">Готово</button>
          </div>
        </div>
      </section>

      <!-- PAUSE MENU -->
      <section class="modal-backdrop hidden" data-el="pause">
        <div class="modal-card">
          <h2 class="modal-title">Пауза</h2>
          <p class="modal-subtitle">Игра приостановлена. Нажми «Продолжить», чтобы вернуться в долину.</p>
          <div class="modal-actions">
            <button class="btn btn-primary" data-act="resume">Продолжить</button>
            <button class="btn" data-act="retry">Начать попытку заново</button>
            <button class="btn" data-act="new-game">Новая игра</button>
            <button class="btn" data-act="settings-pause">Настройки</button>
            <button class="btn" data-act="main-menu">Главное меню</button>
          </div>
        </div>
      </section>

      <!-- DEFEAT SCREEN -->
      <section class="modal-backdrop hidden" data-el="defeat">
        <div class="modal-card">
          <h2 class="modal-title defeat-title">Тебя поймали!</h2>
          <p class="modal-subtitle">
            Охотники попали тремя пробками. При повторе попытки амбар останется на прежнем месте.
          </p>
          <div class="stats-grid" style="grid-template-columns: 1fr;">
            <div class="stat-box" style="text-align: center;">
              <div class="stat-label">Время текущей попытки</div>
              <div class="stat-val" data-el="defeat-time">0:00</div>
            </div>
          </div>
          <div class="modal-actions">
            <button class="btn btn-primary" data-act="retry">Попробовать снова (R)</button>
            <button class="btn" data-act="new-game">Новая игра</button>
            <button class="btn" data-act="main-menu">Главное меню</button>
          </div>
        </div>
      </section>

      <!-- VICTORY SCREEN -->
      <section class="modal-backdrop hidden" data-el="victory">
        <div class="modal-card">
          <h2 class="modal-title victory-title">Ты в безопасности!</h2>
          <p class="modal-subtitle">Амбар найден. Охотники потеряли твой след</p>
          <div class="stats-grid" data-el="victory-stats"></div>
          <div class="modal-actions horizontal">
            <button class="btn btn-primary" data-act="new-game">Новая игра</button>
            <button class="btn" data-act="main-menu">Главное меню</button>
          </div>
        </div>
      </section>

      <!-- ACTIVE IN-GAME HUD -->
      <section class="hud-layer hidden" data-el="hud">
        <div class="hud-hearts" aria-label="Здоровье">
          <span class="heart-icon" style="color: #e44a42;" data-heart="0">${HEART_SVG}</span>
          <span class="heart-icon" style="color: #e44a42;" data-heart="1">${HEART_SVG}</span>
          <span class="heart-icon" style="color: #e44a42;" data-heart="2">${HEART_SVG}</span>
          <span class="hud-mute-pill hidden" data-el="mute-pill">ЗВУК ВЫКЛ</span>
        </div>

        <div class="hud-stealth-badge hidden" data-el="stealth-badge">В укрытии</div>

        <div class="hud-top-center">
          <div class="hud-objective">Найди амбар</div>
          <div class="hud-compass" aria-hidden="true">
            <div class="compass-strip" data-el="compass-strip"></div>
            <div class="compass-caret"></div>
          </div>
        </div>

        <div class="hud-hint-toast hidden" data-el="hint-toast"></div>
        <div class="threat-warning-pill hidden" data-el="threat-warn">Осторожно — пробка!</div>

        <div class="hud-hiding hidden" data-el="hiding-wrap">
          <div class="hud-hiding-label">Прячемся...</div>
          <div class="hud-hiding-track">
            <div class="hud-hiding-fill" data-el="hiding-fill"></div>
          </div>
        </div>

        <div class="hud-hint-prompt hidden" data-el="hint-prompt">Нажми H, если нужна подсказка</div>

        <div class="hud-flight" data-el="flight-wrap">
          <span class="wing-icon">${WING_SVG}</span>
          <div class="flight-bar-track">
            <div class="flight-bar-fill" data-el="flight-fill"></div>
          </div>
        </div>

        <div class="hud-camera-tip" data-el="camera-tip">Клик или перетаскивание — камера • Esc — пауза</div>

        <div class="threat-ring-anchor hidden" data-el="threat-anchor">
          <div class="threat-arc" data-el="threat-arc"></div>
        </div>

        <div class="damage-vignette" data-el="damage-vignette"></div>
      </section>
    `;

    // Query DOM references
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector(sel) as T;
    this.loadingEl = q('[data-el="loading"]');
    this.progressFillEl = q('[data-el="progress-fill"]');
    this.loadingLabelEl = q('[data-el="loading-label"]');
    this.loadingErrorEl = q('[data-el="loading-error"]');

    this.menuEl = q('[data-el="menu"]');
    this.menuBestTimeEl = q('[data-el="menu-best-time"]');
    this.tutorialEl = q('[data-el="tutorial"]');
    this.controlsModalEl = q('[data-el="controls-modal"]');
    this.settingsModalEl = q('[data-el="settings-modal"]');
    this.pauseEl = q('[data-el="pause"]');
    this.defeatEl = q('[data-el="defeat"]');
    this.defeatTimeEl = q('[data-el="defeat-time"]');
    this.victoryEl = q('[data-el="victory"]');
    this.victoryStatsEl = q('[data-el="victory-stats"]');

    this.hudEl = q('[data-el="hud"]');
    this.heartEls = [q('[data-heart="0"]'), q('[data-heart="1"]'), q('[data-heart="2"]')];
    this.mutePillEl = q('[data-el="mute-pill"]');
    this.compassStripEl = q('[data-el="compass-strip"]');
    this.flightWrapEl = q('[data-el="flight-wrap"]');
    this.flightFillEl = q('[data-el="flight-fill"]');
    this.hintPromptEl = q('[data-el="hint-prompt"]');
    this.hintToastEl = q('[data-el="hint-toast"]');
    this.hidingWrapEl = q('[data-el="hiding-wrap"]');
    this.hidingFillEl = q('[data-el="hiding-fill"]');
    this.stealthBadgeEl = q('[data-el="stealth-badge"]');
    this.cameraTipEl = q('[data-el="camera-tip"]');
    this.threatAnchorEl = q('[data-el="threat-anchor"]');
    this.threatArcEl = q('[data-el="threat-arc"]');
    this.threatWarnPillEl = q('[data-el="threat-warn"]');
    this.damageVignetteEl = q('[data-el="damage-vignette"]');

    this.buildCompassTicks();
  }

  private buildCompassTicks(): void {
    // 360-degree seamless compass strip spanning -360..+720 degrees (0 = North!)
    const labels: Array<[number, string, boolean]> = [
      [0, 'С', true],
      [45, 'СВ', false],
      [90, 'В', false],
      [135, 'ЮВ', false],
      [180, 'Ю', false],
      [225, 'ЮЗ', false],
      [270, 'З', false],
      [315, 'СЗ', false],
    ];
    const pxPerDeg = 1.6;
    const html: string[] = [];
    for (let wrap = -1; wrap <= 1; wrap++) {
      for (const [deg, text, isNorth] of labels) {
        const totalDeg = deg + wrap * 360;
        const left = totalDeg * pxPerDeg;
        html.push(
          `<span class="compass-mark ${isNorth ? 'north' : ''}" style="left:${left}px">${text}</span>`,
        );
      }
    }
    this.compassStripEl.innerHTML = html.join('');
  }

  private bindEvents(): void {
    const onAct = (act: string, fn: () => void) => {
      this.root.querySelectorAll(`[data-act="${act}"]`).forEach((btn) => {
        btn.addEventListener('click', fn);
      });
    };

    onAct('play', () => this.actions.onStartPlay());
    onAct('dismiss-tutorial', () => this.actions.onDismissTutorial());
    onAct('resume', () => this.actions.onResume());
    onAct('retry', () => this.actions.onRetryAttempt());
    onAct('new-game', () => this.actions.onNewGame());
    onAct('main-menu', () => this.actions.onReturnToMenu());
    onAct('toggle-fullscreen', () => this.actions.onToggleFullscreen());

    onAct('controls', () => {
      this.controlsModalEl.classList.remove('hidden');
    });
    onAct('close-controls', () => {
      this.controlsModalEl.classList.add('hidden');
    });

    onAct('settings-menu', () => {
      this.settingsReturnState = 'menu';
      this.settingsModalEl.classList.remove('hidden');
    });
    onAct('settings-pause', () => {
      this.settingsReturnState = 'paused';
      this.pauseEl.classList.add('hidden');
      this.settingsModalEl.classList.remove('hidden');
    });
    onAct('close-settings', () => {
      this.settingsModalEl.classList.add('hidden');
      if (this.settingsReturnState === 'paused') {
        this.pauseEl.classList.remove('hidden');
      }
    });

    // Settings sliders & toggles
    const bindSlider = (id: string, onChange: (v: number) => void) => {
      const el = this.root.querySelector(`#${id}`) as HTMLInputElement;
      el.addEventListener('input', () => {
        onChange(Number(el.value));
        this.syncSettingsInputs();
        this.actions.onSettingsChanged({ ...this.settings });
      });
    };

    bindSlider('set-master', (v) => {
      this.settings.masterVolume = v / 100;
      if (v > 0) this.settings.muted = false;
    });
    bindSlider('set-music', (v) => {
      this.settings.musicVolume = v / 100;
    });
    bindSlider('set-ambient', (v) => {
      this.settings.ambientVolume = v / 100;
    });
    bindSlider('set-sens', (v) => {
      this.settings.mouseSensitivity = v / 100;
    });

    this.root.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = (btn as HTMLElement).dataset.quality as GraphicsQuality;
        this.settings.graphicsQuality = q;
        this.syncSettingsInputs();
        this.actions.onSettingsChanged({ ...this.settings });
      });
    });

    onAct('toggle-shadows', () => {
      this.settings.shadowsEnabled = !this.settings.shadowsEnabled;
      this.syncSettingsInputs();
      this.actions.onSettingsChanged({ ...this.settings });
    });
  }

  public updateSettingsExternal(next: UserSettings): void {
    this.settings = { ...next };
    this.syncSettingsInputs();
  }

  private syncSettingsInputs(): void {
    const setRange = (id: string, val: number, labelKey: string, text: string) => {
      const input = this.root.querySelector(`#${id}`) as HTMLInputElement | null;
      if (input) input.value = String(Math.round(val));
      const lbl = this.root.querySelector(`[data-val="${labelKey}"]`);
      if (lbl) lbl.textContent = text;
    };

    setRange('set-master', this.settings.masterVolume * 100, 'master', `${Math.round(this.settings.masterVolume * 100)}%`);
    setRange('set-music', this.settings.musicVolume * 100, 'music', `${Math.round(this.settings.musicVolume * 100)}%`);
    setRange('set-ambient', this.settings.ambientVolume * 100, 'ambient', `${Math.round(this.settings.ambientVolume * 100)}%`);
    setRange('set-sens', this.settings.mouseSensitivity * 100, 'sens', `${this.settings.mouseSensitivity.toFixed(1)}×`);

    this.root.querySelectorAll('[data-quality]').forEach((btn) => {
      const q = (btn as HTMLElement).dataset.quality;
      btn.classList.toggle('active', q === this.settings.graphicsQuality);
    });

    const shadowBtn = this.root.querySelector('[data-act="toggle-shadows"]');
    if (shadowBtn) {
      shadowBtn.textContent = this.settings.shadowsEnabled ? 'Вкл' : 'Выкл';
      shadowBtn.classList.toggle('on', this.settings.shadowsEnabled);
    }

    this.mutePillEl.classList.toggle('hidden', !this.settings.muted);
  }

  public setLoadingProgress(ratio: number, label: string): void {
    this.progressFillEl.style.width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
    this.loadingLabelEl.textContent = label;
  }

  public showLoadingError(message: string): void {
    this.loadingErrorEl.classList.remove('hidden');
    this.loadingErrorEl.innerHTML = `
      <div>${message}</div>
      <button class="btn btn-primary" style="margin-top:12px; width:100%;" data-act="reload-err">Повторить загрузку</button>
    `;
    const btn = this.loadingErrorEl.querySelector('[data-act="reload-err"]');
    btn?.addEventListener('click', () => this.actions.onReloadPage());
  }

  public setBestTime(bestSeconds: number | null): void {
    this.menuBestTimeEl.textContent =
      bestSeconds !== null ? `Лучшее время: ${formatTimeMMSS(bestSeconds)}` : 'Найди спрятанный амбар в деревне';
  }

  public setScreen(state: GameScreenState): void {
    if (state !== 'loading') {
      this.loadingEl.classList.add('fade-out');
      window.setTimeout(() => {
        if (!this.loadingEl.classList.contains('hidden')) {
          this.loadingEl.classList.add('hidden');
        }
      }, 450);
    } else {
      this.loadingEl.classList.remove('hidden', 'fade-out');
    }

    this.menuEl.classList.toggle('hidden', state !== 'menu');
    this.tutorialEl.classList.toggle('hidden', state !== 'tutorial');
    this.pauseEl.classList.toggle('hidden', state !== 'paused');
    this.defeatEl.classList.toggle('hidden', state !== 'defeat');
    this.victoryEl.classList.toggle('hidden', state !== 'victory');
    this.hudEl.classList.toggle('hidden', state !== 'playing');

    if (state !== 'menu' && state !== 'paused') {
      this.settingsModalEl.classList.add('hidden');
      this.controlsModalEl.classList.add('hidden');
    }
  }

  public triggerDamageFlash(): void {
    this.damageFlashTimer = 0.55;
    this.damageVignetteEl.classList.add('flash');
  }

  public showDefeat(attemptSeconds: number): void {
    this.defeatTimeEl.textContent = formatTimeMMSS(attemptSeconds);
    this.setScreen('defeat');
  }

  public showVictory(stats: VictoryStats): void {
    this.victoryStatsEl.innerHTML = `
      <div class="stat-box"><div class="stat-label">Время попытки</div><div class="stat-val">${formatTimeMMSS(stats.elapsedSeconds)}</div></div>
      <div class="stat-box"><div class="stat-label">Лучшее время</div><div class="stat-val" style="color:#f3d078">${formatTimeMMSS(stats.bestTimeSeconds)}</div></div>
      <div class="stat-box"><div class="stat-label">Количество попыток</div><div class="stat-val">${stats.attempts}</div></div>
      <div class="stat-box"><div class="stat-label">Оставшиеся сердечки</div><div class="stat-val">${stats.heartsRemaining} / 3</div></div>
      <div class="stat-box"><div class="stat-label">Получено попаданий</div><div class="stat-val">${stats.hitsTaken}</div></div>
      <div class="stat-box"><div class="stat-label">Использовано полётов</div><div class="stat-val">${stats.flightsUsed}</div></div>
      <div class="stat-box"><div class="stat-label">Пройденное расстояние</div><div class="stat-val">${Math.round(stats.distanceMeters)} м</div></div>
      <div class="stat-box"><div class="stat-label">Использовано подсказок</div><div class="stat-val">${stats.hintsUsed}</div></div>
    `;
    this.setScreen('victory');
  }

  public updateHud(params: {
    dt: number;
    hearts: number;
    flightRatio: number;
    isFlying: boolean;
    isWaitingCooldown: boolean;
    isRecharging: boolean;
    cameraYaw: number;
    pointerLocked: boolean;
    inCover: boolean;
    threat: ThreatIndicatorData;
    hint: HintStateSnapshot;
    isHiding: boolean;
    hideRatio: number;
  }): void {
    // 1. Hearts
    for (let i = 0; i < this.heartEls.length; i++) {
      this.heartEls[i].classList.toggle('lost', i >= params.hearts);
    }

    // 2. Flight Stamina Gauge
    this.flightFillEl.style.width = `${Math.round(params.flightRatio * 100)}%`;
    this.flightWrapEl.classList.toggle('flying', params.isFlying);
    this.flightWrapEl.classList.toggle('cooldown', params.isWaitingCooldown);
    this.flightWrapEl.classList.toggle('recharging', params.isRecharging);
    this.flightWrapEl.classList.toggle('empty', params.flightRatio <= 0.01);

    // 3. Minimalist Cardinal Compass (cameraYaw=0 => looking North (-Z) => 0 deg!)
    let headingDeg = ((-params.cameraYaw * 180) / Math.PI) % 360;
    if (headingDeg < 0) headingDeg += 360;
    const offsetPx = 105 - headingDeg * 1.6;
    this.compassStripEl.style.transform = `translateX(${offsetPx.toFixed(1)}px)`;

    // 4. Cover badge & camera pointer lock tip
    this.stealthBadgeEl.classList.toggle('hidden', !params.inCover);
    this.cameraTipEl.textContent = params.pointerLocked
      ? 'Мышь — камера • Space — полёт • Esc — пауза'
      : 'Клик или перетаскивание — камера • Esc — пауза';

    // 5. Threat directional edge arc & warning banner
    if (params.threat.active) {
      this.threatAnchorEl.classList.remove('hidden');
      const deg = (params.threat.relativeAngle * 180) / Math.PI;
      this.threatAnchorEl.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
      this.threatArcEl.classList.toggle('aiming', params.threat.isAiming);
      this.threatWarnPillEl.classList.toggle('hidden', !params.threat.isAiming);
    } else {
      this.threatAnchorEl.classList.add('hidden');
      this.threatWarnPillEl.classList.add('hidden');
    }

    // 6. Hint prompt ("Нажми H, если нужна подсказка") & active hint text
    this.hintPromptEl.classList.toggle('hidden', !params.hint.promptAvailable || Boolean(params.hint.activeHintText));
    if (params.hint.activeHintText) {
      this.hintToastEl.textContent = params.hint.activeHintText;
      this.hintToastEl.classList.remove('hidden');
    } else {
      this.hintToastEl.classList.add('hidden');
    }

    // 7. Barn hiding progress ("Прячемся...")
    this.hidingWrapEl.classList.toggle('hidden', !params.isHiding);
    if (params.isHiding) {
      this.hidingFillEl.style.width = `${Math.round(params.hideRatio * 100)}%`;
    }

    // 8. Soft damage vignette fade
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - params.dt);
      if (this.damageFlashTimer <= 0) {
        this.damageVignetteEl.classList.remove('flash');
      }
    }
  }
}
