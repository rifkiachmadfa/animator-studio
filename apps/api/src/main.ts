#!/usr/bin/env node
import { loadConfig } from './config.js';
import { startServer } from './server.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const fail = (error: unknown) => {
  // Expected startup problems get one readable line; anything else keeps its stack.
  const known = error instanceof Error && ['ConfigError', 'DataDirInUseError', 'DatabaseError'].includes(error.name);
  const inUse = (error as NodeJS.ErrnoException | null)?.code === 'EADDRINUSE';
  console.error(known || inUse ? `CAS API: ${(error as Error).message}` : error);
  process.exitCode = 1;
};

async function main(): Promise<void> {
  const server = await startServer(loadConfig());

  let stopping = false;
  const stop = (reason: string, code: number) => {
    // A second signal means "now". The database is safe: SQLite recovers its WAL.
    if (stopping) process.exit(1);
    stopping = true;
    process.exitCode = code;
    const timer = setTimeout(() => {
      server.fatal(undefined, `shutdown after ${reason} timed out`);
      console.error(`CAS API: shutdown after ${reason} timed out`);
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    timer.unref();
    server.close().then(() => clearTimeout(timer), fail);
  };

  // SIGBREAK is Ctrl+Break on Windows; SIGHUP also covers a closed Windows console.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) process.on(signal, () => stop(signal, 0));
  for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
    process.on(event, (error: unknown) => {
      server.fatal(error, event);
      console.error(`CAS API: ${event}`, error);
      stop(event, 1);
    });
  }
}

main().catch(fail);
