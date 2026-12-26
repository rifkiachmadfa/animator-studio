/** Synthetic WAV files and cues for the audio tests. Not part of the package. */
import type { AudioCue } from '../src/index.js';
import { createMixer, parseWav, type AudioTimeline, type Mixer, type SampleSource } from '../src/index.js';

export interface WavOptions {
  channels?: number;
  bits?: number;
  rate?: number;
  extensible?: boolean;
  formatTag?: number;
}

export const chunk = (id: string, body: Uint8Array, size = body.length): Uint8Array => {
  const out = new Uint8Array(8 + body.length + (body.length % 2));
  out.set(new TextEncoder().encode(id));
  new DataView(out.buffer).setUint32(4, size, true);
  out.set(body, 8);
  return out;
};

export function riff(...chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(12 + chunks.reduce((n, c) => n + c.length, 0));
  out.set(new TextEncoder().encode('RIFF'));
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  out.set(new TextEncoder().encode('WAVE'), 8);
  chunks.reduce((at, c) => (out.set(c, at), at + c.length), 12);
  return out;
}

export function fmtBody({ channels = 1, bits = 16, rate = 48_000, extensible = false, formatTag = 1 }: WavOptions = {}): Uint8Array {
  const body = new Uint8Array(extensible ? 40 : 16);
  const view = new DataView(body.buffer);
  const align = channels * (bits / 8);
  view.setUint16(0, extensible ? 0xfffe : formatTag, true);
  view.setUint16(2, channels, true);
  view.setUint32(4, rate, true);
  view.setUint32(8, rate * align, true);
  view.setUint16(12, align, true);
  view.setUint16(14, bits, true);
  if (extensible) {
    view.setUint16(16, 22, true);
    view.setUint16(18, bits, true);
    body.set([formatTag, 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113], 24);
  }
  return body;
}

/** `values` are integer PCM values, interleaved when stereo. */
export function wav(values: ArrayLike<number>, options: WavOptions = {}): Uint8Array {
  const width = (options.bits ?? 16) / 8;
  const data = new Uint8Array(values.length * width);
  for (let i = 0; i < values.length; i++) {
    for (let b = 0; b < width; b++) data[i * width + b] = (values[i]! >> (8 * b)) & 0xff;
  }
  return riff(chunk('fmt ', fmtBody(options)), chunk('data', data));
}

/** A source whose samples are a function of the index, so that reads show which index was used. */
export function source(length: number, value: (i: number) => number = () => 1): SampleSource {
  return {
    length,
    read(start, count, left, right, offset) {
      if (start < 0 || start + count > length) throw new RangeError('out of source');
      for (let i = 0; i < count; i++) left[offset + i] = right[offset + i] = value(start + i);
    },
  };
}

export const cue = (id: string, extra: Partial<AudioCue> = {}): AudioCue => ({ id, assetId: id, startFrame: 0, durationFrames: 10, ...extra });

export function mixer(cues: AudioCue[], sources: Record<string, SampleSource | Uint8Array>, totalFrames = 30, fps = 30): Mixer {
  const timeline: AudioTimeline = { fps, totalFrames, cues: cues.map((c, index) => ({ cue: c, origin: { scene: null, index } })) };
  return createMixer(timeline, (id) => {
    const found = sources[id];
    return found instanceof Uint8Array ? parseWav(found) : found;
  });
}

export const all = (m: Mixer) => m.mix(0, m.totalSamples);
