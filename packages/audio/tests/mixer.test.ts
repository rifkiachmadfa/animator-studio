/** TEST_PLAN audio cases A1-A15 (A16 needs the Phase 3 encoder). 30 fps, spf 1600. */
import { describe, expect, it } from 'vitest';
import { buildTimeline, createMixer, MixError, type AudioCue, type MixErrorCode } from '../src/index.js';
import { all, cue, mixer, source, wav } from './helpers.js';

const code = (run: () => unknown): MixErrorCode | 'ok' => {
  try {
    run();
    return 'ok';
  } catch (e) {
    if (e instanceof MixError) return e.code;
    throw e;
  }
};

describe('timeline', () => {
  it.each([[30, 360, 576_000], [24, 241, 482_000], [60, 601, 480_800], [25, 100, 192_000]])('A1: at %i fps, %i frames give %i samples', (fps, frames, samples) => {
    expect(mixer([], {}, frames, fps).totalSamples).toBe(samples);
  });
  it('places scene cues after the earlier scenes and manifest cues globally', () => {
    const timeline = buildTimeline({
      manifest: { fps: 30, audio: [cue('bed', { startFrame: 5 })] },
      scenes: [{ durationFrames: 100, audio: [cue('a', { startFrame: 1 })] }, { durationFrames: 50, audio: [cue('b', { startFrame: 2 })] }],
    });
    expect(timeline.totalFrames).toBe(150);
    expect(timeline.cues.map((c) => [c.cue.id, c.cue.startFrame, c.origin.scene])).toEqual([['bed', 5, null], ['a', 1, 0], ['b', 102, 1]]);
  });
  it('is silent without cues and outside a cue', () => {
    const { left } = all(mixer([cue('a', { startFrame: 1, durationFrames: 1 })], { a: source(1600) }, 3));
    expect([left[1599], left[1600], left[3199], left[3200]]).toEqual([0, 1, 1, 0]);
  });
});

describe('trim and loop', () => {
  it('A2: repeats from the trim point to the end of the file', () => {
    const { left } = all(mixer([cue('a', { trimStartFrames: 2, loop: true })], { a: source(10_000, (i) => i / 16_384) }));
    expect([0, 6799, 6800, 13_599, 13_600].map((n) => left[n]! * 16_384)).toEqual([3200, 9999, 3200, 9999, 3200]);
  });
  it('A3, A4: rejects a source that is too short', () => {
    const run = (extra: Partial<AudioCue>) => code(() => mixer([cue('a', { durationFrames: 30, ...extra })], { a: source(48_000) }));
    expect(run({})).toBe('ok');
    expect(run({ trimStartFrames: 1 })).toBe('TIMING_AUDIO_SOURCE_SHORT');
    expect(run({ trimStartFrames: 30, loop: true })).toBe('TIMING_AUDIO_TRIM');
    expect(run({ trimStartFrames: 29, loop: true })).toBe('ok');
  });
  it('A13: pads only the last partial frame with zeros', () => {
    const { left } = all(mixer([cue('a', { durationFrames: 63 })], { a: source(100_001) }, 70));
    expect(left.subarray(0, 100_001).every((v) => v === 1)).toBe(true);
    const padding = left.subarray(100_001, 63 * 1600);
    expect(padding.length).toBe(799);
    expect(padding.every((v) => v === 0)).toBe(true);
    expect(code(() => mixer([cue('a', { durationFrames: 64 })], { a: source(100_001) }, 70))).toBe('TIMING_AUDIO_SOURCE_SHORT');
  });
});

describe('gain and fades', () => {
  it('A5: 3 frame fades on a constant signal', () => {
    const { left } = all(mixer([cue('a', { fadeInFrames: 3, fadeOutFrames: 3 })], { a: source(16_000) }, 10));
    expect(left[0]).toBe(0);
    expect(left[2400]).toBe(0.5);
    expect(left[4799]).toBeCloseTo(0.999792, 6);
    expect(left[4800]).toBe(1);
    expect(left[16_000 - 4800]).toBe(4799 / 4800);
    expect(left[15_999]).toBe(0);
  });
  it('A5: fades count from the cue, not from the source or the loop', () => {
    const { left } = all(mixer([cue('a', { startFrame: 2, trimStartFrames: 1, loop: true, fadeInFrames: 3 })], { a: source(2000) }));
    expect([left[3200], left[3200 + 2400], left[3200 + 4800]]).toEqual([0, 0.5, 1]);
  });
  it('A6: rejects fades longer than the cue', () => {
    expect(code(() => mixer([cue('a', { fadeInFrames: 6, fadeOutFrames: 5 })], { a: source(16_000) }))).toBe('TIMING_AUDIO_FADE');
    expect(code(() => mixer([cue('a', { fadeInFrames: 5, fadeOutFrames: 5 })], { a: source(16_000) }))).toBe('ok');
  });
  it.each([[-6, 0.501187], [12, 3.981072], [0, 1]])('A7: %i dB is a gain of %f', (gainDb, gain) => {
    // A quarter-scale source stays below clipping even at +12 dB.
    const { left } = all(mixer([cue('a', { gainDb })], { a: source(16_000, () => 0.125) }));
    expect(left[0]! / 0.125).toBeCloseTo(gain, 6);
  });
});

describe('summing', () => {
  it('A8: clips the sum and counts clipped sample frames', () => {
    const cues = [cue('a', { durationFrames: 30 }), cue('b', { startFrame: 15, durationFrames: 30 })];
    const sources = { a: source(48_000, () => 0.75), b: source(48_000, () => 0.75) };
    const out = all(mixer(cues, sources, 45));
    expect([out.left[0], out.left[24_000], out.right[47_999], out.left[48_000]]).toEqual([0.75, 1, 1, 0.75]);
    expect(out.clippedSamples).toBe(24_000);
  });
  it('clips negative sums and a single channel; a sum of exactly 1 is not clipped', () => {
    const stereo = wav(Array.from({ length: 3200 }, (_, i) => (i % 2 ? 100 : -24_576)), { channels: 2 });
    const out = all(mixer([cue('a', { durationFrames: 1 }), cue('b', { durationFrames: 1 })], { a: stereo, b: stereo }, 1));
    expect([out.left[0], out.right[0], out.clippedSamples]).toEqual([-1, 200 / 32_768, 1600]);
    const exact = all(mixer([cue('a'), cue('b')], { a: source(16_000, () => 0.5), b: source(16_000, () => 0.5) }, 10));
    expect([exact.left[0], exact.clippedSamples]).toEqual([1, 0]);
  });
  it('A15: does not scale by the number of inputs', () => {
    expect(all(mixer([cue('a'), cue('b')], { a: source(16_000, () => 0.5), b: source(16_000, () => 0.25) })).left[0]).toBe(0.75);
  });
  it('A14: a mono WAV reaches both channels', () => {
    const out = all(mixer([cue('a', { durationFrames: 1 })], { a: wav(Array.from({ length: 1600 }, (_, i) => i - 800)) }, 1));
    expect(out.right).toEqual(out.left);
  });
  it('sums in ascending id order, whatever the declaration order', () => {
    // (0.1 + 0.2) + 0.3 and (0.3 + 0.2) + 0.1 differ in 64-bit floating point.
    const sources = { a: source(16_000, () => 0.1), b: source(16_000, () => 0.2), c: source(16_000, () => 0.3) };
    const expected = 0.1 + 0.2 + 0.3;
    expect(expected).not.toBe(0.3 + 0.2 + 0.1);
    for (const order of [['a', 'b', 'c'], ['c', 'b', 'a'], ['b', 'c', 'a']]) {
      expect(all(mixer(order.map((id) => cue(id)), sources)).left[0]).toBe(expected);
    }
  });
});

describe('limits and invalid input', () => {
  const many = (n: number, extra: (i: number) => Partial<AudioCue> = () => ({})) =>
    Array.from({ length: n }, (_, i) => cue(`c${i}`, { assetId: 'a', durationFrames: 1, ...extra(i) }));
  const a = { a: source(48_000, () => 0.01) };

  it('A9: 16 sounding cues are valid, 17 are not', () => {
    expect(code(() => mixer(many(16), a))).toBe('ok');
    expect(code(() => mixer(many(17), a))).toBe('LIMIT_AUDIO_POLYPHONY');
    expect(code(() => mixer([...many(16), cue('next', { assetId: 'a', startFrame: 1, durationFrames: 1 })], a))).toBe('ok');
  });
  it('limits a timeline to 500 cues', () => {
    expect(code(() => mixer(many(500, (i) => ({ startFrame: i })), a, 500))).toBe('ok');
    expect(code(() => mixer(many(501, (i) => ({ startFrame: i })), a, 501))).toBe('LIMIT_AUDIO_CUES');
  });
  it('A10: a cue may end at the end of the timeline but not after it', () => {
    expect(code(() => mixer([cue('a', { startFrame: 20 })], { a: source(16_000) }, 30))).toBe('ok');
    expect(code(() => mixer([cue('a', { startFrame: 21 })], { a: source(16_000) }, 30))).toBe('TIMING_OUT_OF_RANGE');
  });
  it('A11: 18 000 frames are valid, 18 001 are not', () => {
    expect(mixer([], {}, 18_000).totalSamples).toBe(28_800_000);
    expect(code(() => mixer([], {}, 18_001))).toBe('LIMIT_DURATION');
  });
  it.each<[string, Partial<AudioCue>]>([
    ['fractional start', { startFrame: 0.5 }], ['negative start', { startFrame: -1 }], ['zero duration', { durationFrames: 0 }],
    ['negative trim', { trimStartFrames: -1 }], ['fractional fade', { fadeInFrames: 1.5 }],
    ['gain over 12', { gainDb: 12.1 }], ['gain under -60', { gainDb: -61 }], ['NaN gain', { gainDb: Number.NaN }],
  ])('rejects %s', (_name, extra) => {
    expect(code(() => mixer([cue('a', extra)], { a: source(48_000) }))).toBe('SCHEMA_AUDIO_CUE');
  });
  it('rejects unknown assets and duplicate ids, and names the cue', () => {
    expect(() => mixer([cue('ghost')], {})).toThrow(/ghost/);
    expect(code(() => mixer([cue('a'), cue('a')], { a: source(16_000) }))).toBe('REF_DUPLICATE_ID');
  });
  it('rejects ranges and chunk sizes outside the mix', () => {
    const m = mixer([], {}, 1);
    for (const [start, count] of [[-1, 1], [0, 1601], [1600, 1], [0.5, 1]] as const) expect(() => m.mix(start, count)).toThrow(RangeError);
    expect(() => m.chunks(0).next()).toThrow(RangeError);
    expect(m.mix(1600, 0).left.length).toBe(0);
  });
  it('rejects an unsupported fps', () => {
    expect(() => createMixer({ fps: 29.97, totalFrames: 1, cues: [] }, () => undefined)).toThrow(RangeError);
  });
});

describe('chunked processing', () => {
  const sources = {
    a: source(10_000, (i) => Math.sin(i / 7) * 0.8),
    b: source(3_001, (i) => ((i % 97) - 48) / 61),
    c: source(48_000, (i) => (i % 2 ? 0.3 : -0.3)),
  };
  const build = () => mixer([
    cue('c', { startFrame: 3, durationFrames: 12, gainDb: 6, fadeOutFrames: 4 }),
    cue('a', { startFrame: 1, durationFrames: 25, trimStartFrames: 2, loop: true, fadeInFrames: 7, gainDb: -3 }),
    cue('b', { durationFrames: 2, gainDb: 1.5 }),
  ], sources);

  it.each([1, 7, 1599, 1600, 1601, 4096, 30_000, 48_000, 100_000])('chunks of %i give the samples of one pass', (size) => {
    const whole = all(build());
    const left = new Float64Array(whole.left.length);
    const right = new Float64Array(whole.left.length);
    let clipped = 0;
    let at = 0;
    for (const part of build().chunks(size)) {
      expect(part.start).toBe(at);
      expect(part.left.length).toBeLessThanOrEqual(size);
      left.set(part.left, at);
      right.set(part.right, at);
      clipped += part.clippedSamples;
      at += part.left.length;
    }
    expect(at).toBe(whole.left.length);
    expect(Buffer.from(left.buffer).equals(Buffer.from(whole.left.buffer))).toBe(true);
    expect(Buffer.from(right.buffer).equals(Buffer.from(whole.right.buffer))).toBe(true);
    expect(clipped).toBe(whole.clippedSamples);
    expect(clipped).toBeGreaterThan(0);
  });
  it('gives the same samples when ranges are asked in any order', () => {
    const whole = all(build());
    const m = build();
    for (const start of [40_000, 0, 15_999, 4801, 47_000]) expect(m.mix(start, 1000).left).toEqual(whole.left.subarray(start, start + 1000));
  });
  it('reads each source only for the requested range', () => {
    let read = 0;
    const counted = { length: 28_800_000, read: (_s: number, count: number) => void (read += count) };
    mixer([cue('a', { durationFrames: 18_000 })], { a: counted }, 18_000).mix(1_000_000, 4096);
    expect(read).toBe(4096);
  });
});
