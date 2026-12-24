import { Howl, Howler } from 'howler';
import anticipationWav from './sfx/anticipation.wav';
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
  | 'five-lions-fs'
  | 'le-bandit'
  | 'le-bandit-fs'
  | 'zeus-olympus'
  | 'zeus-olympus-fs'
  | 'zeus-hades'
  | 'zeus-hades-fs'
  | 'merlin'
  | 'merlin-fs';
export { SLOT_BGM, bgmTrackForGame } from './slotBgm';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  musicEnabled: boolean;
}

const STORAGE_KEY = 'royal-sweets-audio-settings-v2';
const BGM_CROSSFADE_MS = 400;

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

/**
 * All slot BGM tracks are loaded from `public/audio/<baseName>.mp3` with automatic fallback to `.wav`.
 * To use custom real music tracks, simply place `<baseName>.mp3` inside `public/audio/`.
 */
const BGM_TRACK_CONFIG: Record<BgmTrackId, { baseName: string; gainScale: number }> = {
  'sweet-bonanza': { baseName: 'bgm_sweet_bonanza', gainScale: 1.0 },
  'sugar-rush': { baseName: 'bgm_sugar_rush', gainScale: 1.05 },
  'sugar-rush-fs': { baseName: 'bgm_sugar_rush_fs', gainScale: 1.15 },
  'five-lions': { baseName: 'bgm_five_lions', gainScale: 1.05 },
  'five-lions-fs': { baseName: 'bgm_five_lions_fs', gainScale: 1.15 },
  'le-bandit': { baseName: 'bgm_le_bandit', gainScale: 1.05 },
  'le-bandit-fs': { baseName: 'bgm_le_bandit_fs', gainScale: 1.15 },
  'zeus-olympus': { baseName: 'bgm_zeus_olympus', gainScale: 1.05 },
  'zeus-olympus-fs': { baseName: 'bgm_zeus_olympus_fs', gainScale: 1.15 },
  'zeus-hades': { baseName: 'bgm_zeus_hades', gainScale: 1.05 },
  'zeus-hades-fs': { baseName: 'bgm_zeus_hades_fs', gainScale: 1.15 },
  merlin: { baseName: 'bgm_merlin', gainScale: 1.05 },
  'merlin-fs': { baseName: 'bgm_merlin_fs', gainScale: 1.15 },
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

function resolvePublicAudioUrl(filename: string): string {
  const base = (import.meta.env.BASE_URL || './').replace(/\/+$/, '');
  return `${base}/audio/${filename}`;
}

/**
 * Centralized Casino Audio Manager with STRICT single-channel BGM lifecycle.
 * Guarantees:
 * - Loads slot BGM tracks from `public/audio/` preferring `.mp3` with automatic `.wav` fallback.
 * - Smooth 400ms crossfade when switching Base Game <-> Free Spins inside the same slot.
 * - Immediately stops & destroys outgoing/active BGM nodes on Lobby exit, slot change, or mute.
 * - Never overlaps two BGM tracks persistently or leaves audio playing in the Lobby.
 */
class AudioManager {
  private settings: AudioSettings;
  private sfxMap = new Map<SfxKey, Howl>();
  private activeBgmHowl: Howl | null = null;
  private activeBgmTrack: BgmTrackId | null = null;
  private fadingOutHowl: Howl | null = null;
  private fadingOutTimer: number | null = null;
  private desiredBgmTrack: BgmTrackId | null = null;
  private bgmPlaying = false;
  private sfxInitialized = false;
  private listeners = new Set<AudioListener>();
  /** Remembers tracks where `.mp3` failed to load so subsequent plays jump straight to `.wav`. */
  private mp3FallbackSet = new Set<BgmTrackId>();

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

  private getTargetBgmVolume(trackId: BgmTrackId): number {
    const { gainScale } = BGM_TRACK_CONFIG[trackId];
    return Math.min(1, Math.max(0, this.settings.musicVolume * gainScale));
  }

  private destroyFadingOutBgm(): void {
    if (this.fadingOutTimer !== null) {
      window.clearTimeout(this.fadingOutTimer);
      this.fadingOutTimer = null;
    }
    if (this.fadingOutHowl) {
      try {
        this.fadingOutHowl.stop();
        this.fadingOutHowl.unload();
      } catch {
        // Ignore teardown errors
      }
      this.fadingOutHowl = null;
    }
  }

  /**
   * Immediately stops and destroys both the active BGM and any fading-out track.
   * Ensures ZERO overlapping music channels or leaked audio nodes.
   */
  private destroyAllBgmNodes(): void {
    this.destroyFadingOutBgm();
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

  /**
   * Creates a looping BGM Howl from `public/audio/<baseName>.mp3`, automatically falling back
   * to `public/audio/<baseName>.wav` if the `.mp3` fails to load or decode.
   */
  private createBgmHowl(
    trackId: BgmTrackId,
    initialVolume: number,
    fadeToTargetMs: number,
    forceWav = false
  ): Howl {
    const { baseName } = BGM_TRACK_CONFIG[trackId];
    const useWav = forceWav || this.mp3FallbackSet.has(trackId);
    const ext = useWav ? 'wav' : 'mp3';
    const url = resolvePublicAudioUrl(`${baseName}.${ext}`);
    const targetVol = this.getTargetBgmVolume(trackId);

    const howl = new Howl({
      src: [url],
      format: [ext],
      loop: true,
      volume: initialVolume,
      preload: true,
      onload: () => {
        if (this.activeBgmHowl !== howl) return;
        if (fadeToTargetMs > 0) {
          howl.fade(initialVolume, this.getTargetBgmVolume(trackId), fadeToTargetMs);
        } else {
          howl.volume(this.getTargetBgmVolume(trackId));
        }
      },
      onloaderror: () => {
        // Automatic fallback from `.mp3` -> `.wav` if `.mp3` is absent/unplayable
        if (!useWav && this.activeBgmHowl === howl) {
          this.mp3FallbackSet.add(trackId);
          try {
            howl.stop();
            howl.unload();
          } catch {
            // Ignore cleanup errors
          }
          if (!this.settings.musicEnabled || this.settings.muted || this.desiredBgmTrack !== trackId) {
            this.activeBgmHowl = null;
            this.activeBgmTrack = null;
            this.bgmPlaying = false;
            return;
          }
          const fallbackHowl = this.createBgmHowl(trackId, initialVolume, fadeToTargetMs, true);
          this.activeBgmHowl = fallbackHowl;
          this.activeBgmTrack = trackId;
          this.bgmPlaying = true;
          fallbackHowl.play();
          if (fadeToTargetMs > 0 && fallbackHowl.state() === 'loaded') {
            fallbackHowl.fade(initialVolume, targetVol, fadeToTargetMs);
          }
        }
      },
    });

    return howl;
  }

  private startTrackInternal(trackId: BgmTrackId, crossfadeMs = 0): void {
    this.init();
    if (!this.settings.musicEnabled || this.settings.muted) {
      this.destroyAllBgmNodes();
      return;
    }

    const targetVol = this.getTargetBgmVolume(trackId);

    // Already playing this exact track on the single active channel
    if (this.activeBgmTrack === trackId && this.activeBgmHowl && this.bgmPlaying) {
      this.activeBgmHowl.volume(targetVol);
      return;
    }

    if (crossfadeMs > 0 && this.activeBgmHowl && this.bgmPlaying) {
      // Clear any previous fading-out node first so at most ONE transition happens
      this.destroyFadingOutBgm();
      const outgoing = this.activeBgmHowl;
      this.fadingOutHowl = outgoing;
      const fromVol = typeof outgoing.volume() === 'number' ? (outgoing.volume() as number) : targetVol;
      outgoing.fade(fromVol, 0, crossfadeMs);
      this.fadingOutTimer = window.setTimeout(() => {
        this.destroyFadingOutBgm();
      }, crossfadeMs + 30);

      const incoming = this.createBgmHowl(trackId, 0, crossfadeMs);
      this.activeBgmHowl = incoming;
      this.activeBgmTrack = trackId;
      this.bgmPlaying = true;
      incoming.play();
      if (incoming.state() === 'loaded') {
        incoming.fade(0, targetVol, crossfadeMs);
      }
      return;
    }

    // Hard switch: tear down all prior BGM tracks before instantiating the new one
    this.destroyAllBgmNodes();

    const howl = this.createBgmHowl(trackId, targetVol, 0);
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
      this.destroyAllBgmNodes();
    }
    if (this.settings.musicEnabled && !this.settings.muted) {
      this.startTrackInternal(trackId, 0);
    }
  }

  /**
   * Smoothly crossfades (400ms) the active BGM channel (e.g., Base Game <-> Free Spins)
   * while strictly destroying the outgoing track right after the crossfade completes.
   */
  public switchBgmTrack(trackId: BgmTrackId, crossfadeMs = BGM_CROSSFADE_MS): void {
    this.desiredBgmTrack = trackId;
    if (this.settings.musicEnabled && !this.settings.muted) {
      this.startTrackInternal(trackId, crossfadeMs);
    } else {
      this.destroyAllBgmNodes();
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
      this.startTrackInternal(this.desiredBgmTrack, 0);
    }
  }

  public startBgm(): void {
    if (!this.desiredBgmTrack) return;
    this.startTrackInternal(this.desiredBgmTrack, 0);
  }

  public stopBgm(): void {
    this.destroyAllBgmNodes();
  }

  /**
   * Called when leaving ANY slot to return to the Lobby or switching games.
   * Immediately stops and destroys BGM (including any mid-crossfade track) AND halts long SFX.
   */
  public leaveSlotAudio(): void {
    this.desiredBgmTrack = null;
    this.destroyAllBgmNodes();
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
      this.destroyAllBgmNodes();
    } else if (this.settings.musicEnabled && this.desiredBgmTrack) {
      this.startTrackInternal(this.desiredBgmTrack, 0);
    }
    this.saveSettings();
    this.emit();
  }

  public toggleMusic(): void {
    this.settings.musicEnabled = !this.settings.musicEnabled;
    if (this.settings.musicEnabled && !this.settings.muted && this.desiredBgmTrack) {
      this.startTrackInternal(this.desiredBgmTrack, 0);
    } else {
      this.destroyAllBgmNodes();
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
      this.activeBgmHowl.volume(this.getTargetBgmVolume(this.activeBgmTrack));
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
