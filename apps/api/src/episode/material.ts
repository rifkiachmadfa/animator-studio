/**
 * What one episode is produced from: the approved characters and assets of its
 * project, and the SFX catalog, font and example that ship with CAS. The export
 * sends exactly this, and the import check compares a package against it.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Design, DesignAsset, SharedCharacter } from '../art/design.js';
import type { Proposals } from '../art/proposals.js';
import type { Db } from '../db/database.js';
import { ApiError } from '../errors.js';
import { findRepositoryRoot } from '../paths.js';

export const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

export interface EpisodeCharacter { record: SharedCharacter; version: SharedCharacter['versions'][number] }
export interface Material { characters: EpisodeCharacter[]; assets: DesignAsset[] }

/** Keys of the characters and assets approved in this project. */
export async function projectKeys(proposals: Proposals, projectId: string): Promise<Set<string>> {
  return new Set((await proposals.owners()).filter((o) => o.projectId === projectId).map((o) => o.key));
}

export async function episodeMaterial(db: Db, design: Design, proposals: Proposals, projectId: string, episodeId: string): Promise<Material> {
  // Only what was approved in this project, plus characters pinned to this episode by hand.
  // Art that no project claims stays out: it may belong to another series.
  const mine = await projectKeys(proposals, projectId);

  const pins = new Map((db.prepare('SELECT character_id AS id, version FROM episode_characters WHERE episode_id = ?').all(episodeId) as
    { id: string; version: number }[]).map((p) => [p.id, p.version]));
  const ids = db.prepare('SELECT id FROM library_characters ORDER BY character_key').pluck().all() as string[];
  const characters = ids.map((id) => design.character(id)).filter((c) => pins.has(c.id) || mine.has(c.characterKey)).map((record) => {
    const chosen = pins.get(record.id) ?? design.document('character', record.id).content.approvedVersion ?? record.versions.at(-1)!.version;
    return { record, version: record.versions.find((v) => v.version === chosen)! };
  });
  return { characters, assets: design.listDesignAssets().filter((a) => mine.has(a.key)) };
}

/** Folder of the CAS checkout: schemas, SFX catalog, caption font and example package. */
export function repositoryRoot(): string {
  const root = findRepositoryRoot(dirname(fileURLToPath(import.meta.url)));
  if (!root) throw new ApiError(500, 'CONTRACT_UNAVAILABLE', 'The package contract files were not found');
  return root;
}

/** Every file below a folder as relative `/` paths, in a fixed order. */
export function listFiles(folder: string, prefix = ''): string[] {
  return readdirSync(join(folder, prefix), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listFiles(folder, `${prefix}${e.name}/`) : [`${prefix}${e.name}`]))
    .sort();
}

interface IndexEntry { id: string; type: string; path: string; sha256: string; bytes: number; license?: string }

export function captionFonts(root: string): IndexEntry[] {
  const index = JSON.parse(readFileSync(join(root, 'cas-first-horror', 'assets.json'), 'utf8')) as { assets: IndexEntry[] };
  return index.assets.filter((a) => a.type === 'font');
}

/** assetId to the hashes of all its catalog versions. */
export function sfxHashes(root: string): Map<string, Set<string>> {
  const catalog = JSON.parse(readFileSync(join(root, 'production', 'sfx-library', 'catalog.json'), 'utf8')) as
    { assets: { assetId: string; versions: { sha256: string }[] }[] };
  return new Map(catalog.assets.map((a) => [a.assetId, new Set(a.versions.map((v) => v.sha256))]));
}

export const RATIOS = { '9:16': { width: 1080, height: 1920, line: 26 }, '16:9': { width: 1920, height: 1080, line: 48 } } as const;
export type OutputRatio = keyof typeof RATIOS;

export function packageId(projectName: string, episodeNumber: number, ratio: OutputRatio): string {
  const slug = projectName.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 40).replace(/-+$/, '') || 'series';
  return `${slug}-e${String(episodeNumber).padStart(2, '0')}-${ratio.replace(':', 'x')}`;
}
