import { mkdirSync } from 'node:fs';
import { acquireInstanceLock } from './db/lock.js';
import { openDatabase, type Db } from './db/database.js';
import { migrate, type MigrationResult } from './db/migrations.js';
import { dataLayout, type DataLayout } from './paths.js';

export interface Storage {
  readonly layout: DataLayout;
  readonly db: Db;
  readonly migration: MigrationResult;
  close(): void;
}

/** Creates the data directory, takes the instance lock, opens and migrates the database. */
export function openStorage(dataDir: string): Storage {
  const layout = dataLayout(dataDir);
  for (const directory of [layout.root, layout.database, layout.projects, layout.temp, layout.orphaned, layout.logs]) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
  }
  const lock = acquireInstanceLock(layout.lockFile);
  let db: Db | undefined;
  try {
    db = openDatabase(layout.databaseFile);
    const migration = migrate(db);
    const opened = db;
    return {
      layout,
      db: opened,
      migration,
      close() {
        if (opened.open) opened.close();
        lock.release();
      },
    };
  } catch (error) {
    db?.close();
    lock.release();
    throw error;
  }
}
