import { getSound } from "@/data/sounds/catalog";
import type { AudioEngine } from "./audio-engine";
import { occurrences, songLength, type StudioProject } from "@/features/studio/model";

/**
 * Render one displayed song window from phase zero, followed by natural sound tails.
 *
 * @remarks
 * Uses a separate stereo 44.1 kHz offline graph with catalog, hit and layer gain.
 * Listening master gain, metronome, count-in and live limiter state are excluded.
 * Non-dividing source lengths can make this finished excerpt unsuitable as a seamless loop.
 * Missing audio aborts the entire export instead of yielding a partial silent file.
 * @param project - The committed editable project to render.
 * @param engine - Decoded sound cache; failed loads are explicitly retried.
 * @param onProgress - Optional coarse completion callback receiving zero-to-one fractions.
 * @returns Finished PCM16 WAV audio, not an editable project.
 * @throws An error when there are no unmuted events, required audio is missing or offline rendering fails.
 */
export async function renderStudioWav(
  project: StudioProject,
  engine: AudioEngine,
  onProgress?: (progress: number) => void,
): Promise<Blob> {
  const events = occurrences(project, 0, songLength(project));
  if (!events.length) throw new Error("Record an audible layer before downloading a WAV.");
  onProgress?.(0.05);
  await engine.preload(
    events.map((e) => e.hit.soundId),
    true,
  );
  for (const event of events)
    if (!engine.getBuffer(event.hit.soundId))
      throw new Error(`Could not load ${event.hit.label}. Try again before exporting.`);
  const duration = Math.max(
    songLength(project),
    ...events.map((e) => e.time + engine.getBuffer(e.hit.soundId)!.duration),
  );
  const Ctor =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!Ctor) throw new Error("This browser does not support local WAV rendering.");
  const sampleRate = 44100;
  const context = new Ctor(2, Math.ceil(duration * sampleRate), sampleRate);
  for (const event of events) {
    const source = context.createBufferSource();
    source.buffer = engine.getBuffer(event.hit.soundId)!;
    const gain = context.createGain();
    gain.gain.value =
      event.layer.volume * event.hit.volume * (getSound(event.hit.soundId)?.gain ?? 1);
    source.connect(gain);
    gain.connect(context.destination);
    source.start(event.time);
  }
  onProgress?.(0.25);
  const rendered = await context.startRendering();
  onProgress?.(0.85);
  const blob = encodeWav(rendered);
  onProgress?.(1);
  return blob;
}
/**
 * Encode interleaved little-endian PCM16 samples in a WAV container.
 *
 * @remarks
 * Preserves the input channel count and sample rate. Reduces the whole mix only when
 * its peak exceeds approximately minus one dB; lower-level mixes retain their level.
 * Relative sample levels are preserved rather than independently clipping channels.
 * @param buffer - Rendered channel samples and their frame count and sample rate.
 * @returns A WAV Blob containing a PCM header and interleaved audio frames.
 */
export function encodeWav(
  buffer: Pick<AudioBuffer, "numberOfChannels" | "length" | "sampleRate" | "getChannelData">,
): Blob {
  const channels = buffer.numberOfChannels;
  const bytes = new ArrayBuffer(44 + buffer.length * channels * 2);
  const view = new DataView(bytes);
  const write = (offset: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, bytes.byteLength - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, bytes.byteLength - 44, true);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let peak = 0;
  for (const channel of data) for (const value of channel) peak = Math.max(peak, Math.abs(value));
  const scale = peak > 0.89125 ? 0.89125 / peak : 1;
  let offset = 44;
  for (let frame = 0; frame < buffer.length; frame++)
    for (const channel of data) {
      const sample = Math.max(-1, Math.min(1, channel[frame]! * scale));
      view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  return new Blob([bytes], { type: "audio/wav" });
}
