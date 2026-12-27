/** JSON lines to stdout and to logs/api.log. */
import { renameSync, rmSync, statSync } from 'node:fs';
import { pino, type Logger } from 'pino';
import type { LogLevel } from './config.js';

const ROTATE_BYTES = 10 * 1_048_576;

export interface AppLogger {
  readonly logger: Logger;
  close(): void;
}

const ignore = () => {};

/** Keeps one previous file. Call only while holding the instance lock. */
function rotate(file: string): void {
  if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) < ROTATE_BYTES) return;
  rmSync(`${file}.1`, { force: true });
  renameSync(file, `${file}.1`);
}

export function createLogger(level: LogLevel, file: string): AppLogger {
  if (level === 'silent') return { logger: pino({ level }), close: () => {} };
  rotate(file);
  // A closed console or pipe must not stop the API; the file keeps the log.
  if (process.stdout.listenerCount('error', ignore) === 0) process.stdout.on('error', ignore);
  // Synchronous, so that the last lines before an exit are not lost.
  const destination = pino.destination({ dest: file, sync: true });
  const logger = pino({ level }, pino.multistream([{ level, stream: process.stdout }, { level, stream: destination }]));
  return { logger, close: () => destination.end() };
}
