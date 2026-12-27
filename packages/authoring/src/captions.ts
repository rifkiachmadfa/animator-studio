/**
 * Caption segmentation, manual editing and checks. Frames are local to the scene and
 * intervals are half-open. Pure functions: the same input gives the same captions.
 */
import type { Caption } from '@cas/contracts';
import { fontAdvances, parseFont } from '@cas/scene-runtime/font';
import { AuthoringError } from './errors.js';
import type { Transcript } from './transcript.js';

export interface DraftCaption {
  text: string;
  startFrame: number;
  endFrame: number;
  /** True once a person changed or made it. */
  manual: boolean;
}

export interface CaptionDoc {
  schemaVersion: '1.0.0';
  sceneId: string;
  audioSha256: string;
  voStartFrame: number;
  captions: DraftCaption[];
  /** As segmentation produced them; any difference is a manual edit, deletions included. */
  generated: DraftCaption[];
  /** CLI only: `build` uses the captions once this is true. */
  approved?: boolean;
}

export type CaptionStyle = Pick<Caption, 'fontAssetId' | 'fontSize' | 'color' | 'outlineColor' | 'y'>;

export interface CaptionContext {
  fps: number;
  stage: { width: number; height: number };
  style: CaptionStyle;
  /** Width of one line in stage pixels. */
  measure(line: string): number;
  hasGlyph(codePoint: number): boolean;
}

export const SEGMENTATION = Object.freeze({
  /** Preferred lines per caption; manual text may use up to 6. */
  maxLines: 2,
  /** Fraction of the stage width a line may fill. */
  maxLineWidth: 0.86,
  maxChars: 200,
  pauseMs: 600,
  minMs: 1000,
  maxMs: 6000,
  maxCharsPerSecond: 20,
});
export type Segmentation = { [K in keyof typeof SEGMENTATION]: number };

export function captionContext(
  font: Uint8Array,
  style: CaptionStyle,
  fps: number,
  stage: { width: number; height: number },
): CaptionContext {
  const info = parseFont(font);
  let advance: (codePoint: number) => number;
  try {
    advance = fontAdvances(font);
  } catch {
    advance = () => 0.6; // Unreadable metrics: a wide estimate.
  }
  return {
    fps, stage, style,
    measure: (line) => [...line].reduce((sum, c) => sum + advance(c.codePointAt(0)!) * style.fontSize, 0),
    hasGlyph: (codePoint) => info.has(codePoint),
  };
}

/** ADR-005: start rounds down, end rounds up. Integer arithmetic on whole milliseconds. */
export const startFrameOf = (ms: number, fps: number, voStart: number) => voStart + Math.floor((ms * fps) / 1000);
export const endFrameOf = (ms: number, fps: number, voStart: number) => voStart + Math.floor((ms * fps + 999) / 1000);

/** Greedy line filling at word boundaries. A single word wider than a line stays whole. */
export function wrap(text: string, context: CaptionContext, limits: Segmentation = SEGMENTATION): string[] {
  const max = context.stage.width * limits.maxLineWidth;
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && context.measure(`${last} ${word}`) <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

interface Group {
  words: string[];
  startMs: number;
  endMs: number;
}

export function segmentTranscript(
  transcript: Transcript,
  context: CaptionContext,
  voStartFrame: number,
  sceneFrames: number,
  limits: Segmentation = SEGMENTATION,
): DraftCaption[] {
  const fits = (words: string[]) => {
    const text = words.join(' ');
    return text.length <= limits.maxChars && wrap(text, context, limits).length <= limits.maxLines;
  };
  const groups: Group[] = [];
  let open: Group | undefined;
  for (const unit of transcript.units) {
    // A segment has no inner times, so it is never split here.
    if (transcript.level === 'segment') {
      groups.push({ words: [unit.text], startMs: unit.startMs, endMs: unit.endMs });
      continue;
    }
    if (open) {
      const last = open.words[open.words.length - 1]!;
      const long = open.endMs - open.startMs >= limits.minMs;
      const boundary = unit.startMs - open.endMs >= limits.pauseMs
        || (long && /[.!?…]["'”’)]*$/.test(last))
        || (long && /[,;:]$/.test(last) && open.words.join(' ').length > 30)
        || unit.endMs - open.startMs > limits.maxMs
        || !fits([...open.words, unit.text]);
      if (boundary) open = undefined;
    }
    if (open) {
      open.words.push(unit.text);
      open.endMs = unit.endMs;
    } else {
      open = { words: [unit.text], startMs: unit.startMs, endMs: unit.endMs };
      groups.push(open);
    }
  }

  // Merge a too-short group into the one before when that stays readable and crosses no pause.
  const merged: Group[] = [];
  for (const group of groups) {
    const before = merged[merged.length - 1];
    if (transcript.level === 'word' && before && group.endMs - group.startMs < limits.minMs
      && group.startMs - before.endMs < limits.pauseMs && group.endMs - before.startMs <= limits.maxMs && fits([...before.words, ...group.words])) {
      before.words.push(...group.words);
      before.endMs = group.endMs;
    } else merged.push({ ...group, words: [...group.words] });
  }

  const { fps } = context;
  const minFrames = endFrameOf(limits.minMs, fps, 0);
  const captions = merged.map((g): DraftCaption => ({
    text: wrap(g.words.join(' '), context, limits).join('\n'),
    startFrame: startFrameOf(g.startMs, fps, voStartFrame),
    endFrame: endFrameOf(g.endMs, fps, voStartFrame),
    manual: false,
  }));
  captions.forEach((caption, i) => {
    const next = captions[i + 1];
    const room = Math.min(next?.startFrame ?? sceneFrames, sceneFrames);
    // Display time may run into silence; speech times are not changed.
    caption.endFrame = Math.min(Math.max(caption.endFrame, caption.startFrame + minFrames), room);
    // Rounding can leave two captions on one frame; the later one then starts after it.
    if (caption.endFrame <= caption.startFrame) caption.endFrame = caption.startFrame + 1;
    if (next && next.startFrame < caption.endFrame) {
      next.startFrame = caption.endFrame;
      next.endFrame = Math.max(next.endFrame, next.startFrame + 1);
    }
  });
  return captions;
}

export interface CaptionProblem {
  index: number;
  severity: 'error' | 'warning';
  message: string;
}

export function checkCaptions(captions: readonly DraftCaption[], context: CaptionContext, sceneFrames: number): CaptionProblem[] {
  const problems: CaptionProblem[] = [];
  captions.forEach((c, index) => {
    const add = (severity: CaptionProblem['severity'], message: string) => problems.push({ index, severity, message });
    const lines = c.text.split('\n');
    if (!c.text.trim() || c.text.length > 200) add('error', 'Text must be 1 to 200 characters.');
    if (lines.length > 6) add('error', 'At most 6 lines.');
    if (!Number.isInteger(c.startFrame) || !Number.isInteger(c.endFrame) || c.startFrame < 0 || c.endFrame <= c.startFrame) add('error', 'End must be after start.');
    if (c.endFrame > sceneFrames) add('error', `Ends after the scene (${sceneFrames} frames).`);
    const previous = captions[index - 1];
    if (previous && c.startFrame < previous.endFrame) add('error', 'Overlaps the caption before it.');
    const missing = [...c.text].find((ch) => ch !== '\n' && !context.hasGlyph(ch.codePointAt(0)!));
    if (missing) add('error', `The font has no glyph for U+${missing.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}.`);
    if (lines.some((line) => context.measure(line) > context.stage.width)) add('warning', 'A line is wider than the stage. Add a line break.');
    if (context.style.y + lines.length * 1.25 * context.style.fontSize > context.stage.height) add('warning', 'The text runs below the stage.');
    const seconds = (c.endFrame - c.startFrame) / context.fps;
    if (seconds > 0 && seconds * 1000 < SEGMENTATION.minMs) add('warning', 'Shown for under 1 second.');
    else if (seconds > 0 && c.text.length / seconds > SEGMENTATION.maxCharsPerSecond) add('warning', 'May be too fast to read.');
  });
  return problems;
}

export function createCaptionDoc(sceneId: string, audioSha256: string, voStartFrame: number, generated: DraftCaption[] = []): CaptionDoc {
  return { schemaVersion: '1.0.0', sceneId, audioSha256, voStartFrame, captions: structuredClone(generated), generated };
}

export const hasManualEdits = (doc: CaptionDoc) => JSON.stringify(doc.captions) !== JSON.stringify(doc.generated);

/** A new segmentation or transcription. Manual work is replaced only when asked for explicitly. */
export function regenerate(previous: CaptionDoc | undefined, next: CaptionDoc, replaceManual = false): CaptionDoc {
  if (previous && hasManualEdits(previous) && !replaceManual) {
    throw new AuthoringError('MANUAL_EDITS', 'These captions were edited by hand. Confirm that they may be replaced.');
  }
  return next;
}

const withCaptions = (doc: CaptionDoc, captions: DraftCaption[]): CaptionDoc => ({ ...doc, captions, approved: false });

export function editCaption(doc: CaptionDoc, index: number, change: Partial<Omit<DraftCaption, 'manual'>>): CaptionDoc {
  return withCaptions(doc, doc.captions.map((c, i) => (i === index ? { ...c, ...change, manual: true } : c)));
}

export function addCaption(doc: CaptionDoc, fps: number): CaptionDoc {
  const startFrame = doc.captions[doc.captions.length - 1]?.endFrame ?? doc.voStartFrame;
  return withCaptions(doc, [...doc.captions, { text: 'Teks', startFrame, endFrame: startFrame + fps, manual: true }]);
}

export const deleteCaption = (doc: CaptionDoc, index: number) => withCaptions(doc, doc.captions.filter((_, i) => i !== index));

export function mergeCaptions(doc: CaptionDoc, index: number, context: CaptionContext): CaptionDoc {
  const a = doc.captions[index];
  const b = doc.captions[index + 1];
  if (!a || !b) return doc;
  const merged = { text: wrap(`${a.text} ${b.text}`, context).join('\n'), startFrame: a.startFrame, endFrame: b.endFrame, manual: true };
  return withCaptions(doc, [...doc.captions.slice(0, index), merged, ...doc.captions.slice(index + 2)]);
}

/** Splits at the word boundary nearest `cursor`. The time is the user's: by default the middle. */
export function splitCaption(doc: CaptionDoc, index: number, cursor: number, context: CaptionContext, atFrame?: number): CaptionDoc {
  const caption = doc.captions[index];
  if (!caption) return doc;
  const boundaries = [...caption.text.matchAll(/\s+/g)].map((m) => m.index);
  const at = boundaries.sort((a, b) => Math.abs(a - cursor) - Math.abs(b - cursor))[0];
  const frame = atFrame ?? Math.floor((caption.startFrame + caption.endFrame) / 2);
  if (at === undefined || frame <= caption.startFrame || frame >= caption.endFrame) return doc;
  const part = (text: string, startFrame: number, endFrame: number) => ({ text: wrap(text, context).join('\n'), startFrame, endFrame, manual: true });
  return withCaptions(doc, [
    ...doc.captions.slice(0, index),
    part(caption.text.slice(0, at), caption.startFrame, frame),
    part(caption.text.slice(at), frame, caption.endFrame),
    ...doc.captions.slice(index + 1),
  ]);
}

/** Strict reading of a captions file edited by hand. */
export function checkCaptionDoc(value: unknown): CaptionDoc {
  const d = value as Partial<CaptionDoc> | null;
  const list = (v: unknown) => Array.isArray(v) && v.length <= 200 && v.every((c: Partial<DraftCaption> | null) =>
    typeof c?.text === 'string' && Number.isInteger(c.startFrame) && Number.isInteger(c.endFrame) && typeof c.manual === 'boolean');
  if (d?.schemaVersion !== '1.0.0' || typeof d.sceneId !== 'string' || typeof d.audioSha256 !== 'string'
    || !Number.isInteger(d.voStartFrame) || !list(d.captions) || !list(d.generated)) {
    throw new AuthoringError('CAPTIONS_INVALID', 'The captions file is not in the expected form');
  }
  return d as CaptionDoc;
}
