import { AuraPresetId, SoundPackId, ThemeId } from '../types/study';

export type SoundKind =
  | 'tap'
  | 'key'
  | 'progress'
  | 'timerAlert'
  | 'error'
  | 'chime'
  | 'success'
  | 'whoosh'
  | 'flip'
  | 'cardDeal'
  | 'themeSwitch'
  | 'milestone';

const MUTE_STORAGE_KEY = 'cbse10_sound_muted_v1';
const SOUND_PACK_STORAGE_KEY = 'cbse10_sound_pack_v1';

interface ActiveVoice {
  osc: OscillatorNode;
  gain: GainNode;
}

interface AcousticProfile {
  rootFactor: number;
  wavePrimary: OscillatorType;
  waveHarmonic: OscillatorType;
  harmonicRatio: number;
  harmonicMix: number;
  decayScale: number;
  filterHz: number;
}

const VALID_SOUND_PACKS: SoundPackId[] = ['auto', 'crystal', 'warm', 'organic', 'crisp'];

function loadSavedSoundPack(): SoundPackId {
  try {
    const raw = localStorage.getItem(SOUND_PACK_STORAGE_KEY);
    if (raw && VALID_SOUND_PACKS.includes(raw as SoundPackId)) {
      return raw as SoundPackId;
    }
  } catch {
    // Ignore storage read error
  }
  return 'auto';
}

class TactileSoundEngine {
  private ctx: AudioContext | null = null;
  private activeVoices: ActiveVoice[] = [];
  private activeUntilPerfMs = 0;
  private lastTriggeredByKind: Record<SoundKind, number> = {
    tap: 0,
    key: 0,
    progress: 0,
    timerAlert: 0,
    error: 0,
    chime: 0,
    success: 0,
    whoosh: 0,
    flip: 0,
    cardDeal: 0,
    themeSwitch: 0,
    milestone: 0,
  };
  private keyBurstTimestamps: number[] = [];
  private muted: boolean;
  private soundPack: SoundPackId;
  private activeTheme: ThemeId = 'dark';
  private activeAura: AuraPresetId = 'none';

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    this.soundPack = loadSavedSoundPack();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage error
    }
    if (next) {
      this.resetActiveAudio();
    }
  }

  public toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    if (!next) {
      this.play('tap');
    }
    return next;
  }

  public getSoundPack(): SoundPackId {
    return this.soundPack;
  }

  public setSoundPack(pack: SoundPackId): void {
    this.soundPack = pack;
    try {
      localStorage.setItem(SOUND_PACK_STORAGE_KEY, pack);
    } catch {
      // Ignore storage error
    }
  }

  public setThemeContext(theme: ThemeId, aura: AuraPresetId): void {
    this.activeTheme = theme;
    this.activeAura = aura;
  }

  private resolveAcousticProfile(): AcousticProfile {
    const pack = this.soundPack;

    if (pack === 'crystal') {
      return {
        rootFactor: 1.12,
        wavePrimary: 'sine',
        waveHarmonic: 'sine',
        harmonicRatio: 2.0,
        harmonicMix: 0.34,
        decayScale: 1.18,
        filterHz: 3800,
      };
    }
    if (pack === 'warm') {
      return {
        rootFactor: 0.88,
        wavePrimary: 'triangle',
        waveHarmonic: 'sine',
        harmonicRatio: 1.5,
        harmonicMix: 0.32,
        decayScale: 1.24,
        filterHz: 1850,
      };
    }
    if (pack === 'organic') {
      return {
        rootFactor: 1.05,
        wavePrimary: 'sine',
        waveHarmonic: 'triangle',
        harmonicRatio: 1.5,
        harmonicMix: 0.24,
        decayScale: 0.92,
        filterHz: 2300,
      };
    }
    if (pack === 'crisp') {
      return {
        rootFactor: 1.15,
        wavePrimary: 'triangle',
        waveHarmonic: 'sine',
        harmonicRatio: 2.0,
        harmonicMix: 0.16,
        decayScale: 0.72,
        filterHz: 3400,
      };
    }

    // Auto profile tuned smoothly to active Flashcard Aura or Core Theme
    if (this.activeAura === 'sapphire') {
      return {
        rootFactor: 1.09,
        wavePrimary: 'sine',
        waveHarmonic: 'sine',
        harmonicRatio: 2.0,
        harmonicMix: 0.32,
        decayScale: 1.12,
        filterHz: 3600,
      };
    }
    if (this.activeAura === 'teal') {
      return {
        rootFactor: 1.03,
        wavePrimary: 'sine',
        waveHarmonic: 'triangle',
        harmonicRatio: 1.5,
        harmonicMix: 0.28,
        decayScale: 1.16,
        filterHz: 2700,
      };
    }
    if (this.activeAura === 'amber') {
      return {
        rootFactor: 0.9,
        wavePrimary: 'triangle',
        waveHarmonic: 'sine',
        harmonicRatio: 1.5,
        harmonicMix: 0.3,
        decayScale: 1.2,
        filterHz: 1950,
      };
    }
    if (this.activeAura === 'violet') {
      return {
        rootFactor: 1.18,
        wavePrimary: 'sine',
        waveHarmonic: 'sine',
        harmonicRatio: 2.0,
        harmonicMix: 0.35,
        decayScale: 1.22,
        filterHz: 3500,
      };
    }

    switch (this.activeTheme) {
      case 'light':
        return {
          rootFactor: 1.14,
          wavePrimary: 'sine',
          waveHarmonic: 'triangle',
          harmonicRatio: 2.0,
          harmonicMix: 0.2,
          decayScale: 0.8,
          filterHz: 3200,
        };
      case 'obsidian':
        return {
          rootFactor: 0.94,
          wavePrimary: 'sine',
          waveHarmonic: 'sine',
          harmonicRatio: 2.5,
          harmonicMix: 0.28,
          decayScale: 1.18,
          filterHz: 3300,
        };
      case 'emerald':
        return {
          rootFactor: 1.06,
          wavePrimary: 'sine',
          waveHarmonic: 'triangle',
          harmonicRatio: 1.5,
          harmonicMix: 0.26,
          decayScale: 1.14,
          filterHz: 2250,
        };
      case 'amber':
        return {
          rootFactor: 0.89,
          wavePrimary: 'triangle',
          waveHarmonic: 'sine',
          harmonicRatio: 1.5,
          harmonicMix: 0.3,
          decayScale: 1.2,
          filterHz: 1850,
        };
      case 'dark':
      default:
        return {
          rootFactor: 1.0,
          wavePrimary: 'sine',
          waveHarmonic: 'sine',
          harmonicRatio: 2.0,
          harmonicMix: 0.26,
          decayScale: 1.05,
          filterHz: 2900,
        };
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public resetActiveAudio(): void {
    if (this.activeVoices.length === 0) {
      this.activeUntilPerfMs = 0;
      return;
    }
    const ctx = this.ctx;
    const nowCtx = ctx ? ctx.currentTime : 0;

    for (const voice of this.activeVoices) {
      try {
        voice.gain.gain.cancelScheduledValues(nowCtx);
        voice.gain.gain.setValueAtTime(
          Math.max(0.0001, voice.gain.gain.value),
          nowCtx
        );
        voice.gain.gain.exponentialRampToValueAtTime(0.0001, nowCtx + 0.008);
        voice.osc.stop(nowCtx + 0.01);
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeVoices = [];
    this.activeUntilPerfMs = 0;
  }

  private canAcceptInput(kind: SoundKind, nowPerf: number): boolean {
    const cooldownMs: Record<SoundKind, number> = {
      tap: 45,
      key: 60,
      progress: 85,
      timerAlert: 120,
      error: 90,
      chime: 100,
      success: 120,
      whoosh: 95,
      flip: 90,
      cardDeal: 80,
      themeSwitch: 90,
      milestone: 120,
    };

    if (nowPerf - this.lastTriggeredByKind[kind] < cooldownMs[kind]) {
      return false;
    }

    if (kind === 'key') {
      this.keyBurstTimestamps = this.keyBurstTimestamps.filter(
        (ts) => nowPerf - ts < 1000
      );
      if (this.keyBurstTimestamps.length >= 8) {
        return false;
      }
      this.keyBurstTimestamps.push(nowPerf);
    }

    this.lastTriggeredByKind[kind] = nowPerf;
    return true;
  }

  public play(kind: SoundKind): void {
    if (this.muted) return;

    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.canAcceptInput(kind, nowPerf)) {
      return;
    }

    const ctx = this.getContext();
    if (!ctx) return;

    if (nowPerf < this.activeUntilPerfMs || this.activeVoices.length > 0) {
      this.resetActiveAudio();
    }

    const profile = this.resolveAcousticProfile();
    const t0 = ctx.currentTime + 0.004;
    const f = (hz: number) => Math.max(60, hz * profile.rootFactor);
    const d = (sec: number) => Math.max(0.025, sec * profile.decayScale);

    if (kind === 'tap') {
      this.scheduleTone(
        ctx,
        {
          type: profile.wavePrimary,
          freqStart: f(440),
          freqEnd: f(250),
          gainPeak: 0.068,
          startOffset: 0,
          durationSec: Math.min(0.065, d(0.048)),
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.activeUntilPerfMs = nowPerf + 55;
      return;
    }

    if (kind === 'key') {
      this.scheduleTone(
        ctx,
        {
          type: 'sine',
          freqStart: f(560),
          freqEnd: f(340),
          gainPeak: 0.03,
          startOffset: 0,
          durationSec: 0.028,
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.activeUntilPerfMs = nowPerf + 35;
      return;
    }

    if (kind === 'flip') {
      // Soft two-stage 3D card turn air sweep + harmonic settle
      this.scheduleTone(
        ctx,
        {
          type: 'triangle',
          freqStart: f(230),
          freqEnd: f(540),
          gainPeak: 0.055,
          startOffset: 0,
          durationSec: 0.14,
          t0,
          filterHz: profile.filterHz,
        },
        profile,
        false
      );
      this.scheduleTone(
        ctx,
        {
          type: profile.wavePrimary,
          freqStart: f(587.33),
          freqEnd: f(659.25),
          gainPeak: 0.05,
          startOffset: 0.09,
          durationSec: d(0.16),
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.activeUntilPerfMs = nowPerf + 260;
      return;
    }

    if (kind === 'cardDeal') {
      this.scheduleTone(
        ctx,
        {
          type: 'triangle',
          freqStart: f(320),
          freqEnd: f(620),
          gainPeak: 0.048,
          startOffset: 0,
          durationSec: 0.09,
          t0,
          filterHz: profile.filterHz,
        },
        profile,
        false
      );
      this.scheduleTone(
        ctx,
        {
          type: profile.wavePrimary,
          freqStart: f(523.25),
          freqEnd: f(523.25),
          gainPeak: 0.052,
          startOffset: 0.05,
          durationSec: d(0.12),
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.activeUntilPerfMs = nowPerf + 190;
      return;
    }

    if (kind === 'themeSwitch') {
      // Theme signature 3-note luminous arpeggio
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((hz, idx) => {
        this.scheduleTone(
          ctx,
          {
            type: profile.wavePrimary,
            freqStart: f(hz),
            freqEnd: f(hz),
            gainPeak: 0.062,
            startOffset: idx * 0.06,
            durationSec: d(idx === notes.length - 1 ? 0.34 : 0.16),
            t0,
            filterHz: profile.filterHz,
          },
          profile
        );
      });
      this.activeUntilPerfMs = nowPerf + 540;
      return;
    }

    if (kind === 'progress') {
      this.scheduleTone(
        ctx,
        {
          type: profile.wavePrimary,
          freqStart: f(523.25),
          freqEnd: f(523.25),
          gainPeak: 0.068,
          startOffset: 0,
          durationSec: d(0.14),
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.scheduleTone(
        ctx,
        {
          type: profile.wavePrimary,
          freqStart: f(659.25),
          freqEnd: f(659.25),
          gainPeak: 0.075,
          startOffset: 0.075,
          durationSec: d(0.24),
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.activeUntilPerfMs = nowPerf + 340;
      return;
    }

    if (kind === 'timerAlert') {
      [523.25, 659.25, 783.99].forEach((hz, idx) => {
        this.scheduleTone(
          ctx,
          {
            type: profile.wavePrimary,
            freqStart: f(hz),
            freqEnd: f(hz),
            gainPeak: 0.082,
            startOffset: idx * 0.14,
            durationSec: d(idx === 2 ? 0.36 : 0.19),
            t0,
            filterHz: profile.filterHz,
          },
          profile
        );
      });
      this.activeUntilPerfMs = nowPerf + 660;
      return;
    }

    if (kind === 'chime') {
      this.scheduleTone(
        ctx,
        {
          type: profile.wavePrimary,
          freqStart: f(659.25),
          freqEnd: f(659.25),
          gainPeak: 0.068,
          startOffset: 0,
          durationSec: d(0.22),
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.scheduleTone(
        ctx,
        {
          type: profile.wavePrimary,
          freqStart: f(880),
          freqEnd: f(880),
          gainPeak: 0.082,
          startOffset: 0.08,
          durationSec: d(0.36),
          t0,
          filterHz: profile.filterHz,
        },
        profile
      );
      this.activeUntilPerfMs = nowPerf + 450;
      return;
    }

    if (kind === 'success' || kind === 'milestone') {
      const freqs = kind === 'milestone' ? [523.25, 659.25, 783.99, 987.77, 1046.5] : [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((hz, idx) => {
        this.scheduleTone(
          ctx,
          {
            type: profile.wavePrimary,
            freqStart: f(hz),
            freqEnd: f(hz),
            gainPeak: idx === freqs.length - 1 ? 0.085 : 0.072,
            startOffset: idx * 0.1,
            durationSec: d(idx === freqs.length - 1 ? 0.42 : 0.16),
            t0,
            filterHz: profile.filterHz,
          },
          profile
        );
      });
      this.activeUntilPerfMs = nowPerf + 820;
      return;
    }

    if (kind === 'whoosh') {
      this.scheduleTone(
        ctx,
        {
          type: 'triangle',
          freqStart: f(180),
          freqEnd: f(520),
          gainPeak: 0.058,
          startOffset: 0,
          durationSec: 0.24,
          t0,
          filterHz: profile.filterHz,
        },
        profile,
        false
      );
      this.activeUntilPerfMs = nowPerf + 260;
      return;
    }

    if (kind === 'error') {
      this.scheduleTone(
        ctx,
        {
          type: 'triangle',
          freqStart: f(210),
          freqEnd: f(138),
          gainPeak: 0.068,
          startOffset: 0,
          durationSec: 0.13,
          t0,
          filterHz: Math.min(1800, profile.filterHz),
        },
        profile,
        false
      );
      this.activeUntilPerfMs = nowPerf + 140;
    }
  }

  private scheduleTone(
    ctx: AudioContext,
    opts: {
      type: OscillatorType;
      freqStart: number;
      freqEnd: number;
      gainPeak: number;
      startOffset: number;
      durationSec: number;
      t0: number;
      filterHz: number;
    },
    profile: AcousticProfile,
    addHarmonic = true
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterHz, opts.t0 + opts.startOffset);
    filter.connect(ctx.destination);

    const spawnVoice = (
      wave: OscillatorType,
      freqA: number,
      freqB: number,
      peak: number,
      dur: number
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = opts.t0 + opts.startOffset;
      const end = start + dur;

      osc.type = wave;
      osc.frequency.setValueAtTime(freqA, start);
      if (freqB !== freqA) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqB), end);
      }

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(filter);

      const voice: ActiveVoice = { osc, gain };
      this.activeVoices.push(voice);

      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
        this.activeVoices = this.activeVoices.filter((v) => v !== voice);
      };

      osc.start(start);
      osc.stop(end + 0.015);
    };

    spawnVoice(
      opts.type,
      opts.freqStart,
      opts.freqEnd,
      opts.gainPeak,
      opts.durationSec
    );

    if (addHarmonic && profile.harmonicMix > 0.05) {
      spawnVoice(
        profile.waveHarmonic,
        opts.freqStart * profile.harmonicRatio,
        opts.freqEnd * profile.harmonicRatio,
        opts.gainPeak * profile.harmonicMix,
        opts.durationSec * 0.85
      );
    }
  }
}

export const soundEngine = new TactileSoundEngine();
