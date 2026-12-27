/**
 * Art direction (ADR-009): versioned standards documents, design asset identities
 * and visual references. Documents and versions are only ever inserted.
 */
import { randomUUID } from 'node:crypto';
import type { CanonicalLibrary } from '../canonical.js';
import type { Db } from '../db/database.js';
import { ApiError } from '../errors.js';
import type { Library } from '../library.js';

export const DOCUMENT_KINDS = ['studio', 'series', 'character', 'asset-category'] as const;
export const ASSET_KINDS = ['prop', 'background', 'location', 'vehicle', 'environment', 'decoration', 'effect', 'other'] as const;
export const PURPOSES = [
  'front', 'side', 'back', 'three-quarter', 'expression-sheet', 'pose-sheet', 'silhouette',
  'color', 'material', 'composition', 'lighting', 'style', 'general',
] as const;
export const SUBJECT_TYPES = ['studio', 'series', 'character', 'asset'] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export type SubjectType = (typeof SUBJECT_TYPES)[number];

export interface ArtContent {
  sections: Record<string, string>;
  palette: string[];
  requiredViews: string[];
  requiredParts: string[];
  allowedKinds: string[];
  /** Studio guide only: fields and sections a series may not override. */
  locked: string[];
  width: number | null;
  height: number | null;
  /** Character standards only. */
  approvedVersion: number | null;
}
export interface ArtDocument { kind: DocumentKind; subject: string; version: number; content: ArtContent }
export interface Reference {
  id: string; subjectType: SubjectType; subjectId: string; subjectVersion: number;
  sha256: string; extension: string; purpose: string; note: string; createdAt: string;
}
export interface DesignAsset {
  key: string; name: string; kind: string; description: string; createdAt: string;
  versions: { version: number; sha256: string; extension: string; type: string; bytes: number; license: string | null; note: string; createdAt: string }[];
}
export interface SharedCharacter {
  id: string; characterKey: string; name: string; description: string; references: string[];
  versions: { version: number; definition: Record<string, unknown>; assets: Record<string, string>; note: string }[];
}

export const emptyContent = (): ArtContent => ({
  sections: {}, palette: [], requiredViews: [], requiredParts: [], allowedKinds: [], locked: [],
  width: null, height: null, approvedVersion: null,
});

const LIST_FIELDS = ['palette', 'requiredViews', 'requiredParts', 'allowedKinds'] as const;
const SIZE_FIELDS = ['width', 'height'] as const;
const invalid = (message: string) => new ApiError(422, 'ART_INVALID', message);
const notFound = (what: string) => new ApiError(404, 'NOT_FOUND', `${what} not found`);

/** A series overrides the studio defaults, except for what the studio locked. */
export function mergeGuides(studio: ArtContent, series: ArtContent): ArtContent {
  const locked = new Set(studio.locked);
  const merged: ArtContent = { ...studio, sections: { ...studio.sections } };
  for (const [name, text] of Object.entries(series.sections)) if (text.trim() && !locked.has(name)) merged.sections[name] = text;
  for (const field of LIST_FIELDS) if (series[field].length > 0 && !locked.has(field)) merged[field] = series[field];
  for (const field of SIZE_FIELDS) if (series[field] !== null && !locked.has(field)) merged[field] = series[field];
  return merged;
}

export type Design = ReturnType<typeof createDesign>;

export function createDesign(db: Db, shared: CanonicalLibrary, library: Library) {
  const now = () => new Date().toISOString();

  /** The newest version, or an empty version 0 if nothing was saved yet. */
  function document(kind: DocumentKind, subject: string): ArtDocument {
    const row = db.prepare('SELECT version, content FROM art_documents WHERE kind = ? AND subject = ? ORDER BY version DESC LIMIT 1')
      .get(kind, subject) as { version: number; content: string } | undefined;
    return { kind, subject, version: row?.version ?? 0, content: row ? JSON.parse(row.content) as ArtContent : emptyContent() };
  }

  const effectiveGuide = (projectId: string): ArtContent =>
    mergeGuides(document('studio', '').content, document('series', projectId).content);

  const character = (id: string) => shared.character(id) as unknown as SharedCharacter;
  const characterByKey = (key: string): SharedCharacter | undefined => {
    const id = db.prepare('SELECT id FROM library_characters WHERE character_key = ?').pluck().get(key) as string | undefined;
    return id ? character(id) : undefined;
  };

  function checkSubject(kind: DocumentKind, subject: string): void {
    if (kind === 'studio' && subject !== '') throw invalid('The studio guide has no subject');
    if (kind === 'series') library.getProject(subject);
    if (kind === 'character') character(subject);
    if (kind === 'asset-category' && !(ASSET_KINDS as readonly string[]).includes(subject)) throw invalid('Unknown asset category');
  }

  function saveDocument(kind: DocumentKind, subject: string, baseVersion: number, content: ArtContent): ArtDocument {
    checkSubject(kind, subject);
    const current = document(kind, subject);
    if (current.version !== baseVersion) throw new ApiError(409, 'ART_VERSION_CONFLICT', 'The document changed. Reload before saving.');
    if (kind === 'series') {
      const studio = document('studio', '').content;
      const broken = studio.locked.filter((name) => (name in content.sections && content.sections[name]!.trim())
        || (LIST_FIELDS as readonly string[]).includes(name) && content[name as (typeof LIST_FIELDS)[number]].length > 0
        || (SIZE_FIELDS as readonly string[]).includes(name) && content[name as (typeof SIZE_FIELDS)[number]] !== null);
      if (broken.length > 0) throw invalid(`Locked by the studio guide: ${broken.join(', ')}`);
    }
    if (content.approvedVersion !== null
      && (kind !== 'character' || !character(subject).versions.some((v) => v.version === content.approvedVersion))) {
      throw invalid('The approved version does not exist');
    }
    if (current.version > 0 && JSON.stringify(current.content) === JSON.stringify(content)) return current;
    db.prepare('INSERT INTO art_documents VALUES (?, ?, ?, ?, ?)').run(kind, subject, current.version + 1, JSON.stringify(content), now());
    return document(kind, subject);
  }

  const picture = (sha256: string) => {
    const row = db.prepare('SELECT type FROM library_assets WHERE sha256 = ?').get(sha256) as { type: string } | undefined;
    if (!row) throw notFound('Library asset');
    if (row.type !== 'svg' && row.type !== 'image') throw invalid('Use a picture (svg, png or webp)');
  };

  function designAsset(key: string): DesignAsset {
    const row = db.prepare('SELECT key, name, kind, description, created_at AS createdAt FROM design_assets WHERE key = ?')
      .get(key) as Omit<DesignAsset, 'versions'> | undefined;
    if (!row) throw notFound('Design asset');
    const versions = db.prepare(`SELECT v.version, v.sha256, a.extension, a.type, a.bytes, a.license, v.note, v.created_at AS createdAt
      FROM design_asset_versions v JOIN library_assets a ON a.sha256 = v.sha256 WHERE v.asset_key = ? ORDER BY v.version`)
      .all(key) as DesignAsset['versions'];
    return { ...row, versions };
  }
  const listDesignAssets = () => (db.prepare('SELECT key FROM design_assets ORDER BY key').pluck().all() as string[]).map(designAsset);

  function addAssetVersion(key: string, sha256: string, note: string): DesignAsset {
    const current = designAsset(key);
    picture(sha256);
    if (current.versions.at(-1)?.sha256 === sha256) return current;
    db.prepare('INSERT INTO design_asset_versions VALUES (?, ?, ?, ?, ?)')
      .run(key, (current.versions.at(-1)?.version ?? 0) + 1, sha256, note, now());
    return designAsset(key);
  }

  function createDesignAsset(input: { key: string; name: string; kind: string; sha256: string; description?: string; note?: string }): DesignAsset {
    if (db.prepare('SELECT 1 FROM design_assets WHERE key = ?').get(input.key)) {
      throw new ApiError(409, 'ASSET_EXISTS', `"${input.key}" already exists. Add a new version to it.`);
    }
    picture(input.sha256);
    db.transaction(() => {
      db.prepare('INSERT INTO design_assets VALUES (?, ?, ?, ?, ?)').run(input.key, input.name, input.kind, input.description ?? '', now());
      addAssetVersion(input.key, input.sha256, input.note ?? '');
    })();
    return designAsset(input.key);
  }

  const REFERENCE = `r.id, r.subject_type AS subjectType, r.subject_id AS subjectId, r.subject_version AS subjectVersion,
    r.sha256, a.extension, r.purpose, r.note, r.created_at AS createdAt`;

  function listReferences(subjectType: SubjectType, subjectId: string): Reference[] {
    return db.prepare(`SELECT ${REFERENCE} FROM art_references r JOIN library_assets a ON a.sha256 = r.sha256
      WHERE r.subject_type = ? AND r.subject_id = ? ORDER BY r.subject_version, r.purpose, r.sha256`).all(subjectType, subjectId) as Reference[];
  }

  function addReference(input: { subjectType: SubjectType; subjectId: string; subjectVersion: number; sha256: string; purpose: string; note: string }): void {
    const { subjectType, subjectId, subjectVersion } = input;
    let versions: { version: number }[] = [];
    if (subjectType === 'studio') { if (subjectId !== '') throw invalid('The studio guide has no subject'); }
    else if (subjectType === 'series') library.getProject(subjectId);
    else versions = (subjectType === 'character' ? character(subjectId) : designAsset(subjectId)).versions;
    if (subjectVersion !== 0 && !versions.some((v) => v.version === subjectVersion)) throw notFound('Version');
    picture(input.sha256);
    db.prepare('INSERT OR IGNORE INTO art_references VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), subjectType, subjectId, subjectVersion, input.sha256, input.purpose, input.note, now());
  }

  return {
    document, saveDocument, effectiveGuide,
    character, characterByKey,
    designAsset, listDesignAssets, createDesignAsset, addAssetVersion,
    listReferences, addReference,
    removeReference(id: string): void {
      if (db.prepare('DELETE FROM art_references WHERE id = ?').run(id).changes === 0) throw notFound('Reference');
    },
    /** What the library pages need to show approval status. */
    status() {
      const approved: Record<string, number> = {};
      for (const id of db.prepare("SELECT DISTINCT subject FROM art_documents WHERE kind = 'character'").pluck().all() as string[]) {
        const version = document('character', id).content.approvedVersion;
        if (version !== null) approved[id] = version;
      }
      const assets: Record<string, string> = {};
      for (const a of listDesignAssets()) for (const v of a.versions) assets[v.sha256] = `${a.key} v${v.version}`;
      return { characters: approved, assets };
    },
  };
}
