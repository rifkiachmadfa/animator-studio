/**
 * One process per data directory. The lock is an open exclusive SQLite transaction, so
 * the operating system releases it when the process dies: there is no stale lock file
 * to clean up, on Windows or Linux. Do not put the data directory on a network share.
 */
import Database from 'better-sqlite3';

export class DataDirInUseError extends Error {
  override readonly name = 'DataDirInUseError';
}

export interface InstanceLock {
  release(): void;
}

export function acquireInstanceLock(file: string): InstanceLock {
  const db = new Database(file, { timeout: 0 });
  try {
    db.exec('BEGIN EXCLUSIVE');
  } catch (error) {
    db.close();
    if ((error as { code?: string }).code?.startsWith('SQLITE_BUSY')) {
      throw new DataDirInUseError(`Another CAS process is using this data directory (lock: ${file})`);
    }
    throw error;
  }
  return { release: () => void (db.open && db.close()) };
}
