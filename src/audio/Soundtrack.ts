const VOLUME_KEY = 'ztcc_music_volume_v1';

/** What the visitor is looking at, as far as the music cares. */
export type Scene = 'menu' | 'savanna' | 'jungle' | 'snow' | 'sea' | 'dino' | 'woods' | 'park';

export interface Piece {
  id: string;
  title: string;
  /** The scene this piece was written for, and its one-line description */
  scene: Scene;
  about: string;
}

/** Written and played by music/compose.py */
export const PIECES: readonly Piece[] = [
  { id: 'front-gates', title: 'Front Gates', scene: 'menu', about: 'Main theme' },
  { id: 'morning-rounds', title: 'Morning Rounds', scene: 'woods', about: 'Everyday zoo' },
  { id: 'savanna-sun', title: 'Savanna Sun', scene: 'savanna', about: 'Savanna and desert' },
  { id: 'canopy-walk', title: 'Canopy Walk', scene: 'jungle', about: 'Rainforest' },
  { id: 'glass-and-tide', title: 'Glass and Tide', scene: 'sea', about: 'Marine tanks' },
  { id: 'snow-paws', title: 'Snow Paws', scene: 'snow', about: 'Snow and ice' },
  { id: 'old-bones', title: 'Old Bones', scene: 'dino', about: 'Dinosaurs' },
  { id: 'closing-time', title: 'Closing Time', scene: 'park', about: 'Quiet evening' },
];

/** These only come round in a zoo that has such animals. */
const ONLY_WITH: readonly Scene[] = ['sea', 'snow', 'dino'];

/** Scene for an animal's habitat, such as 'Tundra / Snow'. */
export function sceneFor(biome: string, pack: string): Scene {
  if (pack.startsWith('dino') || biome.includes('Prehistoric')) return 'dino';
  if (/Aquatic|Marine|Tank/.test(biome)) return 'sea';
  if (/Tundra|Snow/.test(biome)) return 'snow';
  if (biome.includes('Rainforest')) return 'jungle';
  if (/Savanna|Desert|Grassland/.test(biome)) return 'savanna';
  return 'woods';
}

/** What to play next: the piece for what's on screen, unless it was on just now, else one not heard lately. */
export function choosePiece(scene: Scene, here: ReadonlySet<Scene>, played: readonly string[], random = Math.random): Piece {
  // Every visit opens with the main theme
  if (scene === 'menu' || played.length === 0) return PIECES[0];
  const fitting = scene === 'park' ? undefined : PIECES.find((p) => p.scene === scene);
  if (fitting && !played.slice(-2).includes(fitting.id)) return fitting;
  const open = PIECES.filter((p) => !ONLY_WITH.includes(p.scene) || here.has(p.scene));
  const fresh = open.filter((p) => !played.slice(-3).includes(p.id));
  return fresh[Math.floor(random() * fresh.length)];
}

/** Plays one piece at a time, with a little quiet between them so the park can be heard. */
export class Soundtrack {
  /** Called when another piece starts or the music stops */
  onChange: () => void = () => {};
  private volume = 0.65;
  /** The last piece could not be fetched: no connection */
  failed = false;
  private playing: { piece: Piece; source: AudioBufferSourceNode; gain: GainNode; buffer: AudioBuffer; startedAt: number } | null = null;
  private request = 0;
  private loading: string | null = null;
  /** In seconds of real time */
  private nextAt = 0;
  private played: string[] = [];
  private bus: GainNode | null = null;

  constructor() {
    try {
      const saved = Number(localStorage.getItem(VOLUME_KEY) ?? NaN);
      if (saved >= 0 && saved <= 1) this.volume = saved;
    } catch {
      // Private browsing: start at the usual volume
    }
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.bus) this.bus.gain.setTargetAtTime(this.level(), this.bus.context.currentTime, 0.05);
    try {
      localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {
      // Private browsing: the choice lasts for this visit only
    }
  }

  /** The slider feels even when the loudness behind it is curved. */
  private level(): number {
    return 1.25 * this.volume ** 1.7;
  }

  /** The piece that is on, or about to be. */
  current(): string | null {
    return this.loading ?? this.playing?.piece.id ?? null;
  }

  /** Call a few times a second while music is wanted. */
  tick(ctx: AudioContext, scene: Scene, here: ReadonlySet<Scene>): void {
    if (this.playing || this.loading || performance.now() / 1000 < this.nextAt) return;
    void this.play(ctx, choosePiece(scene, here, this.played).id);
  }

  /** Another piece right away. */
  skip(ctx: AudioContext, scene: Scene, here: ReadonlySet<Scene>): void {
    const now = this.current();
    void this.play(ctx, choosePiece(scene, here, now ? [...this.played, now] : this.played).id);
  }

  async play(ctx: AudioContext, id: string): Promise<void> {
    const piece = PIECES.find((p) => p.id === id);
    if (!piece || this.loading === id) return;
    this.fadeOut(0.7);
    this.loading = id;
    this.failed = false;
    const request = ++this.request;
    this.onChange();
    try {
      const response = await fetch(`./music/${id}.mp3`);
      if (!response.ok) throw new Error(String(response.status));
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      // Something else was picked, or the music was turned off, in the meantime
      if (this.loading !== id || request !== this.request) return;
      this.loading = null;
      this.played = [...this.played, id].slice(-4);
      this.start(ctx, piece, buffer, 0);
      this.onChange();
    } catch {
      // Offline, and this piece isn't saved yet: stay quiet and try another later
      if (this.loading !== id || request !== this.request) return;
      this.loading = null;
      this.played = [...this.played, id].slice(-4);
      this.nextAt = performance.now() / 1000 + 20;
      this.failed = true;
      this.onChange();
    }
  }

  private start(ctx: AudioContext, piece: Piece, buffer: AudioBuffer, offset: number): void {
    if (!this.bus) {
      this.bus = ctx.createGain();
      this.bus.connect(ctx.destination);
      this.bus.gain.value = this.level();
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(this.bus);
    this.playing = { piece, source, gain, buffer, startedAt: ctx.currentTime - offset };
    source.onended = () => {
      if (this.playing?.source !== source) return;
      this.playing = null;
      this.nextAt = performance.now() / 1000 + 5 + Math.random() * 9;
      this.onChange();
    };
    source.start(0, offset);
  }

  /** The sound was started afresh: pick the piece up where it was. Call before the old one is closed. */
  moveTo(ctx: AudioContext): void {
    const old = this.playing;
    const wanted = this.loading;
    this.playing = null;
    this.loading = null;
    this.bus = null;
    if (old) this.start(ctx, old.piece, old.buffer, Math.min(old.buffer.duration, Math.max(0, old.source.context.currentTime - old.startedAt)));
    else if (wanted) void this.play(ctx, wanted);
  }

  stop(): void {
    this.failed = false;
    this.loading = null;
    this.nextAt = 0;
    this.fadeOut(0.5);
    this.onChange();
  }

  private fadeOut(seconds: number): void {
    const old = this.playing;
    if (!old) return;
    this.playing = null;
    const now = old.gain.context.currentTime;
    old.gain.gain.setTargetAtTime(0, now, seconds / 4);
    old.source.stop(now + seconds);
  }
}
