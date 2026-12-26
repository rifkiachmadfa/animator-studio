/** WAV reader for the source format of PACKAGE_SPEC section 11. */

export const SAMPLE_RATE = 48_000;
/** PACKAGE_SPEC section 15: 120 MB and 10 minutes. */
export const MAX_WAV_BYTES = 120 * 1_048_576;
export const MAX_SOURCE_SAMPLES = 600 * SAMPLE_RATE;

export type WavErrorCode =
  /** Broken or inconsistent file structure. */
  | 'ASSET_WAV_INVALID'
  /** A well formed WAV in a format the specification does not allow. */
  | 'ASSET_WAV_FORMAT'
  | 'LIMIT_AUDIO_SIZE'
  | 'LIMIT_AUDIO_SOURCE';

export class WavError extends Error {
  override readonly name = 'WavError';
  constructor(readonly code: WavErrorCode, message: string) {
    super(message);
  }
}

/**
 * Random access to one audio source. "Sample" means one sample frame at 48 kHz.
 * Synchronous so that a later file-backed source can implement it with positioned reads.
 */
export interface SampleSource {
  /** `L` in the specification. */
  readonly length: number;
  /** Writes `count` normalized samples from `start` to both channels at `offset`. */
  read(start: number, count: number, left: Float64Array, right: Float64Array, offset: number): void;
}

export interface WavSource extends SampleSource {
  readonly channels: 1 | 2;
  readonly bitsPerSample: 16 | 24;
}

const PCM = 1;
const EXTENSIBLE = 0xfffe;
/** KSDATAFORMAT_SUBTYPE_PCM, without the two leading format-tag bytes. */
const PCM_GUID_TAIL = [0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];

const invalid = (message: string) => new WavError('ASSET_WAV_INVALID', message);
const format = (message: string) => new WavError('ASSET_WAV_FORMAT', message);

/**
 * Parses a WAV file. Samples are decoded only when read, so the decoded audio of a long file
 * is never held in memory. The bytes are not copied; the caller must not change them.
 */
export function parseWav(bytes: Uint8Array): WavSource {
  if (bytes.byteLength > MAX_WAV_BYTES) throw new WavError('LIMIT_AUDIO_SIZE', 'Audio file is larger than 120 MB');
  if (bytes.byteLength < 12) throw invalid('File is too short for a RIFF header');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw invalid('Not a RIFF WAVE file');
  if (view.getUint32(4, true) !== bytes.byteLength - 8) throw invalid('RIFF size does not match the file size');

  let fmt: { channels: 1 | 2; bitsPerSample: 16 | 24 } | undefined;
  let data: { at: number; size: number } | undefined;
  let at = 12;
  while (at < bytes.byteLength) {
    if (bytes.byteLength - at < 8) throw invalid('Truncated chunk header');
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    // Chunks are word aligned: an odd size is followed by one pad byte.
    const next = body + size + (size % 2);
    if (next > bytes.byteLength) throw invalid('Chunk runs past the end of the file');
    if (id === 'fmt ') {
      if (fmt) throw invalid('More than one fmt chunk');
      fmt = readFormat(view, body, size);
    } else if (id === 'data') {
      if (data) throw invalid('More than one data chunk');
      if (!fmt) throw invalid('data chunk before fmt chunk');
      data = { at: body, size };
    }
    at = next;
  }
  if (!fmt) throw invalid('Missing fmt chunk');
  if (!data) throw invalid('Missing data chunk');

  const { channels, bitsPerSample } = fmt;
  const blockAlign = channels * (bitsPerSample / 8);
  if (data.size % blockAlign !== 0) throw invalid('data size is not a whole number of sample frames');
  const length = data.size / blockAlign;
  if (length > MAX_SOURCE_SAMPLES) throw new WavError('LIMIT_AUDIO_SOURCE', 'Audio is longer than 10 minutes');

  const pcm = bytes.subarray(data.at, data.at + data.size);
  const right = channels === 2 ? bitsPerSample / 8 : 0;
  const sample: (p: number) => number = bitsPerSample === 16
    ? (p) => (((pcm[p]! | (pcm[p + 1]! << 8)) << 16) >> 16) / 32_768
    : (p) => (((pcm[p]! | (pcm[p + 1]! << 8) | (pcm[p + 2]! << 16)) << 8) >> 8) / 8_388_608;

  return Object.freeze({
    channels,
    bitsPerSample,
    length,
    read(start: number, count: number, outLeft: Float64Array, outRight: Float64Array, offset: number): void {
      if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 0 || start + count > length) {
        throw new RangeError(`Read of ${count} samples at ${start} is outside a source of ${length}`);
      }
      for (let i = 0, p = start * blockAlign; i < count; i++, p += blockAlign) {
        outLeft[offset + i] = sample(p);
        outRight[offset + i] = sample(p + right);
      }
    },
  });
}

function readFormat(view: DataView, at: number, size: number): { channels: 1 | 2; bitsPerSample: 16 | 24 } {
  if (size < 16) throw invalid('fmt chunk is too short');
  const formatTag = view.getUint16(at, true);
  const channels = view.getUint16(at + 2, true);
  const sampleRate = view.getUint32(at + 4, true);
  const byteRate = view.getUint32(at + 8, true);
  const blockAlign = view.getUint16(at + 12, true);
  const bitsPerSample = view.getUint16(at + 14, true);
  // cbSize, when present, must describe exactly the rest of the chunk.
  if (size !== 16 && (size < 18 || view.getUint16(at + 16, true) !== size - 18)) throw invalid('fmt extension size is inconsistent');

  if (formatTag === EXTENSIBLE) {
    if (size !== 40) throw invalid('Extensible fmt chunk must be 40 bytes');
    const pcm = view.getUint16(at + 24, true) === PCM && PCM_GUID_TAIL.every((b, i) => view.getUint8(at + 26 + i) === b);
    if (!pcm) throw format('Extensible subformat is not PCM integer');
    if (view.getUint16(at + 18, true) !== bitsPerSample) throw format('Valid bits must equal the container bits');
  } else if (formatTag !== PCM) {
    throw format(`Format tag ${formatTag} is not PCM integer`);
  }
  if (channels !== 1 && channels !== 2) throw format(`${channels} channels; only mono and stereo are allowed`);
  if (sampleRate !== SAMPLE_RATE) throw format(`Sample rate ${sampleRate}; only 48000 Hz is allowed`);
  if (bitsPerSample !== 16 && bitsPerSample !== 24) throw format(`${bitsPerSample} bits; only 16 and 24 are allowed`);
  if (blockAlign !== channels * (bitsPerSample / 8) || byteRate !== sampleRate * blockAlign) throw invalid('Block align or byte rate is inconsistent');
  return { channels, bitsPerSample };
}
