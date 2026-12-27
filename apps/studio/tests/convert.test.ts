import { parseWav } from '@cas/audio';
import { describe, expect, it } from 'vitest';
import { encodeWav, isMp3 } from '../src/voiceover/convert.js';

describe('voice-over conversion', () => {
  it('writes a WAV that the package reader accepts, clipping out-of-range samples', () => {
    const wav = parseWav(encodeWav([Float32Array.of(0, 0.5, 2), Float32Array.of(0, -0.5, -2)]));
    expect([wav.channels, wav.bitsPerSample, wav.length]).toEqual([2, 16, 3]);
    const left = new Float64Array(3);
    const right = new Float64Array(3);
    wav.read(0, 3, left, right, 0);
    expect([...left]).toEqual([0, 0.5, 32_767 / 32_768]);
    expect([...right]).toEqual([0, -0.5, -1]);
  });

  it('recognises MP3 by content, not WAV or AAC', () => {
    expect(isMp3(Uint8Array.of(0x49, 0x44, 0x33, 4))).toBe(true);
    expect(isMp3(Uint8Array.of(0xff, 0xfb, 0x90))).toBe(true);
    expect(isMp3(encodeWav([new Float32Array(1)]))).toBe(false);
    expect(isMp3(Uint8Array.of(0xff, 0xf1, 0x50))).toBe(false); // AAC (ADTS)
  });
});
