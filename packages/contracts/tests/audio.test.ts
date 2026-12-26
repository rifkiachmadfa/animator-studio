/** Audio rules as reported by the validator (PACKAGE_SPEC sections 5, 11 and 15). */
import { describe, expect, it } from 'vitest';
import { validateDocuments, VALIDATOR_VERSION } from '../src/index.js';

/** Mono 16 bit 48 kHz silence. */
function wav(samples: number, rate = 48_000): Uint8Array {
  const out = new Uint8Array(44 + samples * 2);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string) => out.set(new TextEncoder().encode(s), at);
  text(0, 'RIFF'); view.setUint32(4, out.length - 8, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples * 2, true);
  return out;
}

interface Options {
  scene?: object[];
  global?: object[];
  audio?: Uint8Array;
  license?: string;
  /** Length of the first scene. */
  firstFrames?: number;
}

function validate({ scene = [], global = [], audio = wav(48_000), license = 'test', firstFrames = 30 }: Options = {}) {
  const schemaVersion = '1.0.0';
  const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
  const asset = { id: 'tone', type: 'audio', path: 'audio/misleading-name.wav', sha256: '0'.repeat(64), bytes: audio.length, ...(license ? { license } : {}) };
  return validateDocuments(new Map<string, Uint8Array>([
    ['manifest.json', enc({
      schemaVersion, packageId: 'audio-fixture', packageVersion: 1, title: 'Audio fixture', language: 'id', fps: 30,
      stage: { width: 1080, height: 1920 }, renderProfile: 'render-profile.json', assetIndex: 'assets.json',
      scenes: [{ id: 'one', path: 'scenes/one.json' }, { id: 'two', path: 'scenes/two.json' }], characters: [], audio: global,
    })],
    ['render-profile.json', enc({
      schemaVersion, id: 'vertical', width: 1080, height: 1920, fps: 30, container: 'mp4',
      video: { codec: 'h264', pixelFormat: 'yuv420p', crf: 18 },
      audio: { codec: 'aac', bitrateKbps: 192, sampleRate: 48000, channels: 2 }, color: 'bt709',
    })],
    ['assets.json', enc({ schemaVersion, assets: [asset] })],
    ...['one', 'two'].map((id, i) => [`scenes/${id}.json`, enc({
      schemaVersion, id, durationFrames: i === 0 ? firstFrames : 30, backgroundColor: '#000000', camera: { x: 540, y: 960, zoom: 1 },
      planes: [], cues: [], captions: [], audio: i === 1 ? scene : [],
    })] as const),
    ['audio/misleading-name.wav', audio],
  ]));
}

const cue = (id: string, extra: object = {}) => ({ id, assetId: 'tone', bus: 'sfx', startFrame: 0, durationFrames: 30, ...extra });
const where = (issues: { code: string; file: string; pointer: string }[]) => issues.map((i) => [i.code, i.file, i.pointer]);

describe('validator audio rules', () => {
  it('accepts valid audio and has a version', () => {
    expect(validate({ scene: [cue('a')], global: [cue('b', { durationFrames: 60, loop: true })] })).toMatchObject({ valid: true, warnings: [] });
    expect(VALIDATOR_VERSION).toBe('0.2.0');
  });
  it.each([
    ['not a WAV', new TextEncoder().encode('ID3 this is an mp3'), 'ASSET_WAV_INVALID'],
    ['44.1 kHz', wav(48_000, 44_100), 'ASSET_WAV_FORMAT'],
    ['truncated', wav(48_000).subarray(0, 1000), 'ASSET_WAV_INVALID'],
  ])('reports %s against the media file, even when unused', (_name, audio, code) => {
    expect(where(validate({ audio }).errors)).toEqual([[code, 'audio/misleading-name.wav', '']]);
  });
  it('reports source length and trim at the declaring document (A3, A4)', () => {
    const result = validate({ scene: [cue('a', { trimStartFrames: 1 })], global: [cue('b', { trimStartFrames: 30, loop: true })] });
    expect(where(result.errors)).toEqual([
      ['TIMING_AUDIO_TRIM', 'manifest.json', '/audio/0'],
      ['TIMING_AUDIO_SOURCE_SHORT', 'scenes/two.json', '/audio/0'],
    ]);
  });
  it('reports fades and intervals (A6, A10)', () => {
    const codes = (extra: object) => validate({ scene: [cue('a', { loop: true, ...extra })] }).errors.map((e) => e.code);
    expect(codes({ fadeInFrames: 16, fadeOutFrames: 15 })).toEqual(['TIMING_AUDIO_FADE']);
    expect(codes({ startFrame: 1, durationFrames: 29 })).toEqual([]);
    expect(codes({ startFrame: 1 })).toEqual(['TIMING_OUT_OF_RANGE']);
  });
  it('limits the total duration to 18 000 frames at 30 fps (A11)', () => {
    expect(validate({ firstFrames: 17_970 }).valid).toBe(true);
    expect(validate({ firstFrames: 17_971 }).errors.map((e) => e.code)).toEqual(['LIMIT_DURATION']);
  });
  it('limits a source to 10 minutes (A12)', () => {
    expect(validate({ audio: wav(28_800_000) }).valid).toBe(true);
    expect(where(validate({ audio: wav(28_800_001) }).errors)).toEqual([['LIMIT_AUDIO_SOURCE', 'audio/misleading-name.wav', '']]);
  });
  it('allows only the last partial frame to be padding (A13)', () => {
    const codes = (durationFrames: number) => validate({ audio: wav(100_001), firstFrames: 100, global: [cue('a', { durationFrames })] }).errors.map((e) => e.code);
    expect(codes(63)).toEqual([]);
    expect(codes(64)).toEqual(['TIMING_AUDIO_SOURCE_SHORT']);
  });
  it('counts manifest and scene cues together on the global timeline (A9)', () => {
    const scene = Array.from({ length: 8 }, (_, i) => cue(`s${i}`));
    const bed = (n: number) => Array.from({ length: n }, (_, i) => cue(`g${i}`, { durationFrames: 60, loop: true }));
    expect(validate({ scene, global: bed(8) }).valid).toBe(true);
    expect(validate({ scene, global: bed(9) }).errors.map((e) => e.code)).toEqual(['LIMIT_AUDIO_POLYPHONY']);
    // Scene cues of the second scene do not overlap global cues that end with the first.
    expect(validate({ scene, global: Array.from({ length: 16 }, (_, i) => cue(`g${i}`)) }).valid).toBe(true);
  });
  it('limits the package to 500 audio cues', () => {
    const cues = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => cue(`${prefix}${i}`, { startFrame: i % 30, durationFrames: 1 }));
    const codes = (n: number) => validate({ scene: cues('s', 240), global: cues('g', n) }).errors.map((e) => e.code);
    expect(codes(260)).not.toContain('LIMIT_AUDIO_CUES');
    expect(codes(261)).toContain('LIMIT_AUDIO_CUES');
  });
  it('warns, and stays valid, when a license is missing or blank (P1, P2)', () => {
    for (const license of ['', '   ']) {
      const result = validate({ scene: [cue('a')], license });
      expect(result.valid).toBe(true);
      expect(where(result.warnings)).toEqual([['ASSET_LICENSE_MISSING', 'assets.json', '/assets/0']]);
    }
  });
});
