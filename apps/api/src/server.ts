import { buildApp } from './app.js';
import type { Config } from './config.js';
import { createLibrary } from './library.js';
import { createLogger } from './logger.js';
import { createRenderQueue } from './render/jobs.js';
import { startRunner } from './render/runner.js';
import { openStorage } from './storage.js';

/** How long open connections get to finish before they are cut. */
const CLOSE_GRACE_MS = 5_000;

export interface RunningServer {
  readonly url: string;
  /** Records a crash in the log file, not only on the console. */
  fatal(error: unknown, message: string): void;
  /** Stops accepting requests, then closes the database and releases the lock. Safe to call twice. */
  close(): Promise<void>;
}

export interface ServerOptions {
  /** The render worker script. Without one, jobs stay queued. */
  readonly workerPath?: string;
}

export async function startServer(config: Config, { workerPath }: ServerOptions = {}): Promise<RunningServer> {
  const storage = openStorage(config.dataDir);
  let log: ReturnType<typeof createLogger> | undefined;
  try {
    log = createLogger(config.logLevel, storage.layout.logFile);
    const { logger } = log;
    createLibrary(storage.db, storage.layout, logger).reconcile();
    const queue = createRenderQueue(storage.db, storage.layout);
    const { interrupted } = queue.recover();
    if (interrupted > 0) logger.warn({ interrupted }, 'recovered interrupted render jobs');
    const app = buildApp({ db: storage.db, logger, layout: storage.layout });
    const url = await app.listen({ host: config.host, port: config.port });
    logger.info({ url, dataDir: storage.layout.root, schemaVersion: storage.migration.version, migrationsApplied: storage.migration.applied }, 'CAS API ready');
    const runner = workerPath ? startRunner({ queue, layout: storage.layout, logger, workerPath }) : undefined;
    if (!runner) logger.warn('no render worker is installed yet; render jobs stay queued');

    let closing: Promise<void> | undefined;
    const close = async () => {
      // A client that connects and never completes a request would keep close() waiting.
      const cut = setTimeout(() => app.server.closeAllConnections(), CLOSE_GRACE_MS);
      try {
        await runner?.stop();
        await app.close();
      } finally {
        clearTimeout(cut);
        storage.close();
        logger.info('CAS API stopped');
        log!.close();
      }
    };
    return { url, fatal: (error, message) => logger.fatal({ err: error }, message), close: () => (closing ??= close()) };
  } catch (error) {
    log?.logger.fatal({ err: error }, 'startup failed');
    log?.close();
    storage.close();
    throw error;
  }
}
