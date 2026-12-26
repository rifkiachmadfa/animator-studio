/** Cue rules of PACKAGE_SPEC sections 11 and 15, shared by the validator and the mixer. */
import { SAMPLE_RATE } from './wav.js';

export const MAX_SOUNDING_CUES = 16;
export const MAX_PACKAGE_CUES = 500;

/** Structural subset of a package audio cue. */
export interface AudioCue {
  id: string;
  assetId: string;
  startFrame: number;
  durationFrames: number;
  trimStartFrames?: number;
  gainDb?: number;
  fadeInFrames?: number;
  fadeOutFrames?: number;
  loop?: boolean;
}

/** Samples per frame. */
export function samplesPerFrame(fps: number): number {
  if (fps !== 24 && fps !== 25 && fps !== 30 && fps !== 60) throw new RangeError(`Unsupported fps ${fps}`);
  return SAMPLE_RATE / fps;
}

export interface SourceProblem {
  code: 'TIMING_AUDIO_TRIM' | 'TIMING_AUDIO_SOURCE_SHORT';
  message: string;
}

/** Whether a source of `length` samples is long enough for the cue. */
export function checkCueSource(cue: AudioCue, length: number, spf: number): SourceProblem | undefined {
  const a = (cue.trimStartFrames ?? 0) * spf;
  if (a >= length) return { code: 'TIMING_AUDIO_TRIM', message: `Trim starts at sample ${a}; the source has ${length}` };
  if (cue.loop) return undefined;
  // Only the last partial frame of the source may be padded with zeros.
  if (a + cue.durationFrames * spf > Math.ceil(length / spf) * spf) {
    return { code: 'TIMING_AUDIO_SOURCE_SHORT', message: 'Source is too short for a cue without loop' };
  }
  return undefined;
}

/**
 * Index of the first interval (by start) that makes more than 16 sound at once, or -1.
 * Intervals are half-open, so touching intervals do not overlap.
 */
export function findPolyphonyExcess(intervals: readonly { startFrame: number; durationFrames: number }[]): number {
  const events = intervals.flatMap((c, index) => [
    { frame: c.startFrame, delta: 1, index },
    { frame: c.startFrame + c.durationFrames, delta: -1, index },
  ]);
  events.sort((a, b) => a.frame - b.frame || a.delta - b.delta || a.index - b.index);
  let sounding = 0;
  for (const event of events) {
    sounding += event.delta;
    if (sounding > MAX_SOUNDING_CUES) return event.index;
  }
  return -1;
}
