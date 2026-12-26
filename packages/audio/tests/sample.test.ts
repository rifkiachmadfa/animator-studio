/** Integration: the repository sample, mixed twice and compared with an independent formula and stored values. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTimeline, createMixer, parseWav, type Mixer } from '../src/index.js';

const ROOT = new URL('../../../cas-first-horror/', import.meta.url);
const file = (path: string) => new Uint8Array(readFileSync(new URL(path, ROOT)));
const json = (path: string) => JSON.parse(new TextDecoder().decode(file(path)));

const manifest = json('manifest.json');
const scenes = manifest.scenes.map((s: { path: string }) => json(s.path));
const assets = new Map<string, string>(json('assets.json').assets.map((a: { id: string; path: string }) => [a.id, a.path]));
const load = (id: string) => parseWav(file(assets.get(id)!));
const timeline = buildTimeline({ manifest, scenes });

function collect(mixer: Mixer, size: number) {
  const out = { left: new Float64Array(mixer.totalSamples), right: new Float64Array(mixer.totalSamples), clipped: 0 };
  for (const part of mixer.chunks(size)) {
    out.left.set(part.left, part.start);
    out.right.set(part.right, part.start);
    out.clipped += part.clippedSamples;
  }
  return out;
}

/** PACKAGE_SPEC section 11 written per sample, sharing no code with the mixer. */
function reference(): Float64Array {
  const cues = timeline.cues.map((c) => c.cue).sort((a, b) => (a.id < b.id ? -1 : 1));
  const inputs = cues.map((cue) => {
    const s = load(cue.assetId);
    const pcm = new Float64Array(s.length);
    s.read(0, s.length, pcm, new Float64Array(s.length), 0);
    return { cue, pcm };
  });
  const out = new Float64Array(450 * 1600);
  for (let t = 0; t < out.length; t++) {
    let sum = 0;
    for (const { cue, pcm } of inputs) {
      const n = t - cue.startFrame * 1600;
      const N = cue.durationFrames * 1600;
      if (n < 0 || n >= N) continue;
      const a = (cue.trimStartFrames ?? 0) * 1600;
      const Ni = (cue.fadeInFrames ?? 0) * 1600;
      const No = (cue.fadeOutFrames ?? 0) * 1600;
      const value = cue.loop ? pcm[a + (n % (pcm.length - a))]! : a + n < pcm.length ? pcm[a + n]! : 0;
      sum += value * Math.pow(10, (cue.gainDb ?? 0) / 20) * (n < Ni ? n / Ni : 1) * (n >= N - No ? (N - 1 - n) / No : 1);
    }
    out[t] = Math.max(-1, Math.min(1, sum));
  }
  return out;
}

// Byte comparison: a failing deep equality over 720 000 samples would stall on building its diff.
const same = (a: Float64Array, b: Float64Array) => Buffer.from(a.buffer).equals(Buffer.from(b.buffer));

const digest = (samples: Float64Array) => {
  const ints = Int32Array.from(samples, (v) => Math.round(v * 8_388_607));
  return createHash('sha256').update(new Uint8Array(ints.buffer)).digest('hex');
};

describe('cas-first-horror mix', () => {
  const first = collect(createMixer(timeline, load), 48_000);

  it('has 450 frames of samples', () => {
    expect(first.left.length).toBe(720_000);
    expect(timeline.cues).toHaveLength(8);
  });
  it('is identical when mixed again with another chunk size', () => {
    const second = collect(createMixer(timeline, load), 4_097);
    expect([same(second.left, first.left), same(second.right, first.right), second.clipped]).toEqual([true, true, first.clipped]);
  });
  it('matches the formulas of the specification', () => {
    const expected = reference();
    let worst = 0;
    expected.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - first.left[i]!), Math.abs(v - first.right[i]!)); });
    expect(worst).toBeLessThan(1e-12);
  });
  it('matches the stored values', () => {
    expect({ clipped: first.clipped, sha256: digest(first.left) }).toMatchInlineSnapshot(`
      {
        "clipped": 0,
        "sha256": "b4b2dd3e50d608eec74121eedc5d79fb927c6418ad5d609f353f74e6c92c00d7",
      }
    `);
    expect(same(first.right, first.left)).toBe(true); // All sample sources are mono.
  });
});
