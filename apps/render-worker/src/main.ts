#!/usr/bin/env node
/**
 * One render attempt, started by the API over IPC (apps/api/src/render/protocol.ts).
 * 3D output: PNG frames and frames.json. Video encoding arrives in 3E.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FromWorker, ToWorker } from '@cas/api/protocol';
import { readZip } from '@cas/api/zip';
import { openRenderer } from './browser.js';

const HEARTBEAT_MS = 3_000;
/** Without any step finishing for this long, the heartbeat stops and the API kills the worker. */
const STALL_MS = 60_000;
const PROGRESS_MS = 500;

/** Errors of the input or the installation: another attempt would fail the same way. */
class JobError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

type Start = Extract<ToWorker, { type: 'start' }>;

let lastActivity = Date.now();
let stop: (() => Promise<void>) | undefined;

const send = (message: FromWorker) =>
  new Promise<void>((resolve) => (process.connected ? process.send!(message, () => resolve()) : resolve()));

async function exit(): Promise<never> {
  await stop?.().catch(() => {});
  process.exit(0);
}

async function render({ packageFile, outputDir, totalFrames }: Start): Promise<void> {
  const zip = await readFile(packageFile);
  const { files } = await readZip(zip).catch((e: Error) => {
    throw new JobError('PACKAGE_INVALID', e.message);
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
  const hashes: string[] = [];
  let reported = 0;
  for (let n = 0; n < totalFrames; n++) {
    const png = await renderer.frame(n);
    await writeFile(join(directory, `${String(n).padStart(6, '0')}.png`), png);
    hashes.push(createHash('sha256').update(png).digest('hex'));
    lastActivity = Date.now();
    if (lastActivity - reported >= PROGRESS_MS || n === totalFrames - 1) {
      reported = lastActivity;
      await send({ type: 'progress', stage: 'frames', frame: n + 1 });
    }
  }

  const { fps, width, height, chromium } = renderer;
  await writeFile(join(outputDir, 'frames.json'), `${JSON.stringify({ fps, width, height, totalFrames, chromium, sha256: hashes }, null, 2)}\n`);
  await renderer.close();
  stop = undefined;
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
    () => send({ type: 'done' }),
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
