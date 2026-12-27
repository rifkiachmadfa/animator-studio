/** Voice-over analysis. Reports only: audio is never trimmed or changed. */
import { MAX_WAV_BYTES, parseWav, SAMPLE_RATE, samplesPerFrame, WavError, type WavSource } from '@cas/audio';
import { AuthoringError } from './errors.js';

/** A sample frame is silent when both channels are at or below this peak level. */
export const SILENCE_THRESHOLD_DB = -50;
/** Shorter quiet stretches are normal speech and are not listed. */
export const MIN_SILENCE_SAMPLES = SAMPLE_RATE / 5;

/** Half-open, in samples. */
export interface SampleRange {
  start: number;
  end: number;
}

export interface VoiceOverAnalysis {
  channels: 1 | 2;
  bitsPerSample: 16 | 24;
  /** `L`: sample frames at 48 kHz. */
  samples: number;
  seconds: number;
  /** `ceil(L / spf)`: the whole file, including any silence. */
  frames: number;
  /** Stretches of at least 200 ms. */
  silences: SampleRange[];
  /** First to last audible sample, or null if the file is silent. Information only. */
  audible: SampleRange | null;
}

export function analyzeVoiceOver(bytes: Uint8Array, fps: number): VoiceOverAnalysis {
  let source: WavSource;
  try {
    source = parseWav(bytes);
  } catch (e) {
    if (!(e instanceof WavError)) throw e;
    throw new AuthoringError('VO_INVALID', `${e.code}: ${e.message}. Only 48000 Hz PCM WAV, 16 or 24 bit, mono or stereo, up to ${MAX_WAV_BYTES / 1_048_576} MB and 10 minutes is accepted. Nothing is converted.`);
  }
  const { length } = source;
  if (length === 0) throw new AuthoringError('VO_EMPTY', 'The WAV file has no audio samples');

  const spf = samplesPerFrame(fps);
  const threshold = 10 ** (SILENCE_THRESHOLD_DB / 20);
  const silences: SampleRange[] = [];
  let first = -1;
  let last = -1;
  let quietFrom = 0;
  const close = (end: number) => {
    if (end - quietFrom >= MIN_SILENCE_SAMPLES) silences.push({ start: quietFrom, end });
  };

  const left = new Float64Array(SAMPLE_RATE);
  const right = new Float64Array(SAMPLE_RATE);
  for (let at = 0; at < length; at += SAMPLE_RATE) {
    const count = Math.min(SAMPLE_RATE, length - at);
    source.read(at, count, left, right, 0);
    for (let i = 0; i < count; i++) {
      if (Math.abs(left[i]!) <= threshold && Math.abs(right[i]!) <= threshold) continue;
      const index = at + i;
      close(index);
      if (first < 0) first = index;
      last = index;
      quietFrom = index + 1;
    }
  }
  close(length);

  return {
    channels: source.channels,
    bitsPerSample: source.bitsPerSample,
    samples: length,
    seconds: length / SAMPLE_RATE,
    frames: Math.floor((length + spf - 1) / spf),
    silences,
    audible: first < 0 ? null : { start: first, end: last + 1 },
  };
}
