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
  {
    version: 2,
    name: 'projects_episodes_packages',
    sql: `
      CREATE TABLE projects (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        description TEXT NOT NULL,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      ) STRICT;
      CREATE TABLE episodes (
        id          TEXT PRIMARY KEY,
        project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        number      INTEGER NOT NULL,
        title       TEXT NOT NULL,
        description TEXT NOT NULL,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        UNIQUE (project_id, number)
      ) STRICT;
      CREATE TABLE packages (
        id                TEXT PRIMARY KEY,
        episode_id        TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
        package_id        TEXT NOT NULL,
        package_version   INTEGER NOT NULL,
        package_hash      TEXT NOT NULL,
        validator_version TEXT NOT NULL,
        title             TEXT NOT NULL,
        fps               INTEGER NOT NULL,
        total_frames      INTEGER NOT NULL,
        warnings          TEXT NOT NULL,
        created_at        TEXT NOT NULL,
        UNIQUE (episode_id, package_id, package_version),
        UNIQUE (episode_id, package_hash)
      ) STRICT;
      CREATE TABLE assets (
        package_record_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
        id                TEXT NOT NULL,
        type              TEXT NOT NULL,
        path              TEXT NOT NULL,
        bytes             INTEGER NOT NULL,
        sha256            TEXT NOT NULL,
        license           TEXT,
        PRIMARY KEY (package_record_id, id)
      ) STRICT;
      CREATE INDEX assets_sha256 ON assets (sha256);
    `,
  },
  {
    version: 3,
    name: 'render_jobs',
    sql: `
      CREATE TABLE render_jobs (
        id                TEXT PRIMARY KEY,
        episode_id        TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
        package_record_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
        status            TEXT NOT NULL CHECK (status IN ('pending', 'queued', 'running', 'completed', 'failed', 'cancelled')),
        stage             TEXT NOT NULL DEFAULT 'prepare' CHECK (stage IN ('prepare', 'frames', 'audio', 'encode', 'validate')),
        frames_done       INTEGER NOT NULL DEFAULT 0,
        total_frames      INTEGER NOT NULL,
        attempt           INTEGER NOT NULL DEFAULT 0,
        max_attempts      INTEGER NOT NULL,
        cancel_requested  INTEGER NOT NULL DEFAULT 0,
        worker_token      TEXT,
        heartbeat_at      TEXT,
        error_code        TEXT,
        error_message     TEXT,
        created_at        TEXT NOT NULL,
        updated_at        TEXT NOT NULL,
        started_at        TEXT,
        finished_at       TEXT
      ) STRICT;
      CREATE INDEX render_jobs_status ON render_jobs (status);
      CREATE INDEX render_jobs_episode ON render_jobs (episode_id);
    `,
  },
  {
    version: 4,
    name: 'render_job_warnings',
    sql: `
      ALTER TABLE render_jobs ADD COLUMN warnings TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    version: 5,
    name: 'character_and_asset_library',
    sql: `
      CREATE TABLE library_assets (
        sha256      TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        type        TEXT NOT NULL CHECK (type IN ('svg', 'image', 'audio', 'font')),
        extension   TEXT NOT NULL,
        bytes       INTEGER NOT NULL,
        license     TEXT,
        category    TEXT NOT NULL,
        tags        TEXT NOT NULL,
        created_at  TEXT NOT NULL
      ) STRICT;
      CREATE TABLE library_characters (
        id            TEXT PRIMARY KEY,
        character_key TEXT NOT NULL UNIQUE,
        name          TEXT NOT NULL,
        description   TEXT NOT NULL,
        tags          TEXT NOT NULL,
        reference_ids TEXT NOT NULL,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      ) STRICT;
      CREATE TABLE library_character_versions (
        character_id TEXT NOT NULL REFERENCES library_characters(id),
        version      INTEGER NOT NULL,
        definition   TEXT NOT NULL,
        assets       TEXT NOT NULL,
        note         TEXT NOT NULL,
        created_at   TEXT NOT NULL,
        PRIMARY KEY (character_id, version)
      ) STRICT;
      CREATE TABLE episode_characters (
        episode_id   TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
        character_id TEXT NOT NULL,
        version      INTEGER NOT NULL,
        PRIMARY KEY (episode_id, character_id),
        FOREIGN KEY (character_id, version) REFERENCES library_character_versions(character_id, version)
      ) STRICT;
    `,
  },
  {
    version: 6,
    name: 'art_direction_and_proposals',
    sql: `
      CREATE TABLE art_documents (
        kind       TEXT NOT NULL CHECK (kind IN ('studio', 'series', 'character', 'asset-category')),
        subject    TEXT NOT NULL,
        version    INTEGER NOT NULL,
        content    TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (kind, subject, version)
      ) STRICT;
      CREATE TABLE design_assets (
        key         TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        kind        TEXT NOT NULL,
        description TEXT NOT NULL,
        created_at  TEXT NOT NULL
      ) STRICT;
      CREATE TABLE design_asset_versions (
        asset_key  TEXT NOT NULL REFERENCES design_assets(key),
        version    INTEGER NOT NULL,
        sha256     TEXT NOT NULL REFERENCES library_assets(sha256),
        note       TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (asset_key, version)
      ) STRICT;
      CREATE TABLE art_references (
        id              TEXT PRIMARY KEY,
        subject_type    TEXT NOT NULL CHECK (subject_type IN ('studio', 'series', 'character', 'asset')),
        subject_id      TEXT NOT NULL,
        subject_version INTEGER NOT NULL,
        sha256          TEXT NOT NULL REFERENCES library_assets(sha256),
        purpose         TEXT NOT NULL,
        note            TEXT NOT NULL,
        created_at      TEXT NOT NULL,
        UNIQUE (subject_type, subject_id, subject_version, sha256, purpose)
      ) STRICT;
      CREATE TABLE art_proposals (
        id         TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        zip_sha256 TEXT NOT NULL,
        title      TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (project_id, zip_sha256)
      ) STRICT;
      CREATE TABLE art_proposal_items (
        proposal_id    TEXT NOT NULL REFERENCES art_proposals(id) ON DELETE CASCADE,
        ordinal        INTEGER NOT NULL,
        classification TEXT NOT NULL,
        data           TEXT NOT NULL,
        diagnostics    TEXT NOT NULL,
        status         TEXT NOT NULL CHECK (status IN ('resolved', 'invalid', 'pending', 'revision', 'approved', 'rejected')),
        comment        TEXT NOT NULL,
        decided_at     TEXT,
        PRIMARY KEY (proposal_id, ordinal)
      ) STRICT;
      CREATE TRIGGER art_series_cleanup AFTER DELETE ON projects BEGIN
        DELETE FROM art_documents WHERE kind = 'series' AND subject = OLD.id;
        DELETE FROM art_references WHERE subject_type = 'series' AND subject_id = OLD.id;
      END;
    `,
  },
  {
    version: 7,
    name: 'project_ratio',
    sql: `
      ALTER TABLE projects ADD COLUMN ratio TEXT NOT NULL DEFAULT '9:16' CHECK (ratio IN ('9:16', '16:9', 'both'));
    `,
  },
  {
    version: 8,
    name: 'episode_script_and_notes',
    sql: `
      ALTER TABLE episodes ADD COLUMN script TEXT NOT NULL DEFAULT '';
      ALTER TABLE episodes ADD COLUMN visual_notes TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    version: 9,
    name: 'hidden_proposals',
    sql: `
      ALTER TABLE art_proposals ADD COLUMN hidden_at TEXT;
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
