import { afterEach, describe, expect, it, vi } from "vitest";
import type { AudioEngine } from "./audio-engine";
import { encodeWav, renderStudioWav } from "./studio-export";
import { createProject, snapshotHit } from "@/features/studio/model";
function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = reject;
    r.readAsArrayBuffer(blob);
  });
}
afterEach(() => vi.unstubAllGlobals());
describe("Studio WAV", () => {
  it("writes a valid PCM header and attenuates an overloaded mix without changing relative samples", async () => {
    const blob = encodeWav({
      numberOfChannels: 2,
      length: 2,
      sampleRate: 44100,
      getChannelData: (c) => new Float32Array(c === 0 ? [2, -1] : [1, 0]),
    });
    const bytes = await readBlob(blob);
    const view = new DataView(bytes);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(bytes.byteLength - 8);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getInt16(44, true)).toBeCloseTo(29204, 0);
    expect(view.getInt16(46, true)).toBeCloseTo(14602, 0);
    expect(view.getInt16(48, true)).toBeCloseTo(-14602, 0);
  });
  it("renders one song window plus actual tails, preserving hit/layer gain while excluding listening gain and metronome", async () => {
    const project = createProject();
    const layer = project.layers[0]!;
    const hit = snapshotHit(layer.pads[0]!, 1.8)!;
    hit.volume = 0.4;
    layer.hits = [hit];
    layer.volume = 0.5;
    project.settings.masterVolume = 0;
    project.settings.metronome = true;
    const starts: number[] = [];
    const gains: number[] = [];
    let frames = 0;
    class Offline {
      destination = {};
      constructor(channels: number, length: number) {
        frames = length;
        expect(channels).toBe(2);
      }
      createBufferSource() {
        return {
          buffer: null,
          connect() {},
          start(t: number) {
            starts.push(t);
          },
        };
      }
      createGain() {
        const gain = {
          gain: { value: 1 },
          connect() {
            gains.push(gain.gain.value);
          },
        };
        return gain;
      }
      async startRendering() {
        return {
          numberOfChannels: 2,
          length: frames,
          sampleRate: 44100,
          getChannelData: () => new Float32Array(frames),
        };
      }
    }
    vi.stubGlobal("OfflineAudioContext", Offline);
    const engine = {
      preload: vi.fn(),
      getBuffer: () => ({ duration: 0.5 }),
    } as unknown as AudioEngine;
    const blob = await renderStudioWav(project, engine);
    expect(starts).toEqual([1.8]);
    expect(gains).toEqual([0.2]);
    expect(frames).toBe(Math.ceil(2.3 * 44100));
    expect(blob.size).toBe(44 + frames * 4);
  });
  it("reports missing audio and fully muted mixes without issuing a partial silent download", async () => {
    const project = createProject();
    const layer = project.layers[0]!;
    layer.hits = [snapshotHit(layer.pads[0]!, 0)!];
    const engine = { preload: vi.fn(), getBuffer: () => undefined } as unknown as AudioEngine;
    await expect(renderStudioWav(project, engine)).rejects.toThrow("Could not load");
    layer.muted = true;
    await expect(renderStudioWav(project, engine)).rejects.toThrow("audible layer");
  });
});
