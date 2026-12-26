/**
 * Deterministic mixer (PACKAGE_SPEC section 11). Static gain only: no ducking, limiting
 * or loudness normalization. Any split of the timeline into ranges gives the same samples.
 */
import { checkCueSource, findPolyphonyExcess, MAX_PACKAGE_CUES, samplesPerFrame, type AudioCue } from './rules.js';
import type { AudioTimeline } from './timeline.js';
import type { SampleSource } from './wav.js';

export type MixErrorCode =
  | 'TIMING_OUT_OF_RANGE' | 'TIMING_AUDIO_FADE' | 'TIMING_AUDIO_TRIM' | 'TIMING_AUDIO_SOURCE_SHORT'
  | 'SCHEMA_AUDIO_CUE' | 'REF_ASSET_MISSING' | 'REF_DUPLICATE_ID'
  | 'LIMIT_AUDIO_POLYPHONY' | 'LIMIT_AUDIO_CUES' | 'LIMIT_DURATION';

export class MixError extends Error {
  override readonly name = 'MixError';
  constructor(readonly code: MixErrorCode, message: string, readonly cueId?: string) {
    super(cueId === undefined ? message : `Cue "${cueId}": ${message}`);
  }
}

export interface MixChunk {
  /** Global index of the first sample. */
  start: number;
  left: Float64Array;
  right: Float64Array;
  /** Sample frames in this chunk where either channel was clipped. */
  clippedSamples: number;
}

export interface Mixer {
  readonly sampleRate: 48_000;
  /** `T * spf`. */
  readonly totalSamples: number;
  /** Mixes `[start, start + count)`. */
  mix(start: number, count: number): MixChunk;
  /** The whole timeline in order, in chunks of at most `size` samples. */
  chunks(size?: number): Generator<MixChunk, void, undefined>;
}

interface Voice {
  source: SampleSource;
  /** First global sample. */
  begin: number;
  /** Length in samples (`N`). */
  length: number;
  /** Trim in samples (`a`). */
  trim: number;
  loop: boolean;
  gain: number;
  fadeIn: number;
  fadeOut: number;
}

const DEFAULT_CHUNK = 48_000;
const isFrames = (value: number, min: number) => Number.isInteger(value) && value >= min;

function prepare(cue: AudioCue, totalFrames: number, spf: number, source: (assetId: string) => SampleSource | undefined): Voice {
  const fail = (code: MixErrorCode, message: string) => new MixError(code, message, cue.id);
  const { startFrame, durationFrames, trimStartFrames = 0, fadeInFrames = 0, fadeOutFrames = 0, gainDb = 0 } = cue;
  if (!isFrames(startFrame, 0) || !isFrames(durationFrames, 1) || !isFrames(trimStartFrames, 0) || !isFrames(fadeInFrames, 0) || !isFrames(fadeOutFrames, 0)) {
    throw fail('SCHEMA_AUDIO_CUE', 'Frame values must be whole numbers in range');
  }
  if (!(gainDb >= -60 && gainDb <= 12)) throw fail('SCHEMA_AUDIO_CUE', 'gainDb must be from -60 to 12');
  if (startFrame + durationFrames > totalFrames) throw fail('TIMING_OUT_OF_RANGE', 'Cue ends after the timeline');
  if (fadeInFrames + fadeOutFrames > durationFrames) throw fail('TIMING_AUDIO_FADE', 'Fades are longer than the cue');
  const found = source(cue.assetId);
  if (!found) throw fail('REF_ASSET_MISSING', `No audio for asset "${cue.assetId}"`);
  const problem = checkCueSource(cue, found.length, spf);
  if (problem) throw fail(problem.code, problem.message);
  return {
    source: found,
    begin: startFrame * spf,
    length: durationFrames * spf,
    trim: trimStartFrames * spf,
    loop: cue.loop ?? false,
    gain: 10 ** (gainDb / 20),
    fadeIn: fadeInFrames * spf,
    fadeOut: fadeOutFrames * spf,
  };
}

/** `g(n)` of the specification. */
function gainAt({ gain, fadeIn, fadeOut, length }: Voice, n: number): number {
  const rise = n < fadeIn ? n / fadeIn : 1;
  const fall = n >= length - fadeOut ? (length - 1 - n) / fadeOut : 1;
  return gain * rise * fall;
}

/** Checks every cue before any sample is produced; throws MixError. */
export function createMixer(timeline: AudioTimeline, source: (assetId: string) => SampleSource | undefined): Mixer {
  const spf = samplesPerFrame(timeline.fps);
  const { totalFrames } = timeline;
  if (!isFrames(totalFrames, 1) || totalFrames > 600 * timeline.fps) throw new MixError('LIMIT_DURATION', 'Timeline must be 1 frame to 10 minutes');
  if (timeline.cues.length > MAX_PACKAGE_CUES) throw new MixError('LIMIT_AUDIO_CUES', `More than ${MAX_PACKAGE_CUES} audio cues`);

  // Summation order is part of the contract: ascending id, by code unit, independent of locale.
  const cues = timeline.cues.map((c) => c.cue).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  cues.forEach((cue, i) => {
    if (cues[i - 1]?.id === cue.id) throw new MixError('REF_DUPLICATE_ID', 'Duplicate audio cue id', cue.id);
  });
  const voices = cues.map((cue) => prepare(cue, totalFrames, spf, source));
  const excess = findPolyphonyExcess(cues);
  if (excess >= 0) throw new MixError('LIMIT_AUDIO_POLYPHONY', 'More than 16 cues sound at once', cues[excess]!.id);

  const totalSamples = totalFrames * spf;

  function mix(start: number, count: number): MixChunk {
    if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 0 || start + count > totalSamples) {
      throw new RangeError(`Range of ${count} samples at ${start} is outside a mix of ${totalSamples}`);
    }
    const left = new Float64Array(count);
    const right = new Float64Array(count);
    const scratchLeft = new Float64Array(count);
    const scratchRight = new Float64Array(count);

    for (const voice of voices) {
      const from = Math.max(start, voice.begin);
      const to = Math.min(start + count, voice.begin + voice.length);
      const region = voice.source.length - voice.trim;
      let at = from;
      while (at < to) {
        const n = at - voice.begin;
        const index = voice.trim + (voice.loop ? n % region : n);
        // Past the end of a source without loop there is only padding, which adds nothing.
        const run = Math.min(to - at, voice.source.length - index);
        if (run <= 0) break;
        voice.source.read(index, run, scratchLeft, scratchRight, 0);
        const out = at - start;
        for (let i = 0; i < run; i++) {
          const g = gainAt(voice, n + i);
          left[out + i]! += scratchLeft[i]! * g;
          right[out + i]! += scratchRight[i]! * g;
        }
        at += run;
      }
    }

    let clippedSamples = 0;
    for (let i = 0; i < count; i++) {
      const l = left[i]!;
      const r = right[i]!;
      if (l > 1 || l < -1 || r > 1 || r < -1) {
        clippedSamples++;
        left[i] = Math.max(-1, Math.min(1, l));
        right[i] = Math.max(-1, Math.min(1, r));
      }
    }
    return { start, left, right, clippedSamples };
  }

  return Object.freeze({
    sampleRate: 48_000,
    totalSamples,
    mix,
    *chunks(size = DEFAULT_CHUNK) {
      if (!isFrames(size, 1)) throw new RangeError('Chunk size must be a positive integer');
      for (let start = 0; start < totalSamples; start += size) yield mix(start, Math.min(size, totalSamples - start));
    },
  });
}
