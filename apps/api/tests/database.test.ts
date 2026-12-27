import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/database.js';
import { migrate, MIGRATIONS } from '../src/db/migrations.js';
import { openStorage } from '../src/storage.js';
import { tempDir } from './helpers.js';

const next = (sql: string) => [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'extra', sql }];

describe('storage', () => {
  it('creates the layout and database, and migrates only once', () => {
    const root = join(tempDir(), 'nested', 'cas data é');
    const first = openStorage(root);
    expect(first.migration).toEqual({ applied: MIGRATIONS.map((m) => m.version), version: MIGRATIONS.length });
    expect(readdirSync(root).sort()).toEqual(['database', 'logs', 'orphaned', 'projects', 'temp']);
    expect(existsSync(first.layout.databaseFile)).toBe(true);
    expect(first.db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(first.db.pragma('foreign_keys', { simple: true })).toBe(1);
    const created = first.db.prepare("SELECT value FROM app_meta WHERE key = 'created_at'").pluck().get();
    first.close();
    first.close();

    const second = openStorage(root);
    expect(second.migration).toEqual({ applied: [], version: MIGRATIONS.length });
    expect(second.db.prepare("SELECT value FROM app_meta WHERE key = 'created_at'").pluck().get()).toBe(created);
    second.close();
  });

  it('allows one owner of a data directory at a time', () => {
    const root = tempDir();
    const first = openStorage(root);
    expect(() => openStorage(root)).toThrow(/Another CAS process/);
    // The refused attempt must not have released the first lock.
    expect(() => openStorage(root)).toThrow(/Another CAS process/);
    first.close();
    openStorage(root).close();
  });

  it('refuses a file that is not a database and keeps it', () => {
    const root = tempDir();
    openStorage(root).close();
    const file = join(root, 'database', 'cas.sqlite');
    writeFileSync(file, 'this is not a database, do not overwrite me'.repeat(100));
    expect(() => openStorage(root)).toThrow(/Cannot open database/);
    expect(existsSync(file)).toBe(true);
    // The lock was released by the failed start.
    expect(() => openStorage(root)).toThrow(/Cannot open database/);
  });
});

describe('migrations', () => {
  const open = () => openDatabase(join(tempDir(), 'db.sqlite'));

  it('rolls back a failing migration completely and can retry', () => {
    const db = open();
    migrate(db);
    expect(() => migrate(db, next('CREATE TABLE half (id INTEGER); INSERT INTO missing VALUES (1);'))).toThrow(/missing/);
    expect(db.prepare("SELECT count(*) FROM sqlite_master WHERE name = 'half'").pluck().get()).toBe(0);
    expect(migrate(db, next('CREATE TABLE half (id INTEGER);'))).toEqual({ applied: [MIGRATIONS.length + 1], version: MIGRATIONS.length + 1 });
    db.close();
  });

  it('refuses a newer database and an edited migration', () => {
    const db = open();
    migrate(db, next('CREATE TABLE extra (id INTEGER);'));
    expect(() => migrate(db)).toThrow(/newer than this CAS/);
    expect(() => migrate(db, next('CREATE TABLE extra (id TEXT);'))).toThrow(/does not match/);
    db.close();
  });

  it('refuses a gap in the version list', () => {
    const db = open();
    expect(() => migrate(db, [{ version: 2, name: 'x', sql: '' }])).toThrow(/1, 2, 3/);
    db.close();
  });
});
