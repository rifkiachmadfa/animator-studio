/**
 * The shared character and asset library (ADR-008). Asset files are content addressed
 * and never rewritten; character versions are only ever inserted.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkWav, validateCharacter, type AssetType } from '@cas/contracts';
import type { Db } from './db/database.js';
import { ApiError } from './errors.js';
import type { Library } from './library.js';
import { maxFileBytes } from './package/limits.js';
import { checkSignature } from './package/signatures.js';
import { checkSvg, SvgError } from './package/svg.js';
import type { DataLayout } from './paths.js';

const TYPES: Record<string, AssetType> = { svg: 'svg', png: 'image', webp: 'image', wav: 'audio', woff2: 'font' };

export interface AssetMeta { name: string; license?: string | null; category?: string; tags?: string[] }
export interface VersionInput { definition: Record<string, unknown>; assets: Record<string, string>; note?: string }
export interface CharacterMeta { name?: string; description?: string; tags?: string[]; references?: string[] }

const ASSET = 'sha256, name, type, extension, bytes, license, category, tags, created_at AS createdAt';
const CHARACTER = 'id, character_key AS characterKey, name, description, tags, reference_ids AS "references", created_at AS createdAt, updated_at AS updatedAt';
type Row = Record<string, unknown>;

const parse = (row: Row, ...keys: string[]): Row => {
  for (const key of keys) row[key] = JSON.parse(row[key] as string) as unknown;
  return row;
};
const notFound = (what: string) => new ApiError(404, 'NOT_FOUND', `${what} not found`);
const badAsset = (message: string) => new ApiError(422, 'ASSET_INVALID', message);
const cleanTags = (tags: string[] = []) => JSON.stringify([...new Set(tags.map((t) => t.trim()).filter(Boolean))]);
/** Key order must not make two equal definitions look different. */
const canonical = (value: unknown): string => JSON.stringify(value, (_, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);

/** The upload checks of ADR-008, shared with proposal import. */
export function checkAsset(data: Buffer, extension: string): AssetType {
  const type = TYPES[extension];
  const file = `asset.${extension}`;
  if (!type) throw badAsset('Use an svg, png, webp, wav or woff2 file');
  if (data.length === 0 || data.length > maxFileBytes(file)) throw badAsset('The file is empty or too large');
  try {
    if (type === 'svg') checkSvg(data);
    else if (type === 'audio') checkWav(data);
    else {
      const problem = checkSignature(file, data);
      if (problem) throw badAsset(problem.message);
    }
  } catch (error) {
    if (error instanceof SvgError || type === 'audio') throw badAsset((error as Error).message);
    throw error;
  }
  return type;
}

export type CanonicalLibrary = ReturnType<typeof createCanonicalLibrary>;

export function createCanonicalLibrary(db: Db, layout: DataLayout, library: Library) {
  const directory = join(layout.root, 'library');
  const now = () => new Date().toISOString();

  const asset = (sha256: string): Row => {
    const row = db.prepare(`SELECT ${ASSET} FROM library_assets WHERE sha256 = ?`).get(sha256) as Row | undefined;
    if (!row) throw notFound('Library asset');
    return parse(row, 'tags');
  };

  function addAsset(data: Buffer, extension: string, meta: AssetMeta): { record: Row; created: boolean } {
    const type = checkAsset(data, extension);
    const sha256 = createHash('sha256').update(data).digest('hex');
    if (db.prepare('SELECT 1 FROM library_assets WHERE sha256 = ?').get(sha256)) return { record: asset(sha256), created: false };
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const target = join(directory, `${sha256}.${extension}`);
    if (!existsSync(target)) {
      const temporary = join(layout.temp, randomUUID());
      writeFileSync(temporary, data, { flush: true });
      renameSync(temporary, target);
    }
    db.prepare('INSERT INTO library_assets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(sha256, meta.name, type, extension, data.length, meta.license ?? null, meta.category ?? '', cleanTags(meta.tags), now());
    return { record: asset(sha256), created: true };
  }

  const packageAsset = async (recordId: string, assetId: string) => {
    const { path, data } = await library.readAsset(recordId, assetId);
    const license = db.prepare('SELECT license FROM assets WHERE package_record_id = ? AND id = ?').pluck().get(recordId, assetId) as string | null;
    return addAsset(data, path.slice(path.lastIndexOf('.') + 1), { name: assetId, license });
  };

  const character = (id: string): Row => {
    const row = db.prepare(`SELECT ${CHARACTER} FROM library_characters WHERE id = ?`).get(id) as Row | undefined;
    if (!row) throw notFound('Library character');
    return parse(row, 'tags', 'references');
  };
  const versions = (id: string): Row[] => (db.prepare(
    'SELECT version, definition, assets, note, created_at AS createdAt FROM library_character_versions WHERE character_id = ? ORDER BY version',
  ).all(id) as Row[]).map((row) => parse(row, 'definition', 'assets'));

  function check({ definition, assets }: VersionInput): void {
    const types = new Map<string, AssetType>();
    for (const [localId, sha256] of Object.entries(assets)) types.set(localId, asset(sha256)['type'] as AssetType);
    const issues = validateCharacter(definition, types);
    if (issues.length > 0) {
      throw new ApiError(422, 'CHARACTER_INVALID', 'The character failed validation',
        issues.slice(0, 20).map((i) => ({ path: i.pointer, message: i.message })));
    }
  }

  /** Adds a version unless it equals the newest one. Existing versions are never touched. */
  function addVersion(id: string, input: VersionInput): boolean {
    const current = character(id);
    check(input);
    if (input.definition['id'] !== current['characterKey']) {
      throw new ApiError(409, 'CHARACTER_ID_MISMATCH', `The definition id must stay "${String(current['characterKey'])}"`);
    }
    const last = versions(id).at(-1);
    if (last && canonical([last['definition'], last['assets']]) === canonical([input.definition, input.assets])) return false;
    db.transaction(() => {
      db.prepare('INSERT INTO library_character_versions VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, Number(last?.['version'] ?? 0) + 1, JSON.stringify(input.definition), JSON.stringify(input.assets), input.note ?? '', now());
      db.prepare('UPDATE library_characters SET updated_at = ? WHERE id = ?').run(now(), id);
    })();
    return true;
  }

  function createCharacter(input: VersionInput & CharacterMeta): string {
    check(input);
    const key = input.definition['id'] as string;
    if (db.prepare('SELECT 1 FROM library_characters WHERE character_key = ?').get(key)) {
      throw new ApiError(409, 'CHARACTER_EXISTS', `"${key}" is already in the library. Add a new version to it.`);
    }
    const id = randomUUID();
    db.transaction(() => {
      db.prepare('INSERT INTO library_characters VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, key, input.name?.trim() || String(input.definition['name']), input.description ?? '', cleanTags(input.tags), '[]', now(), now());
      addVersion(id, input);
    })();
    return id;
  }

  const detail = (id: string) => ({
    ...character(id),
    versions: versions(id),
    episodes: db.prepare(`SELECT e.id AS episodeId, e.number, e.title, p.id AS projectId, p.name AS projectName, r.version
      FROM episode_characters r JOIN episodes e ON e.id = r.episode_id JOIN projects p ON p.id = e.project_id
      WHERE r.character_id = ? ORDER BY p.name, e.number`).all(id),
  });

  return {
    listAssets: () => (db.prepare(`SELECT ${ASSET} FROM library_assets ORDER BY name`).all() as Row[]).map((row) => parse(row, 'tags')),
    addAsset,
    importAsset: packageAsset,
    updateAsset(sha256: string, input: Partial<AssetMeta>) {
      const current = asset(sha256);
      db.prepare('UPDATE library_assets SET name = ?, license = ?, category = ?, tags = ? WHERE sha256 = ?').run(
        input.name ?? current['name'], input.license === undefined ? current['license'] : input.license,
        input.category ?? current['category'], cleanTags(input.tags ?? (current['tags'] as string[])), sha256);
      return asset(sha256);
    },
    async readAsset(sha256: string) {
      const extension = asset(sha256)['extension'] as string;
      return { extension, data: await readFile(join(directory, `${sha256}.${extension}`)) };
    },

    listCharacters: () => (db.prepare(`SELECT ${CHARACTER} FROM library_characters ORDER BY name`).all() as Row[])
      .map((row) => ({ ...parse(row, 'tags', 'references'), latest: versions(row['id'] as string).at(-1) })),
    character: detail,
    create: (input: VersionInput & CharacterMeta) => detail(createCharacter(input)),
    newVersion(id: string, input: VersionInput) {
      const created = addVersion(id, input);
      return { record: detail(id), created };
    },
    /** New identity, or a new version of the character with the same id. */
    async importCharacter(recordId: string, characterKey: string) {
      const definition = (await library.listCharacters(recordId) as VersionInput['definition'][]).find((c) => c['id'] === characterKey);
      if (!definition) throw notFound('Character in this package');
      const parts = definition['parts'] as { variants: Record<string, string> }[];
      const assets: Record<string, string> = {};
      for (const localId of new Set(parts.flatMap((p) => Object.values(p.variants)))) {
        assets[localId] = (await packageAsset(recordId, localId)).record['sha256'] as string;
      }
      const input = { definition, assets, note: 'Added from a package' };
      const id = db.prepare('SELECT id FROM library_characters WHERE character_key = ?').pluck().get(characterKey) as string | undefined;
      if (!id) return { record: detail(createCharacter(input)), created: true };
      const created = addVersion(id, input);
      return { record: detail(id), created };
    },
    update(id: string, input: CharacterMeta) {
      const current = character(id);
      for (const sha256 of input.references ?? []) {
        if (!['svg', 'image'].includes(asset(sha256)['type'] as string)) throw badAsset('A visual reference must be a picture');
      }
      db.prepare('UPDATE library_characters SET name = ?, description = ?, tags = ?, reference_ids = ?, updated_at = ? WHERE id = ?').run(
        input.name ?? current['name'], input.description ?? current['description'], cleanTags(input.tags ?? (current['tags'] as string[])),
        JSON.stringify(input.references ?? current['references']), now(), id);
      return detail(id);
    },

    /** An episode pins one version; it moves only when asked. */
    pin(episodeId: string, characterId: string, version: number) {
      library.getEpisode(episodeId);
      if (!db.prepare('SELECT 1 FROM library_character_versions WHERE character_id = ? AND version = ?').get(characterId, version)) {
        throw notFound('Character version');
      }
      db.prepare(`INSERT INTO episode_characters VALUES (?, ?, ?)
        ON CONFLICT (episode_id, character_id) DO UPDATE SET version = excluded.version`).run(episodeId, characterId, version);
      return detail(characterId);
    },
    unpin(episodeId: string, characterId: string) {
      db.prepare('DELETE FROM episode_characters WHERE episode_id = ? AND character_id = ?').run(episodeId, characterId);
    },
  };
}
