/**
 * Messages between the API and a render worker over Node IPC (apps/render-worker).
 * Only the API writes the database. A worker must exit when the IPC channel closes, must
 * leave SIGINT to the API, and must send a message at least every few seconds.
 */
export type ToWorker =
  | { type: 'start'; jobId: string; packageFile: string; outputDir: string; totalFrames: number }
  | { type: 'cancel' };

export type RenderStage = 'prepare' | 'frames' | 'audio' | 'encode' | 'validate';

export type FromWorker =
  | { type: 'heartbeat' }
  | { type: 'progress'; stage: RenderStage; frame: number }
  | { type: 'done'; warnings: string[] }
  /** `retryable` is only for infrastructure failures; invalid input must not retry. */
  | { type: 'failed'; code: string; message: string; retryable: boolean };
