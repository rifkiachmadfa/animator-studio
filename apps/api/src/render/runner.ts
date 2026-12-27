/** Starts one worker process per attempt and supervises it. */
import { fork, type ChildProcess } from 'node:child_process';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { DataLayout } from '../paths.js';
import type { Attempt, RenderQueue } from './jobs.js';
import type { FromWorker, ToWorker } from './protocol.js';

export interface RunnerOptions {
  readonly queue: RenderQueue;
  readonly layout: DataLayout;
  readonly logger: FastifyBaseLogger;
  readonly workerPath: string;
  readonly concurrency?: number;
  readonly pollMs?: number;
  readonly heartbeatTimeoutMs?: number;
  readonly cancelGraceMs?: number;
}

interface Active {
  attempt: Attempt;
  child: ChildProcess;
  outputDir: string;
  lastSeen: number;
  stopAsked?: number;
  result?: Extract<FromWorker, { type: 'done' | 'failed' }>;
  exited: Promise<void>;
}

const remove = (path: string) => rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

export function startRunner(options: RunnerOptions) {
  const { queue, layout, logger, workerPath, concurrency = 1, pollMs = 500, heartbeatTimeoutMs = 30_000, cancelGraceMs = 5_000 } = options;
  const active = new Map<string, Active>();
  let stopping = false;

  const send = (child: ChildProcess, message: ToWorker) => {
    // A dead channel is handled by the exit handler.
    if (child.connected) child.send(message, () => {});
  };

  function finish(entry: Active): void {
    const { attempt, outputDir, result } = entry;
    const { jobId, token } = attempt;
    active.delete(jobId);
    // Shutting down: stop() releases the job instead.
    if (stopping) return;
    try {
      if (result?.type === 'done' && queue.shouldContinue(jobId, token)) {
        const target = join(attempt.rendersDir, jobId);
        // Left behind if CAS died between the move and the status update.
        remove(target);
        renameSync(outputDir, target);
        queue.complete(jobId, token, result.warnings);
        logger.info({ jobId }, 'render completed');
        return;
      }
      const error = result?.type === 'failed' ? result
        : { code: 'WORKER_LOST', message: 'The render worker stopped unexpectedly', retryable: true };
      const status = queue.endAttempt(jobId, token, error);
      logger.warn({ jobId, status, code: error.code, detail: error.message }, 'render attempt ended');
    } catch (err) {
      logger.error({ err, jobId }, 'cannot finish render attempt');
      queue.endAttempt(jobId, token, { code: 'OUTPUT_ERROR', message: 'Cannot store the render output', retryable: false });
    }
    try {
      remove(outputDir);
    } catch (err) {
      // Windows can hold files open briefly; temp/ is emptied at the next start.
      logger.warn({ err, jobId }, 'temporary render files not removed');
    }
  }

  function launch(attempt: Attempt): void {
    const outputDir = join(layout.temp, `render-${attempt.jobId}-${attempt.token}`);
    mkdirSync(outputDir);
    const child = fork(workerPath, [], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    let settle = () => {};
    const entry: Active = { attempt, child, outputDir, lastSeen: Date.now(), exited: new Promise<void>((resolve) => (settle = resolve)) };
    active.set(attempt.jobId, entry);

    child.stderr?.on('data', (chunk: Buffer) => logger.warn({ jobId: attempt.jobId, stderr: chunk.toString('utf8').slice(0, 2000) }, 'render worker'));
    child.on('message', (message: FromWorker) => {
      entry.lastSeen = Date.now();
      if (message.type === 'done' || message.type === 'failed') entry.result = message;
      else queue.beat(attempt.jobId, attempt.token, message.type === 'progress' ? message : undefined);
    });
    const ended = () => {
      if (active.get(attempt.jobId) !== entry) return;
      finish(entry);
      settle();
    };
    // `close` follows `exit` once pipes are drained; `error` covers a failed start.
    child.on('close', ended);
    child.on('error', (err) => {
      logger.error({ err, jobId: attempt.jobId }, 'render worker error');
      child.kill('SIGKILL');
      if (child.pid === undefined) ended();
    });
    send(child, { type: 'start', jobId: attempt.jobId, packageFile: attempt.packageFile, outputDir, totalFrames: attempt.totalFrames });
  }

  function tick(): void {
    if (stopping) return;
    try {
      const at = Date.now();
      for (const entry of active.values()) {
        const { jobId, token } = entry.attempt;
        if (entry.result) continue;
        if (entry.stopAsked !== undefined) {
          if (at - entry.stopAsked > cancelGraceMs) entry.child.kill('SIGKILL');
        } else if (!queue.shouldContinue(jobId, token)) {
          entry.stopAsked = at;
          send(entry.child, { type: 'cancel' });
        } else if (at - entry.lastSeen > heartbeatTimeoutMs) {
          entry.child.kill('SIGKILL');
        }
      }
      while (active.size < concurrency) {
        const attempt = queue.claim();
        if (!attempt) break;
        try {
          launch(attempt);
        } catch (err) {
          logger.error({ err, jobId: attempt.jobId }, 'cannot start render worker');
          queue.endAttempt(attempt.jobId, attempt.token, { code: 'WORKER_START_FAILED', message: 'The render worker could not start', retryable: true });
        }
      }
    } catch (err) {
      logger.error({ err }, 'render queue tick failed');
    }
  }

  const timer = setInterval(tick, pollMs);

  return {
    async stop(): Promise<void> {
      stopping = true;
      clearInterval(timer);
      const entries = [...active.values()];
      for (const { child } of entries) child.kill('SIGKILL');
      await Promise.all(entries.map((e) => e.exited));
      for (const { attempt, outputDir } of entries) {
        queue.release(attempt.jobId, attempt.token);
        try {
          remove(outputDir);
        } catch (err) {
          logger.warn({ err }, 'temporary render files not removed');
        }
      }
    },
  };
}
