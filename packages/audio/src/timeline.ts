/** Places all cues of a package on the global timeline (PACKAGE_SPEC sections 3 and 11). */
import type { AudioCue } from './rules.js';

export interface TimelineInput {
  manifest: { fps: number; audio?: readonly AudioCue[] };
  /** In manifest order. */
  scenes: readonly { durationFrames: number; audio: readonly AudioCue[] }[];
}

export interface PlacedCue {
  /** A copy of the cue with `startFrame` on the global timeline. */
  cue: AudioCue;
  /** Where it was declared: `scene` is null for manifest cues. */
  origin: { scene: number | null; index: number };
}

export interface AudioTimeline {
  fps: number;
  totalFrames: number;
  cues: PlacedCue[];
}

export function buildTimeline({ manifest, scenes }: TimelineInput): AudioTimeline {
  const cues: PlacedCue[] = (manifest.audio ?? []).map((cue, index) => ({ cue: { ...cue }, origin: { scene: null, index } }));
  let offset = 0;
  scenes.forEach((scene, s) => {
    scene.audio.forEach((cue, index) => cues.push({ cue: { ...cue, startFrame: offset + cue.startFrame }, origin: { scene: s, index } }));
    offset += scene.durationFrames;
  });
  return { fps: manifest.fps, totalFrames: offset, cues };
}
