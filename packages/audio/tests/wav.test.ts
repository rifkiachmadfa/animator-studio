import { describe, expect, it } from 'vitest';
import { MAX_SOURCE_SAMPLES, MAX_WAV_BYTES, parseWav, WavError, type WavErrorCode } from '../src/index.js';
import { chunk, fmtBody, riff, wav } from './helpers.js';

function decode(bytes: Uint8Array) {
  const s = parseWav(bytes);
  const left = new Float64Array(s.length);
  const right = new Float64Array(s.length);
  s.read(0, s.length, left, right, 0);
  return { channels: s.channels, bits: s.bitsPerSample, left: [...left], right: [...right] };
}

const code = (bytes: Uint8Array): WavErrorCode | 'ok' => {
  try {
    parseWav(bytes);
    return 'ok';
  } catch (e) {
    if (e instanceof WavError) return e.code;
    throw e;
  }
};

const fmt = (body = fmtBody()) => chunk('fmt ', body);
const data = (bytes: number) => chunk('data', new Uint8Array(bytes));
const patch = (bytes: Uint8Array, at: number, value: number, width: 2 | 4 = 2) => {
  const copy = bytes.slice();
  const view = new DataView(copy.buffer);
  if (width === 2) view.setUint16(at, value, true);
  else view.setUint32(at, value, true);
  return copy;
};

describe('golden PCM decoding', () => {
  it('normalizes 16 bit by 32768', () => {
    expect(decode(wav([0, 16384, -32768, 32767, -1])).left).toEqual([0, 0.5, -1, 32767 / 32768, -1 / 32768]);
  });
  it('normalizes 24 bit by 8388608', () => {
    expect(decode(wav([4194304, -8388608, 8388607, -1], { bits: 24 })).left).toEqual([0.5, -1, 8388607 / 8388608, -1 / 8388608]);
  });
  it('reads little endian bytes as written in a file', () => {
    const bytes = riff(fmt(fmtBody({ bits: 24 })), chunk('data', new Uint8Array([0x01, 0x00, 0x40])));
    expect(decode(bytes).left).toEqual([4194305 / 8388608]);
  });
  it('keeps stereo channels apart', () => {
    expect(decode(wav([16384, -16384, 8192, -8192], { channels: 2 }))).toMatchObject({ channels: 2, left: [0.5, 0.25], right: [-0.5, -0.25] });
    expect(decode(wav([4194304, -4194304], { channels: 2, bits: 24 }))).toMatchObject({ left: [0.5], right: [-0.5] });
  });
  it('plays mono equally on both channels (TEST_PLAN A14)', () => {
    const { left, right } = decode(wav([100, -200, 300]));
    expect(right).toEqual(left);
  });
  it('accepts extensible PCM', () => {
    expect(decode(wav([16384], { extensible: true })).left).toEqual([0.5]);
    expect(decode(wav([4194304, 0], { extensible: true, bits: 24, channels: 2 })).left).toEqual([0.5]);
  });
  it('accepts an 18 byte PCM fmt chunk, unknown chunks and odd chunk sizes', () => {
    const long = new Uint8Array(18);
    long.set(fmtBody());
    expect(code(riff(fmt(long), data(4)))).toBe('ok');
    expect(code(riff(chunk('JUNK', new Uint8Array(3)), fmt(), chunk('LIST', new Uint8Array(5)), data(4), chunk('id3 ', new Uint8Array(1))))).toBe('ok');
  });
  it('reads from a view that does not start at offset 0', () => {
    const bytes = wav([16384]);
    const shifted = new Uint8Array(bytes.length + 3);
    shifted.set(bytes, 3);
    expect(decode(shifted.subarray(3)).left).toEqual([0.5]);
  });
  it('rejects reads outside the source', () => {
    const s = parseWav(wav([1, 2]));
    const out = new Float64Array(4);
    expect(() => s.read(1, 2, out, out, 0)).toThrow(RangeError);
    expect(() => s.read(-1, 1, out, out, 0)).toThrow(RangeError);
  });
});

describe('format rules', () => {
  it.each([
    ['44100 Hz', { rate: 44_100 }],
    ['8 bit', { bits: 8 }],
    ['32 bit integer', { bits: 32 }],
    ['32 bit float', { bits: 32, formatTag: 3 }],
    ['A-law tag', { formatTag: 6 }],
    ['extensible float', { extensible: true, formatTag: 3, bits: 32 }],
    ['three channels', { channels: 3 }],
    ['zero channels', { channels: 0 }],
  ])('rejects %s', (_name, options) => {
    expect(code(riff(fmt(fmtBody(options)), data(0)))).toBe('ASSET_WAV_FORMAT');
  });
  it('rejects extensible PCM whose valid bits differ from the container', () => {
    expect(code(riff(fmt(patch(fmtBody({ extensible: true, bits: 24 }), 18, 20)), data(0)))).toBe('ASSET_WAV_FORMAT');
  });
  it('rejects an extensible chunk with a foreign subformat GUID', () => {
    expect(code(riff(fmt(patch(fmtBody({ extensible: true }), 30, 0x1234)), data(0)))).toBe('ASSET_WAV_FORMAT');
  });
});

describe('chunk structure and sizes', () => {
  const good = riff(fmt(), data(4));
  it.each<[string, Uint8Array]>([
    ['empty file', new Uint8Array(0)],
    ['not RIFF', new TextEncoder().encode('OggS00000000000000')],
    ['RF64', new Uint8Array([...new TextEncoder().encode('RF64'), ...good.subarray(4)])],
    ['RIFF size too small', patch(good, 4, good.length - 10, 4)],
    ['RIFF size too large', patch(good, 4, good.length, 4)],
    ['trailing bytes', new Uint8Array([...good, 0])],
    ['truncated file', good.subarray(0, good.length - 1)],
    ['truncated chunk header', riff(fmt(), data(4), new Uint8Array(4))],
    ['chunk past the end', riff(fmt(), chunk('data', new Uint8Array(4), 6))],
    ['huge chunk size', riff(fmt(), chunk('data', new Uint8Array(4), 0xffffffff))],
    ['missing pad byte', riff(fmt(), data(4), chunk('JUNK', new Uint8Array(3)).subarray(0, 11))],
    ['no fmt', riff(chunk('JUNK', new Uint8Array(4)))],
    ['no data', riff(fmt())],
    ['data before fmt', riff(data(4), fmt())],
    ['two fmt', riff(fmt(), fmt(), data(4))],
    ['two data', riff(fmt(), data(4), data(4))],
    ['short fmt', riff(fmt(fmtBody().subarray(0, 14)), data(4))],
    ['bad cbSize', riff(fmt(new Uint8Array([...fmtBody(), 5, 0])), data(4))],
    ['extensible fmt of 16 bytes', riff(fmt(patch(fmtBody(), 0, 0xfffe)), data(4))],
    ['wrong block align', riff(fmt(patch(fmtBody(), 12, 4)), data(4))],
    ['wrong byte rate', riff(fmt(patch(fmtBody(), 8, 1, 4)), data(4))],
    ['half a sample', riff(fmt(), data(3))],
    ['half a stereo frame', riff(fmt(fmtBody({ channels: 2 })), data(6))],
  ])('rejects %s', (_name, bytes) => {
    expect(code(bytes)).toBe('ASSET_WAV_INVALID');
  });

  it('only ever throws WavError on damaged files', () => {
    const seeds = [wav([1, 2, 3, 4]), wav([1, 2, 3, 4], { extensible: true, bits: 24, channels: 2 })];
    let state = 1;
    const random = (n: number) => (state = (Math.imul(state, 48_271) >>> 0) % 2_147_483_647) % n;
    for (const seed of seeds) {
      for (let length = 0; length <= seed.length; length++) code(seed.subarray(0, length));
      for (let round = 0; round < 5_000; round++) {
        const copy = seed.slice();
        for (let n = 1 + random(4); n > 0; n--) copy[random(copy.length)] = random(256);
        code(copy); // Anything other than WavError is rethrown and fails the test.
      }
    }
  });
});

describe('limits', () => {
  it('accepts 28 800 000 samples and rejects one more (TEST_PLAN A12)', () => {
    const file = (samples: number) => riff(fmt(), data(samples * 2));
    expect(parseWav(file(MAX_SOURCE_SAMPLES)).length).toBe(28_800_000);
    expect(code(file(MAX_SOURCE_SAMPLES + 1))).toBe('LIMIT_AUDIO_SOURCE');
  });
  it('rejects a file over 120 MB before reading it', () => {
    expect(code(new Uint8Array(MAX_WAV_BYTES + 1))).toBe('LIMIT_AUDIO_SIZE');
  });
});
