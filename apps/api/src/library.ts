/**
 * Projects, episodes and packages. SQLite is the authority; files hold the package
 * bytes and readable exports. Methods that change both do the file work so that a
 * crash leaves at most a folder without a row, which reconcile() sets aside.
 */
import type { PackageDocuments } from '@cas/contracts';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db/database.js';
import { ApiError } from './errors.js';
import { validatePackage } from './package/validate.js';
import { readZip } from './package/zip.js';
import { createRenderQueue } from './render/jobs.js';
import type { DataLayout } from './paths.js';

export type Ratio = '9:16' | '16:9' | 'both';
export interface Project { id: string; name: string; description: string; ratio: Ratio; createdAt: string; updatedAt: string }
export interface Episode {
  id: string; projectId: string; number: number; title: string; description: string; script: string; visualNotes: string;
  hasAudio: boolean; createdAt: string; updatedAt: string;
}
export interface PackageRecord {
  id: string; episodeId: string; packageId: string; packageVersion: number; packageHash: string;
  validatorVersion: string; title: string; fps: number; totalFrames: number; warnings: unknown[]; createdAt: string;
}
export interface AssetRecord { id: string; type: string; path: string; bytes: number; sha256: string; license: string | null }
export interface Page<T> { items: T[]; nextCursor: string | null }
export interface PageQuery { limit?: string; cursor?: string }

const PROJECT = 'id, name, description, ratio, created_at AS createdAt, updated_at AS updatedAt';
const EPISODE = 'id, project_id AS projectId, number, title, description, script, visual_notes AS visualNotes, created_at AS createdAt, updated_at AS updatedAt';
const PACKAGE = `id, episode_id AS episodeId, package_id AS packageId, package_version AS packageVersion, package_hash AS packageHash,
  validator_version AS validatorVersion, title, fps, total_frames AS totalFrames, warnings, created_at AS createdAt`;

const notFound = (what: string) => new ApiError(404, 'NOT_FOUND', `${what} not found`);
const toPackage = (row: Omit<PackageRecord, 'warnings'> & { warnings: string }): PackageRecord => ({ ...row, warnings: JSON.parse(row.warnings) as unknown[] });
type PackageRow = Parameters<typeof toPackage>[0];

export type Library = ReturnType<typeof createLibrary>;

export function createLibrary(db: Db, layout: DataLayout, logger: FastifyBaseLogger) {
  const projectDir = (id: string) => join(layout.projects, id);
  const episodeDir = (projectId: string, id: string) => join(projectDir(projectId), 'episodes', id);
  const now = () => new Date().toISOString();
  const audioFile = (projectId: string, id: string) => join(episodeDir(projectId, id), 'narration.wav');
  const toEpisode = (row: Omit<Episode, 'hasAudio'>): Episode => ({ ...row, hasAudio: existsSync(audioFile(row.projectId, row.id)) });
  const renders = createRenderQueue(db, layout);
  /** A worker may be reading the package or writing next to it. */
  const assertNotRendering = (where: Parameters<typeof renders.hasRunning>[0]) => {
    if (renders.hasRunning(where)) throw new ApiError(409, 'RENDER_IN_PROGRESS', 'Cancel the running render first');
  };

  function writeJson(file: string, value: unknown): void {
    const temporary = join(layout.temp, `${randomUUID()}.json`);
    writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
    renameSync(temporary, file);
  }
  function exportProject(project: Project): void {
    for (const sub of ['characters', 'assets', 'episodes']) mkdirSync(join(projectDir(project.id), sub), { recursive: true });
    writeJson(join(projectDir(project.id), 'project.json'), project);
  }
  function exportEpisode(episode: Episode): void {
    const directory = episodeDir(episode.projectId, episode.id);
    for (const sub of ['packages', 'renders']) mkdirSync(join(directory, sub), { recursive: true });
    writeJson(join(directory, 'episode.json'), episode);
  }

  /** Keyset paging over a unique, increasing integer column. */
  function page<T>(select: string, from: string, where: string, args: unknown[], key: string, query: PageQuery): Page<T> {
    const limit = Number(query.limit ?? 50);
    const rows = db.prepare(`SELECT ${key} AS pageKey, ${select} FROM ${from} WHERE ${where} AND ${key} > ? ORDER BY ${key} LIMIT ?`)
      .all(...args, Number(query.cursor ?? 0), limit + 1) as (T & { pageKey: number })[];
    const more = rows.length > limit;
    if (more) rows.pop();
    const nextCursor = more ? String(rows[rows.length - 1]!.pageKey) : null;
    return { items: rows.map(({ pageKey: _, ...row }) => row as unknown as T), nextCursor };
  }

  const project = (id: string): Project => {
    const row = db.prepare(`SELECT ${PROJECT} FROM projects WHERE id = ?`).get(id) as Project | undefined;
    if (!row) throw notFound('Project');
    return row;
  };
  const episode = (id: string): Episode => {
    const row = db.prepare(`SELECT ${EPISODE} FROM episodes WHERE id = ?`).get(id) as Episode | undefined;
    if (!row) throw notFound('Episode');
    return toEpisode(row);
  };
  const packageRecord = (id: string): PackageRecord => {
    const row = db.prepare(`SELECT ${PACKAGE} FROM packages WHERE id = ?`).get(id) as PackageRow | undefined;
    if (!row) throw notFound('Package');
    return toPackage(row);
  };
  function assertNumberFree(projectId: string, number: number, except = ''): void {
    if (db.prepare('SELECT 1 FROM episodes WHERE project_id = ? AND number = ? AND id <> ?').get(projectId, number, except)) {
      throw new ApiError(409, 'EPISODE_NUMBER_TAKEN', `Episode ${number} already exists in this project`);
    }
  }

  async function store(episodeId: string, zip: Buffer): Promise<{ record: PackageRecord; created: boolean }> {
    const owner = episode(episodeId);
    const { report, pkg, files } = await validatePackage(zip);
    if (!report.valid || !pkg || !files) {
      throw new ApiError(422, 'PACKAGE_INVALID', 'The package failed validation', undefined, { report });
    }
    const id = randomUUID();
    const staged = join(layout.temp, id);
    mkdirSync(staged);
    try {
      // The ZIP is kept as it is. Entry names never become paths, on any platform.
      await writeFile(join(staged, 'package.zip'), zip, { flush: true });
      await writeFile(join(staged, 'report.json'), JSON.stringify(report), { flush: true });

      // No await from here on, so no other request can change the episode in between.
      episode(episodeId);
      const { packageId, packageVersion, title, assetIndex } = pkg.manifest;
      const same = db.prepare(`SELECT ${PACKAGE} FROM packages WHERE episode_id = ? AND package_hash = ?`).get(episodeId, report.packageHash) as PackageRow | undefined;
      if (same) return { record: toPackage(same), created: false };
      if (db.prepare('SELECT 1 FROM packages WHERE episode_id = ? AND package_id = ? AND package_version = ?').get(episodeId, packageId, packageVersion)) {
        throw new ApiError(409, 'PACKAGE_VERSION_CONFLICT', `${packageId} version ${packageVersion} already exists with other content. Raise packageVersion.`);
      }
      const index = JSON.parse(Buffer.from(files.get(assetIndex)!).toString('utf8')) as { assets: (Omit<AssetRecord, 'license'> & { license?: string })[] };
      const final = join(episodeDir(owner.projectId, episodeId), 'packages', id);
      renameSync(staged, final);
      try {
        db.transaction(() => {
          db.prepare(`INSERT INTO packages (id, episode_id, package_id, package_version, package_hash, validator_version, title, fps, total_frames, warnings, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, episodeId, packageId, packageVersion, report.packageHash, report.validatorVersion, title, pkg.fps, pkg.totalFrames, JSON.stringify(report.warnings), now());
          const insert = db.prepare('INSERT INTO assets (package_record_id, id, type, path, bytes, sha256, license) VALUES (?, ?, ?, ?, ?, ?, ?)');
          for (const a of index.assets) insert.run(id, a.id, a.type, a.path, a.bytes, a.sha256, a.license ?? null);
        })();
      } catch (error) {
        rmSync(final, { recursive: true, force: true });
        throw error;
      }
      return { record: packageRecord(id), created: true };
    } finally {
      rmSync(staged, { recursive: true, force: true });
    }
  }

  /** Stored packages never change, so the last two opened are kept: a library page asks for many files. */
  const opened = new Map<string, Promise<ReadonlyMap<string, Uint8Array>>>();
  function packageFiles(recordId: string): Promise<ReadonlyMap<string, Uint8Array>> {
    // Asked every time, so that a deleted package is not served from memory.
    const record = packageRecord(recordId);
    let files = opened.get(recordId);
    if (!files) {
      const file = join(episodeDir(episode(record.episodeId).projectId, record.episodeId), 'packages', recordId, 'package.zip');
      files = readFile(file).then(async (zip) => (await readZip(zip)).files);
      opened.set(recordId, files);
      files.catch(() => opened.delete(recordId));
      if (opened.size > 2) opened.delete(opened.keys().next().value!);
    }
    return files;
  }

  let importing: Promise<unknown> = Promise.resolve();

  return {
    listProjects: (query: PageQuery) => page<Project>(PROJECT, 'projects', '1', [], 'rowid', query),
    getProject(id: string): Project & { episodes: Episode[] } {
      return { ...project(id), episodes: (db.prepare(`SELECT ${EPISODE} FROM episodes WHERE project_id = ? ORDER BY number`).all(id) as Episode[]).map(toEpisode) };
    },
    createProject(input: { name: string; description?: string; ratio?: Ratio }): Project {
      const id = randomUUID();
      const at = now();
      db.prepare('INSERT INTO projects (id, name, description, created_at, updated_at, ratio) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, input.name, input.description ?? '', at, at, input.ratio ?? '9:16');
      const created = project(id);
      exportProject(created);
      return created;
    },
    updateProject(id: string, input: { name?: string; description?: string; ratio?: Ratio }): Project {
      const current = project(id);
      db.prepare('UPDATE projects SET name = ?, description = ?, ratio = ?, updated_at = ? WHERE id = ?')
        .run(input.name ?? current.name, input.description ?? current.description, input.ratio ?? current.ratio, now(), id);
      const updated = project(id);
      exportProject(updated);
      return updated;
    },
    deleteProject(id: string): void {
      project(id);
      assertNotRendering({ projectId: id });
      db.prepare('DELETE FROM projects WHERE id = ?').run(id);
      rmSync(projectDir(id), { recursive: true, force: true, maxRetries: 3 });
    },

    listEpisodes(projectId: string, query: PageQuery): Page<Episode> {
      project(projectId);
      const result = page<Episode>(EPISODE, 'episodes', 'project_id = ?', [projectId], 'number', query);
      return { ...result, items: result.items.map(toEpisode) };
    },
    getEpisode: episode,
    createEpisode(projectId: string, input: { number: number; title: string; description?: string }): Episode {
      project(projectId);
      assertNumberFree(projectId, input.number);
      const id = randomUUID();
      const at = now();
      db.prepare('INSERT INTO episodes (id, project_id, number, title, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, projectId, input.number, input.title, input.description ?? '', at, at);
      const created = episode(id);
      exportEpisode(created);
      return created;
    },
    updateEpisode(id: string, input: { number?: number; title?: string; description?: string; script?: string; visualNotes?: string }): Episode {
      const current = episode(id);
      if (input.number !== undefined) assertNumberFree(current.projectId, input.number, id);
      db.prepare('UPDATE episodes SET number = ?, title = ?, description = ?, script = ?, visual_notes = ?, updated_at = ? WHERE id = ?')
        .run(input.number ?? current.number, input.title ?? current.title, input.description ?? current.description,
          input.script ?? current.script, input.visualNotes ?? current.visualNotes, now(), id);
      const updated = episode(id);
      exportEpisode(updated);
      return updated;
    },
    deleteEpisode(id: string): void {
      const current = episode(id);
      assertNotRendering({ episodeId: id });
      db.prepare('DELETE FROM episodes WHERE id = ?').run(id);
      rmSync(episodeDir(current.projectId, id), { recursive: true, force: true, maxRetries: 3 });
    },

    /** The caller has checked that the bytes are an accepted WAV. */
    setEpisodeAudio(id: string, wav: Buffer): Episode {
      const current = episode(id);
      const temporary = join(layout.temp, randomUUID());
      writeFileSync(temporary, wav, { flush: true });
      renameSync(temporary, audioFile(current.projectId, id));
      db.prepare('UPDATE episodes SET updated_at = ? WHERE id = ?').run(now(), id);
      const updated = episode(id);
      exportEpisode(updated);
      return updated;
    },
    async readEpisodeAudio(id: string): Promise<Buffer> {
      const current = episode(id);
      if (!current.hasAudio) throw notFound('Episode audio');
      return readFile(audioFile(current.projectId, id));
    },

    /** One import at a time, to bound memory use. */
    importPackage(episodeId: string, zip: Buffer) {
      const result = importing.then(() => store(episodeId, zip));
      importing = result.catch(() => {});
      return result;
    },
    getPackage: packageRecord,
    listPackages(episodeId: string, query: PageQuery): Page<PackageRecord> {
      episode(episodeId);
      const result = page<PackageRow>(PACKAGE, 'packages', 'episode_id = ?', [episodeId], 'rowid', query);
      return { ...result, items: result.items.map(toPackage) };
    },
    listAssets(packageRecordId: string, query: PageQuery): Page<AssetRecord> {
      packageRecord(packageRecordId);
      return page<AssetRecord>('id, type, path, bytes, sha256, license', 'assets', 'package_record_id = ?', [packageRecordId], 'rowid', query);
    },

    /** Every entry of a stored package. Callers must not change the bytes. */
    packageFiles,
    /** The JSON documents of a stored package, as validated at import. */
    async documents(recordId: string) {
      const files = await packageFiles(recordId);
      const json = (path: string) => JSON.parse(Buffer.from(files.get(path)!).toString('utf8')) as unknown;
      const manifest = json('manifest.json') as PackageDocuments['manifest'];
      return {
        manifest,
        assetIndex: json(manifest.assetIndex),
        renderProfile: json(manifest.renderProfile),
        scenes: manifest.scenes.map((s) => json(s.path)),
        characters: manifest.characters.map((c) => json(c.path)),
      };
    },

    /** Character definitions of one package, as validated at import. */
    async listCharacters(recordId: string): Promise<unknown[]> {
      const files = await packageFiles(recordId);
      const json = (path: string) => JSON.parse(Buffer.from(files.get(path)!).toString('utf8')) as unknown;
      const manifest = json('manifest.json') as { characters?: { path: string }[] };
      return (manifest.characters ?? []).map((c) => json(c.path));
    },
    /** The bytes of one indexed asset. The path comes from the database, never from the request. */
    async readAsset(recordId: string, assetId: string): Promise<{ path: string; data: Buffer }> {
      const files = await packageFiles(recordId);
      const row = db.prepare('SELECT path FROM assets WHERE package_record_id = ? AND id = ?').get(recordId, assetId) as { path: string } | undefined;
      const data = row && files.get(row.path);
      if (!row || !data) throw notFound('Asset');
      return { path: row.path, data: Buffer.from(data) };
    },

    /** Run at startup, before requests. Never deletes user data: unknown folders are moved. */
    reconcile(): void {
      for (const name of readdirSync(layout.temp)) rmSync(join(layout.temp, name), { recursive: true, force: true });

      const setAside = (path: string) => {
        const target = join(layout.orphaned, randomUUID());
        renameSync(path, target);
        logger.warn({ from: path, to: target }, 'folder without a database record moved aside');
      };
      const sweep = (directory: string, known: ReadonlySet<string>) => {
        if (!existsSync(directory)) return;
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          if (entry.isDirectory() && !known.has(entry.name)) setAside(join(directory, entry.name));
        }
      };

      const projects = db.prepare(`SELECT ${PROJECT} FROM projects`).all() as Project[];
      sweep(layout.projects, new Set(projects.map((p) => p.id)));
      for (const p of projects) {
        exportProject(p);
        const episodes = db.prepare(`SELECT ${EPISODE} FROM episodes WHERE project_id = ?`).all(p.id) as Episode[];
        sweep(join(projectDir(p.id), 'episodes'), new Set(episodes.map((e) => e.id)));
        for (const e of episodes) {
          exportEpisode(e);
          const directory = join(episodeDir(p.id, e.id), 'packages');
          const ids = db.prepare('SELECT id FROM packages WHERE episode_id = ?').pluck().all(e.id) as string[];
          sweep(directory, new Set(ids));
          for (const id of ids) {
            if (!existsSync(join(directory, id, 'package.zip'))) logger.error({ packageRecordId: id }, 'stored package file is missing');
          }
        }
      }
    },
  };
}
