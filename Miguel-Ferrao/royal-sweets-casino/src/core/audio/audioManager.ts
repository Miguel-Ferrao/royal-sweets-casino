import { Howl, Howler } from 'howler';
import anticipationWav from './sfx/anticipation.wav';
import bgmWav from './sfx/bgm.wav';
import bigWinWav from './sfx/big_win.wav';
import bombExplodeWav from './sfx/bomb_explode.wav';
import bombLandWav from './sfx/bomb_land.wav';
import cascadeWav from './sfx/cascade.wav';
import clickWav from './sfx/click.wav';
import coinTickWav from './sfx/coin_tick.wav';
import dropWav from './sfx/drop.wav';
import freeSpinsTriggerWav from './sfx/free_spins_trigger.wav';
import megaWinWav from './sfx/mega_win.wav';
import scatterLandWav from './sfx/scatter_land.wav';
import sensationalWinWav from './sfx/sensational_win.wav';
import spinStartWav from './sfx/spin_start.wav';

export type SfxKey =
  | 'click'
  | 'spin_start'
  | 'drop'
  | 'cascade'
  | 'scatter_land'
  | 'anticipation'
  | 'bomb_land'
  | 'bomb_explode'
  | 'free_spins_trigger'
  | 'big_win'
  | 'mega_win'
  | 'sensational_win'
  | 'coin_tick';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  musicEnabled: boolean;
}

const STORAGE_KEY = 'royal-sweets-audio-settings-v1';

const DEFAULT_SETTINGS: AudioSettings = {
  muted: false,
  masterVolume: 0.75,
  musicVolume: 0.35,
  sfxVolume: 0.85,
  musicEnabled: true,
};

const SFX_PATHS: Record<SfxKey, { src: string; baseVolume: number }> = {
  click: { src: clickWav, baseVolume: 0.55 },
  spin_start: { src: spinStartWav, baseVolume: 0.5 },
  drop: { src: dropWav, baseVolume: 0.45 },
  cascade: { src: cascadeWav, baseVolume: 0.65 },
  scatter_land: { src: scatterLandWav, baseVolume: 0.75 },
  anticipation: { src: anticipationWav, baseVolume: 0.6 },
  bomb_land: { src: bombLandWav, baseVolume: 0.7 },
  bomb_explode: { src: bombExplodeWav, baseVolume: 0.85 },
  free_spins_trigger: { src: freeSpinsTriggerWav, baseVolume: 0.85 },
  big_win: { src: bigWinWav, baseVolume: 0.85 },
  mega_win: { src: megaWinWav, baseVolume: 0.9 },
  sensational_win: { src: sensationalWinWav, baseVolume: 0.95 },
  coin_tick: { src: coinTickWav, baseVolume: 0.32 },
};

type AudioListener = (settings: AudioSettings) => void;

class AudioManager {
  private settings: AudioSettings;
  private sfxMap = new Map<SfxKey, Howl>();
  private bgm: Howl | null = null;
  private bgmPlaying = false;
  private initialized = false;
  private listeners = new Set<AudioListener>();

  constructor() {
    this.settings = this.loadSettings();
    Howler.mute(this.settings.muted);
    Howler.volume(this.settings.masterVolume);
  }

  private loadSettings(): AudioSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota errors
    }
  }

  private emit(): void {
    const snap = { ...this.settings };
    this.listeners.forEach((fn) => fn(snap));
  }

  public subscribe(listener: AudioListener): () => void {
    this.listeners.add(listener);
    listener({ ...this.settings });
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    (Object.keys(SFX_PATHS) as SfxKey[]).forEach((key) => {
      const { src, baseVolume } = SFX_PATHS[key];
      this.sfxMap.set(
        key,
        new Howl({
          src: [src],
          format: ['wav'],
          volume: baseVolume * this.settings.sfxVolume,
          preload: true,
        })
      );
    });

    this.bgm = new Howl({
      src: [bgmWav],
      format: ['wav'],
      loop: true,
      volume: this.settings.musicVolume,
      preload: true,
    });
  }

  /**
   * Safe unlock called on first user gesture to satisfy browser autoplay rules.
   */
  public unlockAndStartMusic(): void {
    this.init();
    if (this.settings.musicEnabled && !this.settings.muted && !this.bgmPlaying) {
      this.startBgm();
    }
  }

  public startBgm(): void {
    this.init();
    if (!this.bgm || this.bgmPlaying || !this.settings.musicEnabled) return;
    this.bgm.volume(this.settings.musicVolume);
    this.bgm.play();
    this.bgmPlaying = true;
  }

  public stopBgm(): void {
    if (!this.bgm) return;
    this.bgm.stop();
    this.bgmPlaying = false;
  }

  public play(key: SfxKey, opts?: { rate?: number; volumeScale?: number }): number | undefined {
    this.init();
    if (this.settings.muted || this.settings.sfxVolume <= 0) return undefined;
    const howl = this.sfxMap.get(key);
    if (!howl) return undefined;

    const base = SFX_PATHS[key].baseVolume;
    const vol = Math.min(1, base * this.settings.sfxVolume * (opts?.volumeScale ?? 1));
    const id = howl.play();
    howl.volume(vol, id);
    if (opts?.rate !== undefined) {
      howl.rate(opts.rate, id);
    }
    return id;
  }

  /**
   * Plays the cascade win chime with ascending pitch per consecutive cascade combo.
   */
  public playCascade(cascadeIndex: number): void {
    const pitchRate = 1.0 + Math.min(cascadeIndex, 10) * 0.095;
    this.play('cascade', { rate: pitchRate });
  }

  public playDrop(columnIndex = 0): void {
    const pitchRate = 0.94 + columnIndex * 0.03;
    this.play('drop', { rate: pitchRate, volumeScale: 0.72 });
  }

  public playWinFanfare(tier: 'big' | 'mega' | 'sensational'): void {
    const map = {
      big: 'big_win',
      mega: 'mega_win',
      sensational: 'sensational_win',
    } as const;
    this.play(map[tier]);
  }

  public toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    Howler.mute(this.settings.muted);
    if (!this.settings.muted && this.settings.musicEnabled && !this.bgmPlaying && this.initialized) {
      this.startBgm();
    }
    this.saveSettings();
    this.emit();
  }

  public toggleMusic(): void {
    this.settings.musicEnabled = !this.settings.musicEnabled;
    if (this.settings.musicEnabled) {
      this.startBgm();
    } else {
      this.stopBgm();
    }
    this.saveSettings();
    this.emit();
  }

  public setMasterVolume(v: number): void {
    this.settings.masterVolume = Math.max(0, Math.min(1, v));
    Howler.volume(this.settings.masterVolume);
    this.saveSettings();
    this.emit();
  }

  public setMusicVolume(v: number): void {
    this.settings.musicVolume = Math.max(0, Math.min(1, v));
    if (this.bgm) {
      this.bgm.volume(this.settings.musicVolume);
    }
    this.saveSettings();
    this.emit();
  }

  public setSfxVolume(v: number): void {
    this.settings.sfxVolume = Math.max(0, Math.min(1, v));
    this.sfxMap.forEach((howl, key) => {
      howl.volume(SFX_PATHS[key].baseVolume * this.settings.sfxVolume);
    });
    this.saveSettings();
    this.emit();
  }
}

export const audioManager = new AudioManager();
