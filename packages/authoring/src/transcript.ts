/** Provider-neutral transcript. Times are whole milliseconds from the start of the recording. */
import { AuthoringError } from './errors.js';

export type Language = 'id' | 'en' | 'auto';

export interface TimedText {
  text: string;
  startMs: number;
  endMs: number;
  /** 0 to 1, only if the provider gives one. */
  confidence?: number;
}

export interface Transcript {
  schemaVersion: '1.0.0';
  /** `segment` results are never presented as word times. */
  level: 'word' | 'segment';
  /** `estimated`: the provider derives or interpolates times; they need review. */
  timing: 'estimated' | 'provider';
  provider: string;
  model: string;
  requestedLanguage: Language;
  /** What was detected or used, if the provider says. */
  language?: string;
  /** Hash of the recording this belongs to. */
  audioSha256: string;
  units: TimedText[];
  warnings: string[];
}

/** Providers round the last end up; more than this past the audio is a wrong result. */
export const END_TOLERANCE_MS = 200;

const invalid = (message: string) => new AuthoringError('TRANSCRIPT_INVALID', message);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= 2000;

/**
 * Checks untrusted transcript data and applies the timing rules:
 * - non-integer, negative, out of order, or starting at or past the end: rejected;
 * - an end up to 200 ms past the audio is clamped;
 * - a unit with no length, or overlapping the one before, is merged with its neighbour.
 *   The merged span is the union of real times; no time is ever invented.
 */
export function checkTranscript(value: unknown, durationMs: number): Transcript {
  const t = value as Partial<Transcript> | null;
  if (typeof t !== 'object' || t === null) throw invalid('The transcript is not an object');
  const { level, timing, provider, model, requestedLanguage, language, audioSha256, units, warnings = [] } = t;
  if (t.schemaVersion !== '1.0.0') throw invalid('Unsupported transcript schemaVersion');
  if ((level !== 'word' && level !== 'segment') || (timing !== 'estimated' && timing !== 'provider')) throw invalid('Unknown transcript level or timing');
  if (!isText(provider) || !provider || !isText(model) || !model) throw invalid('provider and model are required');
  if (requestedLanguage !== 'id' && requestedLanguage !== 'en' && requestedLanguage !== 'auto') throw invalid('Unknown requested language');
  if (language !== undefined && !isText(language)) throw invalid('language must be text');
  if (!isText(audioSha256) || !/^[0-9a-f]{64}$/.test(audioSha256)) throw invalid('audioSha256 is required');
  if (!Array.isArray(units) || units.length > 20_000) throw invalid('units must be a list of at most 20000 entries');
  if (!Array.isArray(warnings) || !warnings.every(isText)) throw invalid('warnings must be text');

  const result: TimedText[] = [];
  let merged = 0;
  let previousStart = 0;
  let carried: TimedText | undefined;
  units.forEach((unit: Partial<TimedText> | null, i) => {
    const where = `Entry ${i + 1}`;
    const { text, startMs, endMs, confidence } = unit ?? {};
    if (!isText(text) || typeof startMs !== 'number' || typeof endMs !== 'number' || !Number.isInteger(startMs) || !Number.isInteger(endMs)) {
      throw invalid(`${where} needs text and whole-millisecond times`);
    }
    if (confidence !== undefined && !(typeof confidence === 'number' && confidence >= 0 && confidence <= 1)) throw invalid(`${where} has a confidence outside 0 to 1`);
    if (startMs < 0 || endMs < startMs) throw invalid(`${where} has times that run backwards`);
    if (startMs < previousStart) throw invalid(`${where} is out of time order`);
    if (startMs >= durationMs || endMs > durationMs + END_TOLERANCE_MS) throw invalid(`${where} is outside the recording`);
    previousStart = startMs;
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;

    let next: TimedText = { text: clean, startMs, endMs: Math.min(endMs, durationMs), ...(confidence === undefined ? {} : { confidence }) };
    if (carried) {
      next = join(carried, next);
      carried = undefined;
      merged++;
    }
    const last = result[result.length - 1];
    if (last && next.startMs < last.endMs) {
      result[result.length - 1] = join(last, next);
      merged++;
    } else if (next.endMs === next.startMs) carried = next;
    else result.push(next);
  });
  if (carried) {
    const last = result.pop();
    if (!last) throw invalid('No entry has a usable duration');
    result.push(join(last, carried));
    merged++;
  }
  if (result.length === 0) throw invalid('No speech was found');

  return {
    schemaVersion: '1.0.0', level, timing, provider, model, requestedLanguage,
    ...(language === undefined ? {} : { language }),
    audioSha256, units: result,
    warnings: merged > 0 ? [...warnings, `${merged} entries with no length or overlapping times were merged with a neighbour.`] : [...warnings],
  };
}

function join(a: TimedText, b: TimedText): TimedText {
  const confidence = a.confidence === undefined || b.confidence === undefined ? undefined : Math.min(a.confidence, b.confidence);
  return {
    text: `${a.text} ${b.text}`,
    startMs: Math.min(a.startMs, b.startMs),
    endMs: Math.max(a.endMs, b.endMs),
    ...(confidence === undefined ? {} : { confidence }),
  };
}
