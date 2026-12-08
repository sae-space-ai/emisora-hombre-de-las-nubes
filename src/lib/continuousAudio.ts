/** Two independent audio decks. Preload without consuming the queue; only the
 * elected deck can advance it. All failures converge on one generation guard. */
// Read only actual media time. Catalog metadata is fallback until the decoder knows duration.
export function readMusicClock(audio: Pick<HTMLAudioElement,'currentTime'|'duration'>, previousDuration:number){
  return {progress:Number.isFinite(audio.currentTime)&&audio.currentTime>=0?Math.floor(audio.currentTime):0,
    duration:Number.isFinite(audio.duration)&&audio.duration>0?Math.ceil(audio.duration):previousDuration};
}
export type AudioTrack = { id: string; url: string };
export type AudioHooks = {
  peek: () => AudioTrack | null;
  take: () => AudioTrack | null;
  onTrack: (track: AudioTrack) => void;
  onPlaying: (playing: boolean) => void;
  onError: (message: string) => void;
  onAutoplayBlocked?: () => void;
  onTime: (audio: HTMLAudioElement) => void;
  onSeek: (audio: HTMLAudioElement) => void;
};
export class ContinuousAudio {
  private decks: HTMLAudioElement[];
  private active = -1;
  private staged: AudioTrack | null = null;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private ramp: ReturnType<typeof setInterval> | null = null;
  private detach: (() => void) | null = null;
  private running = false;
  private failures = 0;
  private volume = .8;
  private gain = 1;
  private current: AudioTrack | null = null;
  private disposed = false;
  constructor(private hooks: AudioHooks, createAudio = () => new Audio()) {
    this.decks = [createAudio(), createAudio()];
    for (const deck of this.decks) { deck.preload = 'auto'; deck.volume = 0; }
  }
  get audio() { return this.active >= 0 ? this.decks[this.active] : null; }
  private clearTimer() { if (this.timer !== null) clearTimeout(this.timer); this.timer = null; }
  private clearRetry() { if (this.retry !== null) clearTimeout(this.retry); this.retry = null; }
  private clearRamp() { if (this.ramp !== null) clearInterval(this.ramp); this.ramp = null; }
  setVolume(volume: number, ducked: boolean) {
    this.volume = Math.max(0, Math.min(1, volume)); this.gain = ducked ? .18 : 1;
    this.clearRamp(); const audio = this.audio; if (!audio) return;
    const target = this.volume * this.gain;
    if (target === 0) { audio.volume = 0; return; }
    const initial = audio.volume; const begun = Date.now();
    this.ramp = setInterval(() => {
      if (this.audio !== audio) { this.clearRamp(); return; }
      const p = Math.min(1, (Date.now() - begun) / 220);
      audio.volume = initial + (target - initial) * p;
      if (p === 1) this.clearRamp();
    }, 22);
  }
  preload() {
    if (this.disposed || this.active < 0) return;
    const next = this.hooks.peek(); const standby = this.decks[1 - this.active];
    if (!next || next.id === this.current?.id) return;
    if (this.staged?.url === next.url && !standby.error) return;
    this.staged = next; standby.pause(); standby.volume = 0; standby.src = next.url; standby.load();
  }
  start() { if (!this.disposed && !this.running) { this.running = true; this.advance(); } }
  advance() {
    if (this.disposed) return;
    this.running = true; this.clearTimer(); this.clearRetry(); this.clearRamp();
    const token = ++this.generation;
    this.detach?.(); this.detach = null;
    const old = this.audio;
    const next = this.hooks.take();
    if (!next) {
      old?.pause(); this.hooks.onPlaying(false); this.hooks.onError('No hay pistas disponibles; reintentando.');
      this.retry = setTimeout(() => { if (this.running && token === this.generation) this.advance(); }, 5000); return;
    }
    const index = this.active < 0 ? 0 : 1 - this.active;
    const deck = this.decks[index];
    const alreadyLoaded = this.staged?.url === next.url && !deck.error;
    this.active = index; this.current = next; this.staged = null;
    if (old && old !== deck) { old.pause(); old.volume = 0; }
    if (!alreadyLoaded) { deck.src = next.url; deck.load(); }
    deck.volume = this.volume * this.gain;
    this.hooks.onTrack(next);
    const valid = () => !this.disposed && this.running && token === this.generation && this.audio === deck;
    const recover = (message: string) => {
      if (!valid()) return;
      ++this.generation; this.clearTimer(); this.detach?.(); this.detach = null;
      this.hooks.onError(message); this.hooks.onPlaying(false); deck.pause();
      const delay = ++this.failures >= 5 ? 5000 : 100;
      this.retry = setTimeout(() => { if (this.running && !this.disposed) this.advance(); }, delay);
    };
    const arm = (message: string, ms: number) => {
      this.clearTimer(); this.timer = setTimeout(() => { if (valid()) recover(message); }, ms);
    };
    let lastPosition = deck.currentTime;
    const events: Record<string, EventListener> = {
      playing: () => { if (valid()) { arm('La reproducción no avanzó durante ocho segundos.', 8000); this.failures = 0; this.hooks.onPlaying(true); this.preload(); } },
      timeupdate: () => { if (valid() && !deck.paused && deck.readyState >= 2 && !deck.seeking) { if (deck.currentTime > lastPosition + .01) { arm('La reproducción no avanzó durante ocho segundos.', 8000); lastPosition = deck.currentTime; } this.hooks.onTime(deck); } },
      seeked: () => { if (valid()) { lastPosition = deck.currentTime; arm('La reproducción no avanzó tras cambiar de posición.', 8000); this.hooks.onSeek(deck); } },
      waiting: () => { if (valid() && this.timer === null) arm('La conexión de audio dejó de entregar datos.', 6000); },
      stalled: () => { if (valid() && deck.readyState < 3 && this.timer === null) arm('La conexión de audio se interrumpió.', 6000); },
      ended: () => { if (valid()) this.advance(); },
      error: () => recover('No se pudo reproducir la pista de Audius.'),
    };
    for (const [name, listener] of Object.entries(events)) deck.addEventListener(name, listener);
    this.detach = () => { for (const [name, listener] of Object.entries(events)) deck.removeEventListener(name, listener); };
    const attempt = () => {
      arm('La pista no comenzó a reproducirse a tiempo.', 8000);
      try { void deck.play().catch(err => {
        if (!valid()) return;
        if (err?.name === 'NotAllowedError') { this.pause(); this.hooks.onAutoplayBlocked?.(); }
        else recover('Falló el inicio de la pista.');
      }); } catch { recover('Falló el inicio de la pista.'); }
    };
    // Bind resume to this same generation without changing the queue.
    this.resumeCurrent = attempt; attempt();
  }
  private resumeCurrent: (() => void) | null = null;
  pause() { this.running = false; this.clearTimer(); this.clearRetry(); this.audio?.pause(); this.hooks.onPlaying(false); }
  resume() { if (this.disposed || this.running) return; this.running = true; if (this.resumeCurrent && this.audio && !this.audio.error && !this.audio.ended && this.detach) this.resumeCurrent(); else this.advance(); }
  dispose() {
    this.disposed = true; this.running = false; ++this.generation; this.clearTimer(); this.clearRetry(); this.clearRamp(); this.detach?.();
    for (const deck of this.decks) { deck.pause(); deck.removeAttribute('src'); deck.load(); }
  }
}
