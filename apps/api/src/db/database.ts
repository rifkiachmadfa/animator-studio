import Database from 'better-sqlite3';

export type Db = Database.Database;

export class DatabaseError extends Error {
  override readonly name = 'DatabaseError';
}

/** Opens or creates the metadata database. Media files never go into it. */
export function openDatabase(file: string): Db {
  let db: Db | undefined;
  try {
    db = new Database(file, { timeout: 5_000 });
    const mode = db.pragma('journal_mode = WAL', { simple: true });
    if (mode !== 'wal') throw new DatabaseError(`Cannot enable WAL mode (got "${String(mode)}")`);
    // A committed job state must survive a power cut.
    db.pragma('synchronous = FULL');
    db.pragma('foreign_keys = ON');
    const check = db.pragma('quick_check', { simple: true });
    if (check !== 'ok') throw new DatabaseError(`Integrity check failed: ${String(check)}`);
    return db;
  } catch (error) {
    db?.close();
    if (error instanceof DatabaseError) throw error;
    throw new DatabaseError(`Cannot open database "${file}": ${(error as Error).message}`, { cause: error });
  }
}
