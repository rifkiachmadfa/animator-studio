/**
 * Local whisper.cpp adapter. Runs a `whisper-cli` the user installed, with a model the user
 * downloaded. No shell, no network, no download. Written against whisper.cpp c331e9c
 * (examples/cli); NOT yet run against a real binary and model.
 */
import { execFile } from 'node:child_process';
import { access, constants, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { AuthoringError, type TimedText, type Transcriber } from '@cas/authoring';

const run = promisify(execFile);

interface WhisperJson {
  model?: { multilingual?: boolean };
  params?: { translate?: boolean };
  result?: { language?: string };
  transcription?: { text: string; offsets: { from: number; to: number }; tokens?: { text: string; p: number }[] }[];
}

export function createWhisperCppTranscriber(paths: { binary?: string | undefined; model?: string | undefined }): Transcriber {
  const { binary, model } = paths;
  return {
    id: 'whisper.cpp',
    location: 'local',
    async availability() {
      if (!binary || !model) return { available: false, reason: 'Set --whisper <whisper-cli> and --model <ggml file>, or CAS_WHISPER_CLI and CAS_WHISPER_MODEL.' };
      try {
        await access(binary, constants.X_OK);
        await access(model, constants.R_OK);
        return { available: true };
      } catch {
        return { available: false, reason: `Cannot run "${binary}" or read "${model}".` };
      }
    },
    async transcribe({ audio, language, signal }) {
      const folder = await mkdtemp(join(tmpdir(), 'cas-whisper-'));
      try {
        const input = join(folder, 'voice.wav');
        const output = join(folder, 'result');
        await writeFile(input, audio, { mode: 0o600 });
        // -ml 1 -sow: one word per segment. -ojf adds token probabilities. whisper resamples its own copy.
        await run(binary!, ['-m', model!, '-f', input, '-l', language, '-ml', '1', '-sow', '-ojf', '-of', output, '-np'], {
          maxBuffer: 16 * 1_048_576, timeout: 30 * 60_000, ...(signal ? { signal } : {}),
        });
        const json = JSON.parse(await readFile(`${output}.json`, 'utf8')) as WhisperJson;
        if (json.params?.translate) throw new AuthoringError('TRANSCRIPTION_FAILED', 'The engine translated; CAS keeps the spoken language');
        // An English-only model silently switches to English.
        if (language !== 'en' && !json.model?.multilingual) throw new AuthoringError('TRANSCRIPTION_FAILED', 'This model is English only. Use a multilingual model.');
        const units: TimedText[] = (json.transcription ?? []).map((segment) => {
          const tokens = segment.tokens?.filter((t) => !t.text.startsWith('[_')) ?? [];
          return {
            text: segment.text,
            startMs: segment.offsets.from,
            endMs: segment.offsets.to,
            ...(tokens.length ? { confidence: Math.max(0, Math.min(1, ...tokens.map((t) => t.p))) } : {}),
          };
        });
        const detected = json.result?.language;
        return {
          level: 'word',
          timing: 'estimated',
          model: basename(model!),
          units,
          ...(detected ? { language: detected } : {}),
          warnings: ['whisper.cpp word times are experimental estimates, partly interpolated. Check them against the audio.'],
        };
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
  };
}
