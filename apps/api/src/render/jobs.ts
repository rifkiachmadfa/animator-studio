/**
 * The persistent render queue. Every write by a running attempt carries that attempt's
 * token, so a stale worker cannot change a job. One API process owns the database.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../db/database.js';
import { ApiError } from '../errors.js';
import type { Page, PageQuery } from '../library.js';
import type { DataLayout } from '../paths.js';
import type { RenderStage } from './protocol.js';

export type RenderStatus = 'pending' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface RenderJob {
  id: string; episodeId: string; packageRecordId: string; status: RenderStatus;
  stage: RenderStage; framesDone: number; totalFrames: number; attempt: number; maxAttempts: number; cancelRequested: boolean;
  errorCode: string | null; errorMessage: string | null; warnings: string[];
  createdAt: string; updatedAt: string; startedAt: string | null; finishedAt: string | null;
}

/** What a runner needs for one attempt. */
export interface Attempt {
  jobId: string; token: string; totalFrames: number; packageFile: string; rendersDir: string;
}

const MAX_ATTEMPTS = 2;
const JOB = `id, episode_id AS episodeId, package_record_id AS packageRecordId, status, stage, frames_done AS framesDone,
  total_frames AS totalFrames, attempt, max_attempts AS maxAttempts, cancel_requested AS cancelRequested,
  error_code AS errorCode, error_message AS errorMessage, warnings, created_at AS createdAt, updated_at AS updatedAt,
  started_at AS startedAt, finished_at AS finishedAt`;

type Row = Omit<RenderJob, 'cancelRequested' | 'warnings'> & { cancelRequested: number; warnings: string };
const toJob = (row: Row): RenderJob => ({ ...row, cancelRequested: row.cancelRequested === 1, warnings: JSON.parse(row.warnings) as string[] });
const now = () => new Date().toISOString();

export type RenderQueue = ReturnType<typeof createRenderQueue>;

export function createRenderQueue(db: Db, layout: DataLayout) {
  function get(id: string): RenderJob {
    const row = db.prepare(`SELECT ${JOB} FROM render_jobs WHERE id = ?`).get(id) as Row | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Render job not found');
    return toJob(row);
  }

  function paths(jobId: string): { packageFile: string; rendersDir: string } {
    const row = db.prepare(`SELECT e.project_id AS projectId, j.episode_id AS episodeId, j.package_record_id AS recordId
      FROM render_jobs j JOIN episodes e ON e.id = j.episode_id WHERE j.id = ?`).get(jobId) as
      { projectId: string; episodeId: string; recordId: string };
    const episode = join(layout.projects, row.projectId, 'episodes', row.episodeId);
    return { packageFile: join(episode, 'packages', row.recordId, 'package.zip'), rendersDir: join(episode, 'renders') };
  }

  /** pending -> queued once the stored package is confirmed to be there. */
  function admit(id: string): void {
    const at = now();
    if (existsSync(paths(id).packageFile)) {
      db.prepare("UPDATE render_jobs SET status = 'queued', updated_at = ? WHERE id = ? AND status = 'pending'").run(at, id);
    } else {
      db.prepare(`UPDATE render_jobs SET status = 'failed', error_code = 'PACKAGE_FILE_MISSING',
        error_message = 'The stored package file is missing', updated_at = ?, finished_at = ? WHERE id = ? AND status = 'pending'`).run(at, at, id);
    }
  }

  /** Ends the current attempt: queued again, failed or cancelled. */
  function endAttempt(id: string, token: string, error: { code: string; message: string; retryable: boolean }): RenderStatus | null {
    const job = db.prepare(`SELECT ${JOB} FROM render_jobs WHERE id = ? AND worker_token = ? AND status = 'running'`).get(id, token) as Row | undefined;
    if (!job) return null;
    const status: RenderStatus = job.cancelRequested ? 'cancelled'
      : error.retryable && job.attempt < job.maxAttempts ? 'queued' : 'failed';
    const at = now();
    db.prepare(`UPDATE render_jobs SET status = ?, stage = 'prepare', frames_done = 0, worker_token = NULL, heartbeat_at = NULL,
      error_code = ?, error_message = ?, updated_at = ?, finished_at = ? WHERE id = ?`)
      .run(status, status === 'cancelled' ? null : error.code, status === 'cancelled' ? null : error.message.slice(0, 2000),
        at, status === 'queued' ? null : at, id);
    return status;
  }

  return {
    get,
    endAttempt,

    /** The video of a completed job. */
    outputFile(id: string): string {
      const job = get(id);
      if (job.status !== 'completed') throw new ApiError(409, 'RENDER_NOT_COMPLETED', `The render job is ${job.status}`);
      const file = join(paths(id).rendersDir, id, 'video.mp4');
      // Jobs completed before 3E hold frames only.
      if (!existsSync(file)) throw new ApiError(404, 'OUTPUT_MISSING', 'This render has no video. Create a new render job.');
      return file;
    },

    create(packageRecordId: string): RenderJob {
      const source = db.prepare('SELECT episode_id AS episodeId, total_frames AS totalFrames FROM packages WHERE id = ?')
        .get(packageRecordId) as { episodeId: string; totalFrames: number } | undefined;
      if (!source) throw new ApiError(404, 'NOT_FOUND', 'Package not found');
      const id = randomUUID();
      const at = now();
      db.prepare(`INSERT INTO render_jobs (id, episode_id, package_record_id, status, total_frames, max_attempts, created_at, updated_at)
        VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)`).run(id, source.episodeId, packageRecordId, source.totalFrames, MAX_ATTEMPTS, at, at);
      admit(id);
      return get(id);
    },

    /** Job history, oldest first. */
    list(query: PageQuery & { episodeId?: string; status?: RenderStatus }): Page<RenderJob> {
      const limit = Number(query.limit ?? 50);
      const rows = db.prepare(`SELECT rowid AS pageKey, ${JOB} FROM render_jobs
        WHERE rowid > @after AND (@episodeId IS NULL OR episode_id = @episodeId) AND (@status IS NULL OR status = @status)
        ORDER BY rowid LIMIT @count`)
        .all({ after: Number(query.cursor ?? 0), episodeId: query.episodeId ?? null, status: query.status ?? null, count: limit + 1 }) as (Row & { pageKey: number })[];
      const more = rows.length > limit;
      if (more) rows.pop();
      const nextCursor = more ? String(rows[rows.length - 1]!.pageKey) : null;
      return { items: rows.map(({ pageKey: _, ...row }) => toJob(row)), nextCursor };
    },

    /** A waiting job cancels at once; a running one is stopped by the runner. */
    cancel(id: string): RenderJob {
      const job = get(id);
      if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
        throw new ApiError(409, 'RENDER_FINISHED', `The render job is already ${job.status}`);
      }
      const at = now();
      if (job.status === 'running') {
        db.prepare('UPDATE render_jobs SET cancel_requested = 1, updated_at = ? WHERE id = ?').run(at, id);
      } else {
        db.prepare("UPDATE render_jobs SET status = 'cancelled', cancel_requested = 1, updated_at = ?, finished_at = ? WHERE id = ?").run(at, at, id);
      }
      return get(id);
    },

    claim(): Attempt | null {
      const token = randomUUID();
      const at = now();
      const row = db.prepare(`UPDATE render_jobs SET status = 'running', attempt = attempt + 1, stage = 'prepare', frames_done = 0, worker_token = ?,
        heartbeat_at = ?, error_code = NULL, error_message = NULL, started_at = ?, updated_at = ?
        WHERE id = (SELECT id FROM render_jobs WHERE status = 'queued' ORDER BY rowid LIMIT 1) AND status = 'queued'
        RETURNING id, total_frames AS totalFrames`).get(token, at, at, at) as { id: string; totalFrames: number } | undefined;
      return row ? { jobId: row.id, token, totalFrames: row.totalFrames, ...paths(row.id) } : null;
    },

    /** Records a sign of life and, if given, progress. Frames are counted per stage. */
    beat(id: string, token: string, progress?: { stage: RenderStage; frame: number }): void {
      const at = now();
      db.prepare(`UPDATE render_jobs SET heartbeat_at = ?, stage = coalesce(?, stage),
        frames_done = CASE WHEN coalesce(?, stage) = stage THEN max(frames_done, min(total_frames, coalesce(?, frames_done)))
          ELSE min(total_frames, coalesce(?, 0)) END, updated_at = ?
        WHERE id = ? AND worker_token = ? AND status = 'running'`)
        .run(at, progress?.stage ?? null, progress?.stage ?? null, progress?.frame ?? null, progress?.frame ?? null, at, id, token);
    },

    /** False when the attempt must stop: cancelled, or no longer this worker's job. */
    shouldContinue(id: string, token: string): boolean {
      return db.prepare("SELECT 1 FROM render_jobs WHERE id = ? AND worker_token = ? AND status = 'running' AND cancel_requested = 0")
        .get(id, token) !== undefined;
    },

    complete(id: string, token: string, warnings: readonly string[] = []): void {
      const at = now();
      db.prepare(`UPDATE render_jobs SET status = 'completed', frames_done = total_frames, warnings = ?, worker_token = NULL, heartbeat_at = NULL,
        updated_at = ?, finished_at = ? WHERE id = ? AND worker_token = ? AND status = 'running'`).run(JSON.stringify(warnings), at, at, id, token);
    },

    /** A clean shutdown gives the attempt back, so restarting CAS does not use up retries. */
    release(id: string, token: string): void {
      db.prepare(`UPDATE render_jobs SET status = CASE cancel_requested WHEN 1 THEN 'cancelled' ELSE 'queued' END,
        attempt = attempt - 1, stage = 'prepare', frames_done = 0, worker_token = NULL, heartbeat_at = NULL, updated_at = ?
        WHERE id = ? AND worker_token = ? AND status = 'running'`).run(now(), id, token);
    },

    /** At startup no earlier worker can still own a job: the instance lock guarantees it. */
    recover(): { interrupted: number } {
      const running = db.prepare("SELECT id, worker_token AS token FROM render_jobs WHERE status = 'running'").all() as { id: string; token: string }[];
      for (const job of running) endAttempt(job.id, job.token, { code: 'WORKER_LOST', message: 'CAS stopped while rendering', retryable: true });
      for (const id of db.prepare("SELECT id FROM render_jobs WHERE status = 'pending'").pluck().all() as string[]) admit(id);
      return { interrupted: running.length };
    },

    hasRunning(where: { projectId: string } | { episodeId: string }): boolean {
      const sql = 'projectId' in where
        ? "SELECT 1 FROM render_jobs j JOIN episodes e ON e.id = j.episode_id WHERE e.project_id = ? AND j.status = 'running'"
        : "SELECT 1 FROM render_jobs WHERE episode_id = ? AND status = 'running'";
      return db.prepare(sql).get('projectId' in where ? where.projectId : where.episodeId) !== undefined;
    },
  };
}
