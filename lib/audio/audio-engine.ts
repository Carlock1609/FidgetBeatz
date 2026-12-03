/**
 * AudioEngine — the only module that touches the Web Audio API.
 *
 * Design (ADR 0004): one shared AudioContext, a cache of decoded AudioBuffers, and a fresh
 * AudioBufferSourceNode per hit. `play()` is synchronous so the tap path never waits on a
 * promise. Framework-free so it can be unit-tested with a fake context and reused by Phase 2.
 *
 * Graph: source → voiceGain(sound.gain × opts.gain) → optional layer bus → masterGain → limiter → analyser → destination
 */
import type { Sound, SoundId } from "@/types";

/**
 * Readiness of one catalog sound in the shared decoding cache.
 */
export type SoundStatus = "idle" | "loading" | "ready" | "error";

/**
 * Notifications about sound readiness, context state or a requested trigger.
 *
 * @remarks
 * A scheduled trigger notification is emitted when its source is scheduled, not when
 * its future start becomes audible. Musical capture must use the audio clock directly.
 */
export type EngineEvent =
  | { type: "trigger"; soundId: SoundId; padIndex?: number; time: number }
  | { type: "status"; soundId: SoundId; status: SoundStatus }
  | { type: "context"; state: AudioContextState | "unsupported" };

/**
 * Per-trigger scheduling, gain and routing options; omitted time plays immediately.
 */
export interface PlayOptions {
  /** Absolute start time in AudioContext seconds; omitted means immediate playback. */
  when?: number;
  /** Studio layers mix independently, including identical catalog sounds. */
  polyphonic?: boolean;
  /** Optional Studio layer bus; gain/mute updates affect current and scheduled voices. */
  groupId?: string;
  /** Per-hit linear gain, normally zero through two, multiplied by the catalog sound trim. */
  gain?: number;
  /** Grid position, forwarded on the trigger event for the sound display. */
  padIndex?: number;
}

/**
 * Catalog and platform dependencies for the lazy shared audio engine.
 */
export interface AudioEngineOptions {
  /** Resolves catalog metadata (file, gain, playMode) for an id. */
  resolveSound: (id: SoundId) => Sound | undefined;
  /** Injected for tests; defaults to `new AudioContext()`. Returns null when unsupported. */
  createContext?: () => AudioContext | null;
  /**
   * Context used to decode before the real context exists. Defaults to a 1-frame
   * OfflineAudioContext, which needs no user gesture; decoded AudioBuffers can be played by
   * any context, so the first tap doesn't wait for decoding.
   */
  createDecoder?: () => BaseAudioContext | null;
  /** Injected for tests; defaults to global fetch. */
  fetchFn?: typeof fetch;
  /** Concurrent sample-voice cap; silent voices are evicted before the oldest audible voice. */
  maxVoices?: number;
}

interface Voice {
  soundId: SoundId;
  groupId?: string;
  level: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/**
 * A tap that arrives while its sound is still loading (e.g. a very fast first tap on a slow
 * connection) is honored if the buffer becomes ready within this window; otherwise it is
 * dropped rather than played noticeably late.
 */
const LATE_START_WINDOW_MS = 150;
/** Fade applied when stealing/choking a voice, to avoid clicks. */
const RELEASE_SECONDS = 0.008;

function defaultCreateDecoder(): BaseAudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  try {
    return Ctor ? new Ctor(1, 1, 44100) : null;
  } catch {
    return null;
  }
}

function defaultCreateContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? new Ctor({ latencyHint: "interactive" }) : null;
}

/**
 * Cache catalog audio and mix synchronous pad triggers with scheduled Studio voices.
 *
 * @remarks
 * The live context is lazy and unlock must run from a user gesture. Preload may use an
 * offline decoder before that gesture. Studio layer buses feed the same master, safety
 * limiter and output analyser as the soundboard; WAV rendering uses a separate graph.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private decoder: BaseAudioContext | null | undefined;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private meterSamples: Float32Array<ArrayBuffer> | null = null;
  private unsupported = false;
  private masterVolume = 0.9;
  private groupVolumes = new Map<string, number>();
  private groupNodes = new Map<string, GainNode>();

  /** Raw file bytes, fetched before the context exists so decoding can start immediately. */
  private bytes = new Map<SoundId, Promise<ArrayBuffer | null>>();
  private buffers = new Map<SoundId, AudioBuffer>();
  private decoding = new Map<SoundId, Promise<void>>();
  private statuses = new Map<SoundId, SoundStatus>();
  private voices: Voice[] = [];
  private clicks = new Set<OscillatorNode>();
  private listeners = new Set<(event: EngineEvent) => void>();
  private warned = new Set<SoundId>();

  private readonly resolveSound: AudioEngineOptions["resolveSound"];
  private readonly createContext: () => AudioContext | null;
  private readonly createDecoder: () => BaseAudioContext | null;
  private readonly fetchFn: typeof fetch;
  private readonly maxVoices: number;

  /**
   * Configure the engine without creating a live audio context.
   * @param options - Catalog resolver, optional platform adapters and simultaneous voice cap.
   */
  constructor(options: AudioEngineOptions) {
    this.resolveSound = options.resolveSound;
    this.createContext = options.createContext ?? defaultCreateContext;
    this.createDecoder = options.createDecoder ?? defaultCreateDecoder;
    this.fetchFn = options.fetchFn ?? ((...args) => fetch(...args));
    this.maxVoices = options.maxVoices ?? 32;
  }

  /** True once a context exists and is running. */
  get isRunning(): boolean {
    return this.ctx?.state === "running";
  }

  /** True when the browser has no Web Audio support. */
  get isUnsupported(): boolean {
    return this.unsupported;
  }

  /** Current context time in seconds (0 before unlock). */
  get currentTime(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /**
   * Create and resume the live context from a user gesture without rejecting.
   *
   * @remarks
   * Unsupported platforms and denied resumes are reported through context state. A later
   * gesture can retry a denied resume without replacing the decoded sound cache.
   */
  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== "running") {
      try {
        await ctx.resume();
      } catch {
        // Some browsers reject resume() outside a gesture; the next gesture retries.
      }
      this.emit({ type: "context", state: ctx.state });
    }
  }

  /**
   * Fetch and decode unique sounds while reporting failures per sound instead of rejecting.
   * @param ids - Catalog sound identities to prepare.
   * @param retryFailures - Clear failed cache entries so an explicit user retry can fetch them again.
   */
  async preload(ids: Iterable<SoundId>, retryFailures = false): Promise<void> {
    const unique = [...new Set(ids)];
    if (retryFailures)
      for (const id of unique) {
        if (this.status(id) !== "error") continue;
        this.bytes.delete(id);
        this.decoding.delete(id);
        this.statuses.delete(id);
      }
    await Promise.all(unique.map((id) => this.load(id)));
  }

  /**
   * Start or schedule one catalog sound without awaiting decoding in the tap path.
   *
   * @remarks
   * An undecoded immediate tap can be honored within the short late-start window; scheduled
   * triggers are never replayed late. Silent voices cannot evict audible voices at capacity.
   * @param id - Catalog sound identity.
   * @param opts - AudioContext start time, hit gain and optional independent layer routing.
   */
  play(id: SoundId, opts: PlayOptions = {}): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    // Calling resume() here keeps playback working after the tab was backgrounded on iOS,
    // where the context can be interrupted without a statechange we can rely on.
    if (ctx.state !== "running") void ctx.resume().catch(() => undefined);

    const buffer = this.buffers.get(id);
    if (!buffer) {
      this.handleNotReady(id, opts);
      return;
    }
    this.startVoice(ctx, this.master, id, buffer, opts);
  }

  /**
   * Release sounding and future-scheduled sources and cancel all queued metronome clicks.
   *
   * @remarks
   * Uses a short fade for sample voices; decoded buffers and reusable group buses remain cached.
   */
  stopAll(): void {
    if (this.ctx) for (const voice of [...this.voices]) this.release(voice, this.ctx);
    for (const click of this.clicks) {
      try {
        click.stop();
      } catch {
        /* already ended */
      }
    }
    this.clicks.clear();
  }

  /**
   * Schedule a short metronome click through the listening master and output meter.
   * @param when - Absolute AudioContext start time in seconds.
   * @param accent - Whether this click marks the stronger bar downbeat.
   * @param volume - Click gain from zero to one before the fixed click attenuation.
   */
  click(when: number, accent: boolean, volume: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.frequency.value = accent ? 1200 : 800;
    gain.gain.setValueAtTime(Math.max(0, volume) * 0.2, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.035);
    oscillator.connect(gain);
    gain.connect(this.master);
    this.clicks.add(oscillator);
    oscillator.onended = () => {
      this.clicks.delete(oscillator);
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(when);
    oscillator.stop(when + 0.04);
  }

  /**
   * Return one sound readiness state without starting audio or loading data.
   * @param id - Catalog sound identity.
   */
  status(id: SoundId): SoundStatus {
    return this.statuses.get(id) ?? "idle";
  }

  /**
   * Return decoded audio for local offline rendering when the sound is ready.
   * @param id - Catalog sound identity.
   * @returns The cached buffer, or undefined when unavailable.
   */
  getBuffer(id: SoundId): AudioBuffer | undefined {
    return this.buffers.get(id);
  }

  /**
   * Subscribe to trigger, load and context notifications.
   * @param listener - Callback invoked synchronously when an engine event is emitted.
   * @returns A function that removes the listener.
   */
  subscribe(listener: (event: EngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Read the actual post-master, post-limiter waveform peak, clamped to zero through one.
   *
   * @remarks
   * Returns zero before initialization, while suspended or when listening master is muted.
   * This measures the output waveform rather than predicting level from trigger counts.
   */
  getOutputLevel(): number {
    if (!this.isRunning || this.masterVolume === 0 || !this.analyser || !this.meterSamples)
      return 0;
    this.analyser.getFloatTimeDomainData(this.meterSamples);
    let peak = 0;
    for (const sample of this.meterSamples) peak = Math.max(peak, Math.abs(sample));
    return Math.min(1, peak);
  }

  /**
   * Smoothly set listening master gain without changing any event or layer gain.
   * @param volume - Linear gain clamped to zero through one.
   */
  setMasterVolume(volume: number): void {
    this.masterVolume = Math.min(1, Math.max(0, volume));
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * Smoothly adjust one layer bus for both sounding tails and already scheduled starts.
   *
   * @remarks
   * Does not cancel sources, reset transport phase or touch other layer buses. A value
   * can be stored before the group node exists; the node is created lazily on its first hit.
   * @param groupId - Stable layer routing identity.
   * @param volume - Linear bus gain clamped to zero through one; zero mutes the layer.
   */
  setGroupVolume(groupId: string, volume: number): void {
    const bounded = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0;
    if (this.groupVolumes.get(groupId) === bounded) return;
    this.groupVolumes.set(groupId, bounded);
    const node = this.groupNodes.get(groupId);
    if (node && this.ctx) node.gain.setTargetAtTime(bounded, this.ctx.currentTime, RELEASE_SECONDS);
  }

  /**
   * Release one group voices and disconnect its bus after the release fade.
   *
   * @remarks
   * Deletes stored gain and routing references immediately. Reusing the identity later
   * creates a fresh bus; unrelated groups and their sound tails remain intact.
   * @param groupId - Layer routing identity no longer owned by the workspace.
   */
  removeGroup(groupId: string): void {
    if (this.ctx)
      for (const voice of [...this.voices]) {
        if (voice.groupId === groupId) this.release(voice, this.ctx);
      }
    const node = this.groupNodes.get(groupId);
    this.groupNodes.delete(groupId);
    this.groupVolumes.delete(groupId);
    if (node) setTimeout(() => node.disconnect(), 50);
  }

  private groupDestination(groupId: string, ctx: AudioContext, master: GainNode): GainNode {
    let node = this.groupNodes.get(groupId);
    if (!node) {
      node = ctx.createGain();
      node.gain.value = this.groupVolumes.get(groupId) ?? 1;
      node.connect(master);
      this.groupNodes.set(groupId, node);
    }
    return node;
  }

  /**
   * Suspend the existing context in the background and retry resume on return.
   *
   * @remarks
   * Does not initialize audio before a gesture. Rejected transitions are contained; the
   * next playback gesture can retry. Studio separately cancels its unfinished take.
   * @param hidden - Whether the page is currently hidden.
   */
  setPageHidden(hidden: boolean): void {
    if (!this.ctx) return;
    const op = hidden ? this.ctx.suspend() : this.ctx.resume();
    void op.catch(() => undefined);
  }

  /**
   * Count tracked sounding and future-scheduled sample voices, excluding metronome oscillators.
   */
  get activeVoices(): number {
    return this.voices.length;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx || this.unsupported) return this.ctx;
    let ctx: AudioContext | null = null;
    try {
      ctx = this.createContext();
    } catch {
      ctx = null;
    }
    if (!ctx) {
      this.unsupported = true;
      this.emit({ type: "context", state: "unsupported" });
      return null;
    }
    this.ctx = ctx;

    // A brick-wall-ish limiter keeps many stacked hits from clipping harshly.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.meterSamples = new Float32Array(this.analyser.fftSize);
    limiter.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.masterVolume;
    this.master.connect(limiter);

    ctx.onstatechange = () => this.emit({ type: "context", state: ctx.state });

    // Decode anything that was fetched but couldn't be decoded yet (no offline decoder).
    for (const id of this.bytes.keys()) void this.decode(id);
    return ctx;
  }

  private load(id: SoundId): Promise<void> {
    const status = this.status(id);
    if (status === "ready" || status === "error") return Promise.resolve();
    const sound = this.resolveSound(id);
    if (!sound) {
      this.setStatus(id, "error");
      return Promise.resolve();
    }
    if (!this.bytes.has(id)) {
      this.setStatus(id, "loading");
      this.bytes.set(
        id,
        this.fetchFn(sound.file)
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .catch(() => null),
      );
    }
    return this.decode(id);
  }

  /** The live context if it exists, else the offline decoder (created once). */
  private decodingContext(): BaseAudioContext | null {
    if (this.ctx) return this.ctx;
    if (this.decoder === undefined) this.decoder = this.createDecoder();
    return this.decoder;
  }

  private decode(id: SoundId): Promise<void> {
    const existing = this.decoding.get(id);
    if (existing) return existing;
    const ctx = this.decodingContext();
    const bytes = this.bytes.get(id);
    if (!ctx || !bytes) return Promise.resolve();

    const task = bytes
      .then(async (data) => {
        if (!data) throw new Error("fetch failed");
        // decodeAudioData detaches its input; copy so a retry could reuse the bytes.
        return ctx.decodeAudioData(data.slice(0));
      })
      .then((buffer) => {
        this.buffers.set(id, buffer);
        this.setStatus(id, "ready");
      })
      .catch(() => {
        this.setStatus(id, "error");
        this.warnOnce(id, "could not be loaded or decoded");
      });
    this.decoding.set(id, task);
    return task;
  }

  private handleNotReady(id: SoundId, opts: PlayOptions): void {
    const status = this.status(id);
    if (status === "error") return;
    if (status === "idle") void this.load(id);
    const pending = this.decoding.get(id) ?? (this.bytes.has(id) ? this.decode(id) : undefined);
    if (!pending || opts.when !== undefined) return;
    const requestedAt = Date.now();
    void pending.then(() => {
      const buffer = this.buffers.get(id);
      if (buffer && this.ctx && this.master && Date.now() - requestedAt <= LATE_START_WINDOW_MS) {
        this.startVoice(this.ctx, this.master, id, buffer, opts);
      }
    });
  }

  private startVoice(
    ctx: AudioContext,
    master: GainNode,
    id: SoundId,
    buffer: AudioBuffer,
    opts: PlayOptions,
  ): void {
    const sound = this.resolveSound(id);
    const when = opts.when ?? 0;

    if (!opts.polyphonic && sound?.playMode === "choke") {
      for (const voice of this.voices.filter((v) => v.soundId === id)) this.release(voice, ctx);
    }
    const level = (sound?.gain ?? 1) * (opts.gain ?? 1);
    const isSilent = (voiceLevel: number, groupId?: string) =>
      voiceLevel <= 0 || (groupId !== undefined && this.groupVolumes.get(groupId) === 0);
    while (this.voices.length >= this.maxVoices) {
      const silent = this.voices.find((voice) => isSilent(voice.level, voice.groupId));
      // An inaudible queued source must never steal a useful sounding/scheduled voice.
      if (!silent && isSilent(level, opts.groupId)) return;
      const victim = silent ?? this.voices[0];
      if (!victim) break;
      this.release(victim, ctx);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(opts.groupId ? this.groupDestination(opts.groupId, ctx, master) : master);
    source.start(when);

    const voice: Voice = { soundId: id, groupId: opts.groupId, level, source, gain };
    this.voices.push(voice);
    source.onended = () => this.cleanup(voice);

    // The display subscribes to this; emitting after start() keeps it off the audio path.
    this.emit({ type: "trigger", soundId: id, padIndex: opts.padIndex, time: ctx.currentTime });
  }

  private release(voice: Voice, ctx: AudioContext): void {
    const now = ctx.currentTime;
    try {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + RELEASE_SECONDS);
      voice.source.stop(now + RELEASE_SECONDS);
    } catch {
      // stop() throws if the source already ended; nothing to release then.
    }
    this.cleanup(voice);
  }

  private cleanup(voice: Voice): void {
    const index = this.voices.indexOf(voice);
    if (index === -1) return;
    this.voices.splice(index, 1);
    voice.source.onended = null;
    // Disconnect after the release fade so the tail isn't cut abruptly.
    setTimeout(() => {
      voice.source.disconnect();
      voice.gain.disconnect();
    }, 50);
  }

  private setStatus(id: SoundId, status: SoundStatus): void {
    if (this.statuses.get(id) === status) return;
    this.statuses.set(id, status);
    this.emit({ type: "status", soundId: id, status });
  }

  private warnOnce(id: SoundId, message: string): void {
    if (this.warned.has(id)) return;
    this.warned.add(id);
    console.warn(`[FidgetBeatz] Sound "${id}" ${message}.`);
  }

  private emit(event: EngineEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
