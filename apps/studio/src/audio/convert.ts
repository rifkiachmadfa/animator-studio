/**
 * Turns a chosen recording into the only audio format a package holds (PACKAGE_SPEC
 * section 11). MP3 is decoded and resampled by the browser; anything else is passed on
 * unchanged, so the WAV reader still accepts or rejects it.
 */
import { MAX_SOURCE_SAMPLES, MAX_WAV_BYTES, parseWav, SAMPLE_RATE, WavError } from '@cas/audio';

/** 10 minutes at 320 kbit/s is about 24 MB. Bounds the memory that decoding can take. */
export const MAX_MP3_BYTES = 25 * 1_048_576;

/** An ID3 tag, or an MPEG audio layer III frame header. The file name is not trusted. */
export function isMp3(bytes: Uint8Array): boolean {
  if (bytes.length < 3) return false;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true;
  return bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) === 0x02;
}

/** 16-bit PCM WAV at 48 kHz from one or two channels of equal length. */
export function encodeWav(channels: readonly Float32Array[]): Uint8Array {
  const count = channels.length;
  const length = channels[0]?.length ?? 0;
  const dataSize = length * count * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));

  text(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, count, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * count * 2, true);
  view.setUint16(32, count * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, dataSize, true);

  let at = 44;
  for (let i = 0; i < length; i++) {
    for (const channel of channels) {
      view.setInt16(at, Math.max(-32_768, Math.min(32_767, Math.round(channel[i]! * 32_768))), true);
      at += 2;
    }
  }
  return bytes;
}

export async function toVoiceWav(bytes: Uint8Array): Promise<{ bytes: Uint8Array; converted: boolean }> {
  if (!isMp3(bytes)) return { bytes, converted: false };
  if (bytes.byteLength > MAX_MP3_BYTES) throw new Error('The MP3 file is larger than 25 MB.');
  return { bytes: await decodeToWav(bytes), converted: true };
}

/** The episode form also accepts a WAV in another format, such as 44.1 kHz or 32-bit float. */
export async function toEpisodeWav(bytes: Uint8Array): Promise<Uint8Array> {
  if (isMp3(bytes)) return (await toVoiceWav(bytes)).bytes;
  try {
    parseWav(bytes);
    return bytes;
  } catch (e) {
    if (!(e instanceof WavError) || e.code !== 'ASSET_WAV_FORMAT' || bytes.byteLength > MAX_WAV_BYTES) throw e;
    return decodeToWav(bytes);
  }
}

async function decodeToWav(bytes: Uint8Array): Promise<Uint8Array> {
  // decodeAudioData resamples to the context's rate. It detaches its input, hence the copy.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  let audio: AudioBuffer;
  try {
    audio = await context.decodeAudioData(new Uint8Array(bytes).buffer);
  } catch {
    throw new Error('This audio file could not be decoded. Export it again and retry.');
  }
  if (audio.length > MAX_SOURCE_SAMPLES) throw new Error('The recording is longer than 10 minutes.');
  if (audio.numberOfChannels > 2) throw new Error('Only mono and stereo recordings are accepted.');

  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  return encodeWav(channels);
}
