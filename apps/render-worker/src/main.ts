#!/usr/bin/env node
/**
 * One render attempt, started by the API over IPC (apps/api/src/render/protocol.ts).
 * Output: video.mp4, frames.json (frame hashes) and render.json (render manifest).
 * PNG frames and PCM are temporary and removed once the video is valid.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FromWorker, RenderStage, ToWorker } from '@cas/api/protocol';
import { readZip } from '@cas/api/zip';
import { loadPackage, PackageLoadError } from '@cas/scene-runtime';
import { writeMix } from './audio.js';
import { openRenderer } from './browser.js';
import { encode } from './encode.js';
import { JobError } from './errors.js';
import { findTools, killTools } from './ffmpeg.js';
import { validateOutput } from './validate.js';

const HEARTBEAT_MS = 3_000;
/** Without any step finishing for this long, the heartbeat stops and the API kills the worker. */
const STALL_MS = 60_000;
const PROGRESS_MS = 500;

type Start = Extract<ToWorker, { type: 'start' }>;

let lastActivity = Date.now();
let stop: (() => Promise<void>) | undefined;

const send = (message: FromWorker) =>
  new Promise<void>((resolve) => (process.connected ? process.send!(message, () => resolve()) : resolve()));

let reported = { stage: 'prepare' as RenderStage, at: 0 };

/** Marks the worker as alive and reports progress, at most twice a second within a stage. */
async function progress(stage: RenderStage, frame: number, force = false): Promise<void> {
  lastActivity = Date.now();
  if (!force && stage === reported.stage && lastActivity - reported.at < PROGRESS_MS) return;
  reported = { stage, at: lastActivity };
  await send({ type: 'progress', stage, frame });
}

async function exit(): Promise<never> {
  killTools();
  await stop?.().catch(() => {});
  process.exit(0);
}

async function render({ packageFile, outputDir, totalFrames }: Start): Promise<string[]> {
  const tools = await findTools();
  const zip = await readFile(packageFile);
  const { files } = await readZip(zip).catch((e: Error) => {
    throw new JobError('PACKAGE_INVALID', e.message);
  });
  const pkg = await loadPackage(files).catch((e: Error) => {
    if (e instanceof PackageLoadError) throw new JobError('PACKAGE_INVALID', e.message);
    throw e;
  });
  lastActivity = Date.now();

  const renderer = await openRenderer(files).catch((e: Error) => {
    if (e.message.includes("Executable doesn't exist")) {
      throw new JobError('BROWSER_NOT_INSTALLED', 'Run: pnpm --filter @cas/render-worker install-browser');
    }
    if (e.message.includes('PackageLoadError')) throw new JobError('PACKAGE_INVALID', e.message);
    throw e;
  });
  stop = renderer.close;
  if (renderer.totalFrames !== totalFrames) {
    throw new JobError('FRAME_COUNT_MISMATCH', `Package has ${renderer.totalFrames} frames, the job expects ${totalFrames}`);
  }

  const directory = join(outputDir, 'frames');
  await mkdir(directory);
  const frameFile = (n: number) => join(directory, `${String(n).padStart(6, '0')}.png`);
  const hashes: string[] = [];
  for (let n = 0; n < totalFrames; n++) {
    const png = await renderer.frame(n);
    await writeFile(frameFile(n), png);
    hashes.push(createHash('sha256').update(png).digest('hex'));
    await progress('frames', n + 1, n === totalFrames - 1);
  }

  const { fps, width, height, chromium } = renderer;
  await writeFile(join(outputDir, 'frames.json'), `${JSON.stringify({ fps, width, height, totalFrames, chromium, sha256: hashes }, null, 2)}\n`);
  await renderer.close();
  stop = undefined;

  await progress('audio', 0);
  const pcmFile = join(outputDir, 'audio.f32le');
  const audio = await writeMix(pkg, pcmFile, (n) => progress('audio', n));

  await progress('encode', 0);
  const profile = pkg.renderProfile;
  const partial = join(outputDir, 'video.partial.mp4');
  await encode(tools, {
    profile, totalFrames, frameFile,
    audioFile: audio ? pcmFile : null,
    outputFile: partial,
    onFrame: (n) => void progress('encode', n),
  });

  await progress('validate', 0);
  const info = await validateOutput(tools, partial, { profile, totalFrames, samples: audio?.samples ?? null },
    () => (lastActivity = Date.now()));
  await rename(partial, join(outputDir, 'video.mp4'));

  const warnings: string[] = [];
  if (!audio) warnings.push('The package has no audio cues, so the video has no audio stream');
  else if (audio.clippedSamples > 0) warnings.push(`Audio clipped in ${audio.clippedSamples} samples`);

  const manifest = {
    packageHash: createHash('sha256').update(zip).digest('hex'),
    engine: { node: process.version, platform: `${process.platform}-${process.arch}`, chromium, ffmpeg: tools.ffmpegVersion },
    profile,
    output: info,
    clippedSamples: audio?.clippedSamples ?? 0,
    warnings,
  };
  await writeFile(join(outputDir, 'render.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  await rm(pcmFile, { force: true, maxRetries: 3 });
  return warnings;
}

let started = false;
let cancelled = false;
process.on('disconnect', () => void exit());
for (const signal of ['SIGINT', 'SIGHUP', 'SIGBREAK'] as const) process.on(signal, () => {});
process.on('message', (message: ToWorker) => {
  if (message.type === 'cancel') {
    cancelled = true;
    return void exit();
  }
  if (started) return;
  started = true;

  const heartbeat = setInterval(() => {
    if (Date.now() - lastActivity < STALL_MS) void send({ type: 'heartbeat' });
  }, HEARTBEAT_MS);

  render(message).then(
    (warnings) => send({ type: 'done', warnings }),
    (error: Error) => {
      // Closing the browser to cancel makes the running step fail.
      if (cancelled) return;
      console.error(error.stack);
      const known = error instanceof JobError;
      return send({ type: 'failed', code: known ? error.code : 'RENDER_ERROR', message: error.message, retryable: !known });
    },
  ).finally(() => {
    clearInterval(heartbeat);
    if (!cancelled) void exit();
  });
});
