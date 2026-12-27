/**
 * Forward-only migrations. Published entries are never edited: add a new one.
 * The SQL lives in code so that the build needs no file copying.
 */
import { createHash } from 'node:crypto';
import { DatabaseError, type Db } from './database.js';

export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'app_metadata',
    sql: `
      CREATE TABLE app_meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;
      INSERT INTO app_meta (key, value) VALUES ('created_at', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
    `,
  },
];

const checksum = (sql: string) => createHash('sha256').update(sql).digest('hex');

export interface MigrationResult {
  readonly applied: readonly number[];
  readonly version: number;
}

export function migrate(db: Db, migrations: readonly Migration[] = MIGRATIONS): MigrationResult {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new DatabaseError(`Migration versions must be 1, 2, 3, ... (found ${m.version} at position ${i + 1})`);
  });
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      checksum   TEXT NOT NULL,
      applied_at TEXT NOT NULL
    ) STRICT
  `);

  // Everything already applied is checked before anything new is run.
  const done = db.prepare('SELECT version, name, checksum FROM schema_migrations ORDER BY version').all() as
    { version: number; name: string; checksum: string }[];
  done.forEach((row, i) => {
    const known = migrations[i];
    if (!known) throw new DatabaseError(`The database is at version ${done[done.length - 1]!.version}, newer than this CAS (${migrations.length}). Update CAS.`);
    if (row.version !== known.version || row.name !== known.name || row.checksum !== checksum(known.sql)) {
      throw new DatabaseError(`Applied migration ${row.version} "${row.name}" does not match this CAS`);
    }
  });

  const record = db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)');
  const applied: number[] = [];
  for (const migration of migrations.slice(done.length)) {
    // A migration and its record commit together or not at all.
    db.transaction(() => {
      db.exec(migration.sql);
      record.run(migration.version, migration.name, checksum(migration.sql), new Date().toISOString());
    }).immediate();
    applied.push(migration.version);
  }
  return { applied, version: migrations.length };
}
