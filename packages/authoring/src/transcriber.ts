/** The only way a transcription is started. Enforces per-run consent for anything that leaves the machine. */
import { parseWav, SAMPLE_RATE } from '@cas/audio';
import { AuthoringError } from './errors.js';
import { sha256 } from './hash.js';
import { checkTranscript, type Language, type Transcript } from './transcript.js';

export interface TranscriptionRequest {
  /** The voice-over file as ingested. */
  audio: Uint8Array;
  sampleRate: 48_000;
  channels: 1 | 2;
  language: Language;
  signal?: AbortSignal;
}

export type TranscriberResult = Pick<Transcript, 'level' | 'timing' | 'model' | 'units'> & { language?: string; warnings?: string[] };

export interface Transcriber {
  readonly id: string;
  readonly location: 'local' | 'cloud';
  /** For `cloud`: who receives the audio, as shown to the user. */
  readonly recipient?: string;
  availability(): Promise<{ available: true } | { available: false; reason: string }>;
  transcribe(request: TranscriptionRequest): Promise<TranscriberResult>;
}

/** Given by the user for one run, one provider and one file. Never stored. */
export interface CloudConsent {
  provider: string;
  audioSha256: string;
}

export async function runTranscription(
  transcriber: Transcriber,
  audio: Uint8Array,
  language: Language,
  options: { consent?: CloudConsent; signal?: AbortSignal } = {},
): Promise<Transcript> {
  const wav = parseWav(audio);
  const audioSha256 = await sha256(audio);
  const { consent, signal } = options;
  if (transcriber.location === 'cloud' && (consent?.provider !== transcriber.id || consent.audioSha256 !== audioSha256)) {
    throw new AuthoringError('CONSENT_REQUIRED', `Sending this recording to ${transcriber.recipient ?? transcriber.id} needs your consent for this run`);
  }
  const availability = await transcriber.availability();
  if (!availability.available) throw new AuthoringError('TRANSCRIBER_UNAVAILABLE', availability.reason);

  let result: TranscriberResult;
  try {
    result = await transcriber.transcribe({ audio, sampleRate: SAMPLE_RATE as 48_000, channels: wav.channels, language, ...(signal ? { signal } : {}) });
  } catch (error) {
    if (error instanceof AuthoringError) throw error;
    // No fallback to another provider: the caller decides what happens next.
    throw new AuthoringError('TRANSCRIPTION_FAILED', error instanceof Error ? error.message : String(error));
  }
  return checkTranscript(
    { ...result, schemaVersion: '1.0.0', provider: transcriber.id, requestedLanguage: language, audioSha256 },
    Math.ceil((wav.length * 1000) / SAMPLE_RATE),
  );
}

/** For tests and development only: returns fixed data and recognises nothing. */
export function createMockTranscriber(result: TranscriberResult, location: 'local' | 'cloud' = 'local'): Transcriber {
  return {
    id: 'mock',
    location,
    ...(location === 'cloud' ? { recipient: 'mock cloud' } : {}),
    availability: async () => ({ available: true }),
    transcribe: async () => structuredClone(result),
  };
}
