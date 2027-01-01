const MUTE_STORAGE_KEY = 'ztcc_audio_muted_v1';
const MUSIC_STORAGE_KEY = 'ztcc_music_on_v1';

export type AnimalCall = 'roar' | 'trumpet' | 'squeal' | 'chirp' | 'grunt' | 'whistle' | 'screech' | 'hoot' | 'howl' | 'hiss';

export interface AmbienceMood {
  playing: boolean;
  guests: number;
  cold: boolean;
}

/** Four-bar chord loop (MIDI roots); the melody is improvised over it, so it never repeats exactly. */
const TUNE_CHORDS = [
  [48, 55, 64],
  [45, 52, 60],
  [41, 53, 57],
  [43, 50, 59],
] as const;
const TUNE_SCALE = [72, 74, 76, 79, 81, 84] as const;
const midiHz = (n: number): number => 440 * 2 ** ((n - 69) / 12);

/**
 * iOS-Safari-safe Web Audio API retro sound effects manager.
 * Unlocks AudioContext on the first user gesture and synthesizes 100% procedural 2003-inspired SFX.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastPaintSoundMs = 0;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    try {
      this.musicOn = localStorage.getItem(MUSIC_STORAGE_KEY) !== '0';
    } catch {
      this.musicOn = true;
    }

    const unlock = () => {
      this.ensureUnlocked();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('touchstart', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  private ensureUnlocked(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  playClick(): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playPaint(kind: 'terrain' | 'path' | 'elevation' | 'bulldoze'): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPaintSoundMs < 65) return;
    this.lastPaintSoundMs = nowMs;

    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'terrain') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280 + Math.random() * 60, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.05);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    } else if (kind === 'path') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(410, now);
      osc.frequency.exponentialRampToValueAtTime(250, now + 0.055);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    } else if (kind === 'elevation') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(490, now + 0.07);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    }

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playPlace(): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 620];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  playCoin(): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  playHatch(): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 523, 659, 784].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  playSplash(): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.16);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playAlert(): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    [330, 262].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.11);
    });
  }

  playVictory(): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  // ---------- ambience, animal calls and music ----------

  private musicOn = true;
  private crowdGain: GainNode | null = null;
  private nextBirdAt = 0;
  private nextNoteAt = 0;
  private tuneStep = 0;
  private melodyIdx = 2;

  isMusicOn(): boolean {
    return this.musicOn;
  }

  setMusicOn(on: boolean): void {
    this.musicOn = on;
    this.nextNoteAt = 0;
    try {
      localStorage.setItem(MUSIC_STORAGE_KEY, on ? '1' : '0');
    } catch {
      // Private browsing: the choice lasts for this visit only
    }
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    at: number,
    length: number,
    volume: number,
    attack = 0.01,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  /** Looping filtered noise that reads as a distant crowd. */
  private ensureCrowd(ctx: AudioContext): GainNode {
    if (this.crowdGain) return this.crowdGain;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let swell = 0;
    for (let i = 0; i < data.length; i++) {
      if (i % 2400 === 0) swell = 0.4 + Math.random() * 0.6;
      data[i] = (Math.random() * 2 - 1) * swell;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 520;
    band.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(band).connect(gain).connect(ctx.destination);
    src.start();
    this.crowdGain = gain;
    return gain;
  }

  /** Call a few times a second. Only makes sound after the first tap has unlocked audio. */
  tickAmbience(mood: AmbienceMood): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const audible = mood.playing && !this.muted && !document.hidden;
    const now = ctx.currentTime;
    this.ensureCrowd(ctx).gain.setTargetAtTime(
      audible ? Math.min(0.03, mood.guests * 0.0006) : 0,
      now,
      0.8,
    );
    if (!audible) {
      this.nextNoteAt = 0;
      return;
    }

    if (now >= this.nextBirdAt) {
      if (this.nextBirdAt > 0) {
        const base = (mood.cold ? 1500 : 2300) + Math.random() * 1200;
        const chirps = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < chirps; i++) {
          this.tone('sine', base, base * (1.12 + Math.random() * 0.2), now + i * 0.13, 0.08, 0.014);
        }
      }
      this.nextBirdAt = now + 4 + Math.random() * 9;
    }

    if (this.musicOn) this.scheduleTune(now);
  }

  private scheduleTune(now: number): void {
    const eighth = 0.27;
    if (this.nextNoteAt < now) {
      this.nextNoteAt = now + 0.1;
      this.tuneStep = 0;
    }
    while (this.nextNoteAt < now + 0.9) {
      const at = this.nextNoteAt;
      const beat = this.tuneStep % 8;
      const bar = Math.floor(this.tuneStep / 8);
      const chord = TUNE_CHORDS[bar % TUNE_CHORDS.length];
      // Every third pass drops the melody, so the park can be heard
      const resting = Math.floor(bar / 8) % 3 === 2;
      if (beat === 0) this.tone('triangle', midiHz(chord[0]), midiHz(chord[0]), at, 0.5, 0.03);
      if (beat === 3 || beat === 6) {
        const n = midiHz(chord[beat === 3 ? 1 : 2]);
        this.tone('triangle', n, n, at, 0.24, 0.016);
      }
      if (!resting && (beat % 2 === 0 ? Math.random() < 0.62 : Math.random() < 0.24)) {
        const step = Math.floor(Math.random() * 3) - 1;
        this.melodyIdx = Math.max(0, Math.min(TUNE_SCALE.length - 1, this.melodyIdx + step));
        const n = midiHz(TUNE_SCALE[this.melodyIdx]);
        this.tone('sine', n, n, at, 0.32, 0.02, 0.004);
      }
      this.tuneStep++;
      this.nextNoteAt += eighth;
    }
  }

  playAnimalCall(kind: AnimalCall): void {
    const ctx = this.ensureUnlocked();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (kind === 'roar') {
      this.tone('sawtooth', 120, 62, t, 0.75, 0.07, 0.12);
      this.tone('square', 74, 48, t + 0.04, 0.7, 0.03, 0.14);
    } else if (kind === 'trumpet') {
      this.tone('sawtooth', 320, 620, t, 0.22, 0.04, 0.03);
      this.tone('sawtooth', 620, 480, t + 0.2, 0.45, 0.045, 0.02);
    } else if (kind === 'squeal') {
      [0, 0.16, 0.32].forEach((d, i) => this.tone('triangle', 520 + i * 60, 760 + i * 80, t + d, 0.13, 0.05));
    } else if (kind === 'chirp') {
      [0, 0.12, 0.24].forEach((d) => this.tone('sine', 1500, 2100, t + d, 0.09, 0.04));
    } else if (kind === 'screech') {
      this.tone('sawtooth', 1250, 2050, t, 0.1, 0.022);
      this.tone('sawtooth', 2100, 1150, t + 0.1, 0.3, 0.024);
      this.tone('square', 2300, 1400, t + 0.44, 0.2, 0.01);
    } else if (kind === 'hoot') {
      [0, 0.34, 0.52].forEach((d, i) => this.tone('sine', 330, i === 0 ? 290 : 310, t + d, i === 0 ? 0.26 : 0.15, 0.07));
    } else if (kind === 'howl') {
      this.tone('triangle', 300, 620, t, 0.35, 0.045);
      this.tone('triangle', 620, 420, t + 0.35, 0.75, 0.045);
    } else if (kind === 'hiss') {
      [0, 0.05, 0.1, 0.16, 0.23, 0.3].forEach((d, i) => this.tone('square', 5200 + i * 370, 6900 - i * 240, t + d, 0.09, 0.006));
    } else if (kind === 'whistle') {
      this.tone('sine', 1100, 2600, t, 0.28, 0.035);
      this.tone('sine', 2400, 1500, t + 0.32, 0.22, 0.03);
    } else {
      [0, 0.2].forEach((d) => this.tone('sawtooth', 150, 105, t + d, 0.15, 0.05));
    }
  }
}
