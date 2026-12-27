/** `transcribe` and `captions` commands. transcripts/ is never edited by hand; captions/ is. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  analyzeVoiceOver, checkCaptionDoc, checkCaptions, checkTranscript, createCaptionDoc, packageCaptionContext,
  regenerate, runTranscription, segmentTranscript, sha256, AuthoringError,
  type BuildInput, type CaptionDoc, type DraftCaption, type Language,
} from '@cas/authoring';
import { createWhisperCppTranscriber } from './whisper.js';

async function optionalJson(path: string): Promise<unknown> {
  const text = await readFile(path, 'utf8').catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return undefined;
    throw e;
  });
  return text === undefined ? undefined : JSON.parse(text);
}

async function writeJson(folder: string, name: string, value: unknown): Promise<string> {
  await mkdir(folder, { recursive: true });
  const path = join(folder, name);
  await writeFile(`${path}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  await rename(`${path}.tmp`, path);
  return path;
}

function recording(input: BuildInput, sceneId: string) {
  const voice = input.voiceOvers.get(sceneId);
  if (!voice) throw new Error(`cas.project.json has no voice-over for "${sceneId}"`);
  return voice;
}

export async function transcribe(root: string, input: BuildInput, sceneId: string, options: { language: Language; binary?: string | undefined; model?: string | undefined }): Promise<void> {
  const transcriber = createWhisperCppTranscriber(options);
  const transcript = await runTranscription(transcriber, recording(input, sceneId).bytes, options.language);
  // A failure above leaves the previous transcript in place.
  console.log(`Written: ${await writeJson(join(root, 'transcripts'), `${sceneId}.json`, transcript)}`);
}

export async function makeCaptions(root: string, input: BuildInput, sceneId: string, replaceManual: boolean): Promise<void> {
  const voice = recording(input, sceneId);
  const voStart = voice.startFrame ?? 0;
  const hash = await sha256(voice.bytes);
  const context = packageCaptionContext(input.base, sceneId);
  const durationMs = Math.ceil(analyzeVoiceOver(voice.bytes, context.fps).samples / 48);
  const stored = await optionalJson(join(root, 'transcripts', `${sceneId}.json`));
  if (!stored) throw new Error('Run `transcribe` first, or place a transcript in transcripts/');
  const transcript = checkTranscript(stored, durationMs);
  if (transcript.audioSha256 !== hash) throw new Error('The transcript belongs to a different recording');

  const manifest = JSON.parse(new TextDecoder().decode(input.base.get('manifest.json'))) as { scenes: { id: string; path: string }[] };
  const path = manifest.scenes.find((s) => s.id === sceneId)!.path;
  const base = (JSON.parse(new TextDecoder().decode(input.base.get(path))) as { durationFrames: number }).durationFrames;
  const duration = Math.max(base, voStart + analyzeVoiceOver(voice.bytes, context.fps).frames);

  const previous = await optionalJson(join(root, 'captions', `${sceneId}.json`));
  const next = createCaptionDoc(sceneId, hash, voStart, segmentTranscript(transcript, context, voStart, duration));
  const doc = regenerate(previous === undefined ? undefined : checkCaptionDoc(previous), next, replaceManual);
  console.log(`Written: ${await writeJson(join(root, 'captions'), `${sceneId}.json`, { ...doc, approved: false })}`);
  for (const p of checkCaptions(doc.captions, context, duration)) console.log(`  caption ${p.index + 1} ${p.severity}: ${p.message}`);
  console.log('Review the file, then set "approved": true to include it in the next build.');
}

/** Approved caption files, each checked against the recording it was made from. */
export async function approvedCaptions(root: string, input: BuildInput): Promise<Map<string, DraftCaption[]>> {
  const result = new Map<string, DraftCaption[]>();
  for (const [sceneId, voice] of input.voiceOvers) {
    // Unknown scene ids are reported by the build; never turn one into a path.
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(sceneId)) continue;
    const stored = await optionalJson(join(root, 'captions', `${sceneId}.json`));
    if (stored === undefined) continue;
    const doc: CaptionDoc = checkCaptionDoc(stored);
    if (doc.approved !== true) {
      console.error(`Note: captions/${sceneId}.json is not approved and is left out.`);
      continue;
    }
    if (doc.audioSha256 !== (await sha256(voice.bytes)) || doc.voStartFrame !== (voice.startFrame ?? 0)) {
      throw new AuthoringError('CAPTIONS_INVALID', `captions/${sceneId}.json was made for a different recording or start frame`);
    }
    result.set(sceneId, doc.captions);
  }
  return result;
}
