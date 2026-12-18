import { Howl, Howler } from 'howler';
import anticipationWav from './sfx/anticipation.wav';
import bgmWav from './sfx/bgm.wav';
import bgmFiveLionsWav from './sfx/bgm_five_lions.wav';
import bgmFiveLionsFsWav from './sfx/bgm_five_lions_fs.wav';
import bgmSugarRushWav from './sfx/bgm_sugar_rush.wav';
import bgmSugarRushFsWav from './sfx/bgm_sugar_rush_fs.wav';
import bigWinWav from './sfx/big_win.wav';
import bombExplodeWav from './sfx/bomb_explode.wav';
import bombLandWav from './sfx/bomb_land.wav';
import cascadeWav from './sfx/cascade.wav';
import clickWav from './sfx/click.wav';
import coinTickWav from './sfx/coin_tick.wav';
import dropWav from './sfx/drop.wav';
import freeSpinsTriggerWav from './sfx/free_spins_trigger.wav';
import gongWav from './sfx/gong.wav';
import lionRoarWav from './sfx/lion_roar.wav';
import megaWinWav from './sfx/mega_win.wav';
import megawaysReelWav from './sfx/megaways_reel.wav';
import scatterLandWav from './sfx/scatter_land.wav';
import sensationalWinWav from './sfx/sensational_win.wav';
import spinStartWav from './sfx/spin_start.wav';
import spotChargeWav from './sfx/spot_charge.wav';
import spotMarkWav from './sfx/spot_mark.wav';
import taikoAnticipationWav from './sfx/taiko_anticipation.wav';

export type SfxKey =
  | 'click'
  | 'spin_start'
  | 'drop'
  | 'cascade'
  | 'scatter_land'
  | 'anticipation'
  | 'bomb_land'
  | 'bomb_explode'
  | 'spot_mark'
  | 'spot_charge'
  | 'gong'
  | 'lion_roar'
  | 'megaways_reel'
  | 'taiko_anticipation'
  | 'free_spins_trigger'
  | 'big_win'
  | 'mega_win'
  | 'sensational_win'
  | 'coin_tick';

export type BgmTrackId =
  | 'sweet-bonanza'
  | 'sugar-rush'
  | 'sugar-rush-fs'
  | 'five-lions'
  | 'five-lions-fs';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  musicEnabled: boolean;
}

const STORAGE_KEY = 'royal-sweets-audio-settings-v2';

const DEFAULT_SETTINGS: AudioSettings = {
  muted: false,
  masterVolume: 0.72,
  musicVolume: 0.24,
  sfxVolume: 0.82,
  musicEnabled: true,
};

/** Exact Just-Intonation Major Scale ratios (C-D-E-F-G-A-B-C-D-E) for joyful ascending cascades */
const MAJOR_SCALE_RATIOS = [
  1.0,
  9 / 8,
  5 / 4,
  4 / 3,
  3 / 2,
  5 / 3,
  15 / 8,
  2.0,
  9 / 4,
  5 / 2,
];

const SFX_PATHS: Record<SfxKey, { src: string; baseVolume: number }> = {
  click: { src: clickWav, baseVolume: 0.45 },
  spin_start: { src: spinStartWav, baseVolume: 0.45 },
  drop: { src: dropWav, baseVolume: 0.42 },
  cascade: { src: cascadeWav, baseVolume: 0.68 },
  scatter_land: { src: scatterLandWav, baseVolume: 0.72 },
  anticipation: { src: anticipationWav, baseVolume: 0.55 },
  bomb_land: { src: bombLandWav, baseVolume: 0.65 },
  bomb_explode: { src: bombExplodeWav, baseVolume: 0.78 },
  spot_mark: { src: spotMarkWav, baseVolume: 0.48 },
  spot_charge: { src: spotChargeWav, baseVolume: 0.66 },
  gong: { src: gongWav, baseVolume: 0.84 },
  lion_roar: { src: lionRoarWav, baseVolume: 0.76 },
  megaways_reel: { src: megawaysReelWav, baseVolume: 0.56 },
  taiko_anticipation: { src: taikoAnticipationWav, baseVolume: 0.68 },
  free_spins_trigger: { src: freeSpinsTriggerWav, baseVolume: 0.8 },
  big_win: { src: bigWinWav, baseVolume: 0.8 },
  mega_win: { src: megaWinWav, baseVolume: 0.85 },
  sensational_win: { src: sensationalWinWav, baseVolume: 0.88 },
  coin_tick: { src: coinTickWav, baseVolume: 0.28 },
};

const BGM_TRACK_SRCS: Record<BgmTrackId, { src: string; gainScale: number }> = {
  'sweet-bonanza': { src: bgmWav, gainScale: 1.0 },
  'sugar-rush': { src: bgmSugarRushWav, gainScale: 1.05 },
  'sugar-rush-fs': { src: bgmSugarRushFsWav, gainScale: 1.15 },
  'five-lions': { src: bgmFiveLionsWav, gainScale: 1.05 },
  'five-lions-fs': { src: bgmFiveLionsFsWav, gainScale: 1.15 },
};

const LONG_SFX_TO_STOP_ON_EXIT: SfxKey[] = [
  'anticipation',
  'taiko_anticipation',
  'gong',
  'free_spins_trigger',
  'big_win',
  'mega_win',
  'sensational_win',
];

type AudioListener = (settings: AudioSettings) => void;

/**
 * Centralized Casino Audio Manager with STRICT single-channel BGM lifecycle.
 * Guarantees:
 * - At most ONE BGM track can ever exist/play at any moment.
 * - Exiting any slot to the Lobby immediately stops & destroys the active BGM node & timers.
 * - Switching slots or toggling Free Spins cleanly tears down the prior track before starting the next.
 */
class AudioManager {
  private settings: AudioSettings;
  private sfxMap = new Map<SfxKey, Howl>();
  private activeBgmHowl: Howl | null = null;
  private activeBgmTrack: BgmTrackId | null = null;
  private desiredBgmTrack: BgmTrackId | null = null;
  private bgmPlaying = false;
  private sfxInitialized = false;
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
    if (this.sfxInitialized) return;
    this.sfxInitialized = true;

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
  }

  /**
   * Immediately stops and destroys the current active BGM Howl instance.
   * Ensures ZERO overlapping music channels or leaked audio nodes.
   */
  private destroyActiveBgmNode(): void {
    if (this.activeBgmHowl) {
      try {
        this.activeBgmHowl.stop();
        this.activeBgmHowl.unload();
      } catch {
        // Ignore teardown errors
      }
      this.activeBgmHowl = null;
    }
    this.activeBgmTrack = null;
    this.bgmPlaying = false;
  }

  private startTrackInternal(trackId: BgmTrackId): void {
    this.init();
    if (!this.settings.musicEnabled || this.settings.muted) {
      this.destroyActiveBgmNode();
      return;
    }

    // Already playing this exact track on the single active channel
    if (this.activeBgmTrack === trackId && this.activeBgmHowl && this.bgmPlaying) {
      const { gainScale } = BGM_TRACK_SRCS[trackId];
      this.activeBgmHowl.volume(Math.min(1, this.settings.musicVolume * gainScale));
      return;
    }

    // Strictly tear down any prior BGM track before instantiating the new one
    this.destroyActiveBgmNode();

    const { src, gainScale } = BGM_TRACK_SRCS[trackId];
    const targetVol = Math.min(1, this.settings.musicVolume * gainScale);
    const howl = new Howl({
      src: [src],
      format: ['wav'],
      loop: true,
      volume: targetVol,
      preload: true,
    });

    this.activeBgmHowl = howl;
    this.activeBgmTrack = trackId;
    this.bgmPlaying = true;
    howl.play();
  }

  /**
   * Called when entering a slot game. Registers the slot's active BGM track
   * and immediately destroys any previous slot's audio.
   */
  public enterSlotAudio(trackId: BgmTrackId): void {
    this.desiredBgmTrack = trackId;
    if (this.activeBgmTrack !== trackId) {
      this.destroyActiveBgmNode();
    }
    if (this.settings.musicEnabled && !this.settings.muted) {
      this.startTrackInternal(trackId);
    }
  }

  /**
   * Seamlessly switches the single active BGM channel (e.g., Base Game <-> Free Spins).
   */
  public switchBgmTrack(trackId: BgmTrackId): void {
    this.desiredBgmTrack = trackId;
    if (this.settings.musicEnabled && !this.settings.muted) {
      this.startTrackInternal(trackId);
    } else {
      this.destroyActiveBgmNode();
    }
  }

  /**
   * Safe unlock called on first user gesture inside a slot.
   * NEVER starts BGM when in the Lobby (`desiredBgmTrack === null`).
   */
  public unlockAndStartMusic(trackId?: BgmTrackId): void {
    this.init();
    if (trackId) {
      this.desiredBgmTrack = trackId;
    }
    if (
      this.desiredBgmTrack &&
      this.settings.musicEnabled &&
      !this.settings.muted &&
      (!this.bgmPlaying || this.activeBgmTrack !== this.desiredBgmTrack)
    ) {
      this.startTrackInternal(this.desiredBgmTrack);
    }
  }

  public startBgm(): void {
    if (!this.desiredBgmTrack) return;
    this.startTrackInternal(this.desiredBgmTrack);
  }

  public stopBgm(): void {
    this.destroyActiveBgmNode();
  }

  /**
   * Called when leaving ANY slot to return to the Lobby or switching games.
   * Immediately stops and destroys BGM AND halts any lingering long SFX.
   */
  public leaveSlotAudio(): void {
    this.desiredBgmTrack = null;
    this.destroyActiveBgmNode();
    for (const key of LONG_SFX_TO_STOP_ON_EXIT) {
      this.sfxMap.get(key)?.stop();
    }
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

  public playCascade(cascadeIndex: number): void {
    const idx = Math.max(0, Math.min(cascadeIndex, MAJOR_SCALE_RATIOS.length - 1));
    this.play('cascade', { rate: MAJOR_SCALE_RATIOS[idx] });
  }

  public playSpotCharge(multiplier: number): void {
    const tier = Math.max(0, Math.min(9, Math.round(Math.log2(Math.max(2, multiplier))) - 1));
    const rate = 0.94 + tier * 0.065;
    this.play('spot_charge', { rate, volumeScale: Math.min(1.15, 0.85 + tier * 0.04) });
  }

  public playDrop(columnIndex = 0): void {
    const pitchRate = 0.92 + columnIndex * 0.024;
    this.play('drop', { rate: pitchRate, volumeScale: 0.56 });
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
    if (this.settings.muted) {
      this.destroyActiveBgmNode();
    } else if (this.settings.musicEnabled && this.desiredBgmTrack) {
      this.startTrackInternal(this.desiredBgmTrack);
    }
    this.saveSettings();
    this.emit();
  }

  public toggleMusic(): void {
    this.settings.musicEnabled = !this.settings.musicEnabled;
    if (this.settings.musicEnabled && !this.settings.muted && this.desiredBgmTrack) {
      this.startTrackInternal(this.desiredBgmTrack);
    } else {
      this.destroyActiveBgmNode();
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
    if (this.activeBgmHowl && this.activeBgmTrack) {
      const { gainScale } = BGM_TRACK_SRCS[this.activeBgmTrack];
      this.activeBgmHowl.volume(Math.min(1, this.settings.musicVolume * gainScale));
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
