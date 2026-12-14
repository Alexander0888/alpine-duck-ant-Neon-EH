import { type BarnSpotConfig, GAME_CONFIG } from '../config/gameConfig';

export interface HintStateSnapshot {
  promptAvailable: boolean;
  availableTier: 0 | 1 | 2;
  activeHintText: string | null;
  activeHintTimer: number;
  hintsUsed: number;
}

export class HintSystem {
  private elapsedGameplaySeconds = 0;
  private unlockedTier: 0 | 1 | 2 = 0;
  private revealedTier: 0 | 1 | 2 = 0;
  private activeHintText: string | null = null;
  private activeHintTimer = 0;
  public hintsUsed = 0;

  public reset(): void {
    this.elapsedGameplaySeconds = 0;
    this.unlockedTier = 0;
    this.revealedTier = 0;
    this.activeHintText = null;
    this.activeHintTimer = 0;
    this.hintsUsed = 0;
  }

  public update(dt: number): void {
    this.elapsedGameplaySeconds += dt;

    if (this.elapsedGameplaySeconds >= GAME_CONFIG.hints.firstHintDelaySeconds && this.unlockedTier < 1) {
      this.unlockedTier = 1;
    }
    if (
      this.elapsedGameplaySeconds >=
        GAME_CONFIG.hints.firstHintDelaySeconds + GAME_CONFIG.hints.secondHintDelaySeconds &&
      this.unlockedTier < 2
    ) {
      this.unlockedTier = 2;
    }

    if (this.activeHintTimer > 0) {
      this.activeHintTimer = Math.max(0, this.activeHintTimer - dt);
      if (this.activeHintTimer === 0) {
        this.activeHintText = null;
      }
    }
  }

  /** Requests the currently unlocked hint tier on keypress `H`. Returns the hint string or null if not yet available. */
  public requestHint(spot: BarnSpotConfig): string | null {
    if (this.unlockedTier === 0) return null;

    if (this.unlockedTier === 2) {
      if (this.revealedTier < 2) {
        this.revealedTier = 2;
        this.hintsUsed++;
      }
      this.activeHintText = spot.hintSpecific;
      this.activeHintTimer = 11.0;
      return this.activeHintText;
    }

    if (this.revealedTier < 1) {
      this.revealedTier = 1;
      this.hintsUsed++;
    }
    this.activeHintText = spot.hintGeneral;
    this.activeHintTimer = 11.0;
    return this.activeHintText;
  }

  /** Helper for tests to simulate active gameplay time advancing */
  public advanceTimeForTest(seconds: number): void {
    this.update(seconds);
  }

  public getSnapshot(): HintStateSnapshot {
    return {
      promptAvailable: this.unlockedTier > this.revealedTier,
      availableTier: this.unlockedTier,
      activeHintText: this.activeHintText,
      activeHintTimer: this.activeHintTimer,
      hintsUsed: this.hintsUsed,
    };
  }
}
