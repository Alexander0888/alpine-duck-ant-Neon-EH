import { type GraphicsQuality } from '../config/gameConfig';

export interface UserSettings {
  masterVolume: number;
  musicVolume: number;
  ambientVolume: number;
  muted: boolean;
  mouseSensitivity: number;
  graphicsQuality: GraphicsQuality;
  shadowsEnabled: boolean;
  tutorialSeen: boolean;
}

const SETTINGS_KEY = 'alpine_duck_settings_v1';
const BEST_TIME_KEY = 'alpine_duck_best_time_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  masterVolume: 0.78,
  musicVolume: 0.44,
  ambientVolume: 0.72,
  muted: false,
  mouseSensitivity: 1.0,
  graphicsQuality: 'high',
  shadowsEnabled: true,
  tutorialSeen: false,
};

export function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      masterVolume: typeof parsed.masterVolume === 'number' ? parsed.masterVolume : DEFAULT_SETTINGS.masterVolume,
      musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : DEFAULT_SETTINGS.musicVolume,
      ambientVolume: typeof parsed.ambientVolume === 'number' ? parsed.ambientVolume : DEFAULT_SETTINGS.ambientVolume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      mouseSensitivity:
        typeof parsed.mouseSensitivity === 'number' ? parsed.mouseSensitivity : DEFAULT_SETTINGS.mouseSensitivity,
      graphicsQuality:
        parsed.graphicsQuality === 'low' || parsed.graphicsQuality === 'medium' || parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : DEFAULT_SETTINGS.graphicsQuality,
      shadowsEnabled:
        typeof parsed.shadowsEnabled === 'boolean' ? parsed.shadowsEnabled : DEFAULT_SETTINGS.shadowsEnabled,
      tutorialSeen: typeof parsed.tutorialSeen === 'boolean' ? parsed.tutorialSeen : DEFAULT_SETTINGS.tutorialSeen,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage quota or private mode fallback
  }
}

export function loadBestTime(): number | null {
  try {
    const raw = localStorage.getItem(BEST_TIME_KEY);
    if (!raw) return null;
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

export function updateBestTime(elapsedSeconds: number): number {
  const prev = loadBestTime();
  const best = prev === null ? elapsedSeconds : Math.min(prev, elapsedSeconds);
  try {
    localStorage.setItem(BEST_TIME_KEY, best.toFixed(2));
  } catch {
    // ignore
  }
  return best;
}
