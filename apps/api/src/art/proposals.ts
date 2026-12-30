/**
 * Proposals from Claude (docs/ASSET_PROPOSALS.md). A proposal ZIP is kept apart from the
 * library; only an item the owner approves is copied into it.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseStrictJson, validateCharacter, type AssetType } from '@cas/contracts';
import { checkAsset, type CanonicalLibrary } from '../canonical.js';
import type { Db } from '../db/database.js';
import { ApiError } from '../errors.js';
import type { Library } from '../library.js';
import { SafetyError } from '../package/limits.js';
import { readZip } from '../package/zip.js';
import type { DataLayout } from '../paths.js';
import { ASSET_KINDS, PURPOSES, type Design, type SubjectType } from './design.js';
import { EXPRESSIONS, PARTS } from './identity.js';
import { checkStyle, type Picture } from './style.js';

type Files = ReadonlyMap<string, Uint8Array>;
type Item = Record<string, unknown>;
export interface Diagnostic { level: 'error' | 'warning'; code: string; message: string }
export type Decision = 'approve' | 'reject' | 'revise';

const ID = /^[a-z][a-z0-9_-]{0,63}$/;
const FIELDS: Record<string, readonly string[]> = {
  'existing-asset': ['assetId', 'version', 'sha256'],
  'existing-character': ['characterId', 'version'],
  'new-asset': ['assetId', 'name', 'assetKind', 'file', 'sha256', 'license', 'description', 'references'],
  'asset-change': ['assetId', 'baseVersion', 'proposedVersion', 'description', 'file', 'sha256', 'license', 'references'],
  'new-character': ['definition', 'assets', 'license', 'description', 'references'],
  'character-change': ['characterId', 'baseVersion', 'proposedVersion', 'description', 'definition', 'assets', 'license', 'references'],
  reference: ['target', 'file', 'license', 'purpose', 'note'],
  'episode-variant': ['of', 'baseVersion', 'description', 'files', 'license'],
};
const CLASSIFICATION: Record<string, string> = {
  'existing-asset': 'existing', 'existing-character': 'existing', 'new-asset': 'new-asset', 'new-character': 'new-character',
  'asset-change': 'modified-asset', 'character-change': 'modified-character', reference: 'reference', 'episode-variant': 'variant',
};

const bad = (message: string) => new ApiError(422, 'PROPOSAL_INVALID', message);
const notFound = (what: string) => new ApiError(404, 'NOT_FOUND', `${what} not found`);
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const object = (value: unknown): value is Item => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const extensionOf = (path: string) => path.slice(path.lastIndexOf('.') + 1);

interface ReferenceInput { file: string; purpose: string; note: string }
interface Evaluated {
  diagnostics: Diagnostic[];
  /** Picture files the item would add, by path in the ZIP. */
  files: string[];
  definition?: Record<string, unknown>;
  /** Character art: local asset id to a ZIP path or a library hash. */
  assets: Record<string, { path: string } | { sha256: string }>;
  references: ReferenceInput[];
}

export type Proposals = ReturnType<typeof createProposals>;

export function createProposals(db: Db, layout: DataLayout, shared: CanonicalLibrary, library: Library, design: Design) {
  const directory = join(layout.root, 'proposals');
  const now = () => new Date().toISOString();
  const libraryType = (sha256: string) =>
    db.prepare('SELECT type FROM library_assets WHERE sha256 = ?').pluck().get(sha256) as AssetType | undefined;
  const assetExists = (key: string) => db.prepare('SELECT 1 FROM design_assets WHERE key = ?').get(key) !== undefined;

  /** Checks one item against the current library. Used at import and again at approval. */
  function evaluate(item: Item, files: Files): Evaluated {
    const out: Evaluated = { diagnostics: [], files: [], assets: {}, references: [] };
    const error = (code: string, message: string) => void out.diagnostics.push({ level: 'error', code, message });
    const warn = (code: string, message: string) => void out.diagnostics.push({ level: 'warning', code, message });
    const type = text(item['type']);
    const known = FIELDS[type];
    if (!known) { error('ITEM_TYPE', `Unknown item type "${type}"`); return out; }
    for (const key of Object.keys(item)) if (key !== 'type' && !known.includes(key)) error('ITEM_FIELD', `Unknown field "${key}"`);

    const license = () => { if (!text(item['license']).trim()) error('LICENSE_MISSING', 'New files need a source and license'); };
    function file(path: unknown, pictureOnly: boolean, expected?: unknown): void {
      const data = typeof path === 'string' ? files.get(path) : undefined;
      if (typeof path !== 'string' || !data) return error('FILE_MISSING', `File "${text(path)}" is not in the proposal`);
      try {
        const kind = checkAsset(Buffer.from(data), extensionOf(path));
        if (pictureOnly && kind !== 'svg' && kind !== 'image') return error('FILE_INVALID', `"${path}" is not a picture`);
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        return error('FILE_INVALID', `${path}: ${e.message}`);
      }
      if (expected !== undefined && expected !== sha(data)) return error('HASH_MISMATCH', `"${path}" does not match its sha256`);
      out.files.push(path);
    }
    function references(): void {
      const list = item['references'] ?? [];
      if (!Array.isArray(list)) return error('REFERENCES_INVALID', '"references" must be a list');
      if (list.length > 0) license();
      for (const r of list) {
        if (!object(r) || !(PURPOSES as readonly string[]).includes(text(r['purpose']))) { error('REFERENCES_INVALID', 'A reference needs a file and a known purpose'); continue; }
        file(r['file'], true);
        out.references.push({ file: text(r['file']), purpose: text(r['purpose']), note: text(r['note']).slice(0, 2000) });
      }
    }
    function versions(latest: number | undefined): void {
      const base = item['baseVersion'];
      if (!Number.isInteger(base) || latest === undefined || (base as number) < 1 || (base as number) > latest) return error('VERSION_UNKNOWN', `Unknown base version ${String(base)}`);
      if (base !== latest) return error('VERSION_CONFLICT', `Base version ${String(base)} is stale; the latest is ${latest}`);
      if (item['proposedVersion'] !== latest + 1) error('VERSION_CONFLICT', `proposedVersion must be ${latest + 1}`);
      if (!text(item['description']).trim()) error('DESCRIPTION_MISSING', 'Describe the change');
    }
    function characterContent(): void {
      let definition = item['definition'];
      if (typeof definition === 'string') {
        const data = files.get(definition);
        if (!data) return error('FILE_MISSING', `File "${definition}" is not in the proposal`);
        try { definition = parseStrictJson(data); } catch (e) { return error('FILE_INVALID', (e as Error).message); }
      }
      if (!object(definition) || !object(item['assets'])) return error('CHARACTER_INVALID', 'A character needs "definition" and "assets"');
      const types = new Map<string, AssetType>();
      for (const [localId, source] of Object.entries(item['assets'] as Item)) {
        if (typeof source === 'string') {
          const before = out.files.length;
          file(source, true);
          if (out.files.length > before) { types.set(localId, extensionOf(source) === 'svg' ? 'svg' : 'image'); out.assets[localId] = { path: source }; }
        } else {
          const hash = object(source) ? text(source['sha256']) : '';
          const found = libraryType(hash);
          if (!found) error('REF_ASSET_UNKNOWN', `Asset "${localId}" refers to an unknown library file`);
          else { types.set(localId, found); out.assets[localId] = { sha256: hash }; }
        }
      }
      const issues = validateCharacter(definition, types);
      for (const i of issues.slice(0, 20)) error(i.code, `${i.pointer} ${i.message}`.trim());
      if (issues.length === 0) out.definition = definition;
    }

    if (type === 'existing-asset') {
      const key = text(item['assetId']);
      if (!assetExists(key)) error('ASSET_UNKNOWN', `Unknown asset "${key}"`);
      else {
        const found = design.designAsset(key).versions.find((v) => v.version === item['version']);
        if (!found) error('VERSION_UNKNOWN', `"${key}" has no version ${String(item['version'])}`);
        else if (item['sha256'] !== undefined && item['sha256'] !== found.sha256) error('HASH_MISMATCH', 'sha256 differs from the library');
      }
    } else if (type === 'existing-character') {
      const found = design.characterByKey(text(item['characterId']));
      if (!found) error('ASSET_UNKNOWN', `Unknown character "${text(item['characterId'])}"`);
      else if (!found.versions.some((v) => v.version === item['version'])) error('VERSION_UNKNOWN', `No version ${String(item['version'])}`);
    } else if (type === 'new-asset') {
      const key = text(item['assetId']);
      if (!ID.test(key)) error('ID_INVALID', 'assetId must be a lowercase id');
      else if (assetExists(key)) error('DUPLICATE_ASSET', `"${key}" already exists. Send an asset-change.`);
      if (!(ASSET_KINDS as readonly string[]).includes(text(item['assetKind']))) error('CATEGORY_UNKNOWN', 'Unknown assetKind');
      if (!text(item['name']).trim()) error('METADATA_MISSING', 'name is required');
      license();
      file(item['file'], true, item['sha256']);
      references();
    } else if (type === 'asset-change') {
      const key = text(item['assetId']);
      const current = assetExists(key) ? design.designAsset(key) : undefined;
      if (!current) error('ASSET_UNKNOWN', `Unknown asset "${key}"`);
      versions(current?.versions.at(-1)?.version);
      license();
      file(item['file'], true, item['sha256']);
      const data = files.get(text(item['file']));
      if (data && current?.versions.at(-1)?.sha256 === sha(data)) error('DUPLICATE_ASSET', 'The file is identical to the current version');
      references();
    } else if (type === 'new-character') {
      license();
      characterContent();
      if (out.definition) {
        const { expressions, parts } = out.definition;
        const names = object(expressions) ? Object.keys(expressions) : [];
        const ids = Array.isArray(parts) ? parts.map((p) => (object(p) ? text(p['id']) : '')) : [];
        const noExpression = EXPRESSIONS.filter((e) => !names.includes(e));
        const noPart = PARTS.filter((p) => !ids.includes(p));
        if (noExpression.length > 0) warn('IDENTITY_EXPRESSIONS', `Missing expressions: ${noExpression.join(', ')}`);
        if (noPart.length > 0) warn('IDENTITY_PARTS', `Missing parts (fine if not visible): ${noPart.join(', ')}`);
      }
      const key = text(out.definition?.['id']);
      if (key && design.characterByKey(key)) error('DUPLICATE_ASSET', `Character "${key}" already exists. Send a character-change.`);
      references();
    } else if (type === 'character-change') {
      const current = design.characterByKey(text(item['characterId']));
      if (!current) error('ASSET_UNKNOWN', `Unknown character "${text(item['characterId'])}"`);
      versions(current?.versions.at(-1)?.version);
      license();
      characterContent();
      if (out.definition && out.definition['id'] !== item['characterId']) error('CHARACTER_ID_MISMATCH', 'The definition id must not change');
      references();
    } else if (type === 'reference') {
      license();
      file(item['file'], true);
      const target = item['target'];
      if (!(PURPOSES as readonly string[]).includes(text(item['purpose']))) error('REFERENCES_INVALID', 'Unknown purpose');
      else out.references.push({ file: text(item['file']), purpose: text(item['purpose']), note: text(item['note']).slice(0, 2000) });
      const kind = object(target) ? text(target['type']) : '';
      const id = object(target) ? text(target['id']) : '';
      if (kind === 'character' && !design.characterByKey(id)) error('ASSET_UNKNOWN', `Unknown character "${id}"`);
      else if (kind === 'asset' && !assetExists(id)) error('ASSET_UNKNOWN', `Unknown asset "${id}"`);
      else if (!['studio', 'series', 'character', 'asset'].includes(kind)) error('REFERENCES_INVALID', 'Unknown target');
    } else {
      const of = item['of'];
      const character = object(of) && text(of['characterId']) ? design.characterByKey(text(of['characterId'])) : undefined;
      const key = object(of) ? text(of['assetId']) : '';
      const found = character ?? (key && assetExists(key) ? design.designAsset(key) : undefined);
      if (!found) error('ASSET_UNKNOWN', 'A variant must name an existing character or asset in "of"');
      else if (!found.versions.some((v) => v.version === item['baseVersion'])) error('VERSION_UNKNOWN', `Unknown base version ${String(item['baseVersion'])}`);
      if (!text(item['description']).trim()) error('DESCRIPTION_MISSING', 'Describe the variant');
      const list = Array.isArray(item['files']) ? item['files'] : [];
      if (list.length === 0) warn('NO_FILES', 'The variant has no picture to review');
      else license();
      for (const path of list) file(path, true);
    }
    return out;
  }

  function parse(files: Files): { title: string; items: Item[] } {
    const data = files.get('proposal.json');
    if (!data) throw bad('proposal.json is missing');
    let proposal: unknown;
    try { proposal = parseStrictJson(data); } catch (e) { throw bad(`proposal.json: ${(e as Error).message}`); }
    if (!object(proposal) || proposal['proposalVersion'] !== '1.0') throw bad('proposalVersion must be "1.0"');
    if (!/^1\.0\./.test(text(proposal['packageSchemaVersion']))) throw bad('Incompatible packageSchemaVersion; CAS supports 1.0.x');
    const items = proposal['items'];
    if (!Array.isArray(items) || items.length === 0 || items.length > 200 || !items.every(object)) throw bad('"items" must hold 1 to 200 objects');
    return { title: text(proposal['title']).slice(0, 200) || 'Untitled proposal', items: items as Item[] };
  }

  async function open(zip: Buffer): Promise<Files> {
    try {
      return (await readZip(zip)).files;
    } catch (e) {
      if (e instanceof SafetyError) throw bad(`${e.code} ${e.file}: ${e.message}`);
      throw e;
    }
  }

  const header = (id: string) => {
    const row = db.prepare('SELECT id, project_id AS projectId, zip_sha256 AS zipSha256, title, created_at AS createdAt FROM art_proposals WHERE id = ?')
      .get(id) as { id: string; projectId: string; zipSha256: string; title: string; createdAt: string } | undefined;
    if (!row) throw notFound('Proposal');
    return row;
  };
  const filesOf = async (id: string) => open(await readFile(join(directory, `${header(id).zipSha256}.zip`)));
  const rows = (id: string) => (db.prepare(`SELECT ordinal, classification, data, diagnostics, status, comment, decided_at AS decidedAt
    FROM art_proposal_items WHERE proposal_id = ? ORDER BY ordinal`).all(id) as
    { ordinal: number; classification: string; data: string; diagnostics: string; status: string; comment: string; decidedAt: string | null }[])
    .map((r) => ({ ...r, data: JSON.parse(r.data) as Item, diagnostics: JSON.parse(r.diagnostics) as Diagnostic[] }));

  /** What an item is about, to find the same subject twice in one proposal. */
  const subjectOf = (item: Item, evaluated: Evaluated): string => {
    const type = text(item['type']);
    const id = text(item['assetId'] ?? item['characterId'] ?? evaluated.definition?.['id']);
    if (!id || type.startsWith('existing')) return '';
    return `${type.includes('character') ? 'character' : 'asset'}:${id}`;
  };

  async function importZip(projectId: string, zip: Buffer): Promise<{ id: string; created: boolean }> {
    library.getProject(projectId);
    const files = await open(zip);
    const proposal = parse(files);
    const zipSha256 = sha(zip);
    const same = db.prepare('SELECT id FROM art_proposals WHERE project_id = ? AND zip_sha256 = ?').pluck().get(projectId, zipSha256) as string | undefined;
    if (same) {
      // Importing a removed proposal again brings it back.
      db.prepare('UPDATE art_proposals SET hidden_at = NULL WHERE id = ?').run(same);
      return { id: same, created: false };
    }
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const target = join(directory, `${zipSha256}.zip`);
    if (!existsSync(target)) {
      const temporary = join(layout.temp, randomUUID());
      writeFileSync(temporary, zip, { flush: true });
      renameSync(temporary, target);
    }
    const id = randomUUID();
    const seen = new Set<string>();
    db.transaction(() => {
      db.prepare('INSERT INTO art_proposals (id, project_id, zip_sha256, title, created_at) VALUES (?, ?, ?, ?, ?)').run(id, projectId, zipSha256, proposal.title, now());
      proposal.items.forEach((item, ordinal) => {
        const evaluated = evaluate(item, files);
        const subject = subjectOf(item, evaluated);
        if (subject && seen.has(subject)) evaluated.diagnostics.push({ level: 'error', code: 'DUPLICATE_ITEM', message: `${subject} appears twice` });
        seen.add(subject);
        const failed = evaluated.diagnostics.some((d) => d.level === 'error');
        const type = text(item['type']);
        const status = failed ? 'invalid' : type.startsWith('existing') ? 'resolved' : 'pending';
        db.prepare('INSERT INTO art_proposal_items VALUES (?, ?, ?, ?, ?, ?, ?, NULL)')
          .run(id, ordinal, CLASSIFICATION[type] ?? 'unknown', JSON.stringify(item), JSON.stringify(evaluated.diagnostics), status, '');
      });
    })();
    return { id, created: true };
  }

  const fileUrl = (id: string, path: string) => `/v1/art/proposals/${id}/files?path=${encodeURIComponent(path)}`;
  const contentUrl = (sha256: string) => `/v1/library/assets/${sha256}/content`;

  /** Everything the comparison view needs: proposed, current, approved references and style checks. */
  function preview(id: string, projectId: string, item: Item, files: Files) {
    const evaluated = evaluate(item, files);
    const type = text(item['type']);
    const target = object(item['target']) ? item['target'] : object(item['of']) ? item['of'] : undefined;
    const characterKey = text(item['characterId'] ?? (target?.['type'] === 'character' ? target['id'] : target?.['characterId']) ?? evaluated.definition?.['id']);
    const assetKey = text(item['assetId'] ?? (target?.['type'] === 'asset' ? target['id'] : target?.['assetId']));
    const character = characterKey ? design.characterByKey(characterKey) : undefined;
    const asset = assetKey && assetExists(assetKey) ? design.designAsset(assetKey) : undefined;

    const proposed = {
      files: evaluated.files.map((path) => ({ label: path, url: fileUrl(id, path) })),
      definition: evaluated.definition,
      assetUrls: Object.fromEntries(Object.entries(evaluated.assets).map(([k, v]) => [k, 'path' in v ? fileUrl(id, v.path) : contentUrl(v.sha256)])),
    };
    let current: { version: number; files: { label: string; url: string }[]; definition?: unknown; assetUrls?: Record<string, string> } | undefined;
    if (character) {
      const v = character.versions.at(-1)!;
      const assetUrls = Object.fromEntries(Object.entries(v.assets).map(([k, hash]) => [k, contentUrl(hash)]));
      current = { version: v.version, definition: v.definition, assetUrls, files: Object.entries(assetUrls).map(([label, url]) => ({ label, url })) };
    } else if (asset) {
      const v = asset.versions.at(-1)!;
      current = { version: v.version, files: [{ label: `${asset.key} v${v.version}`, url: contentUrl(v.sha256) }] };
    }

    const existing = [
      ...design.listReferences('studio', ''), ...design.listReferences('series', projectId),
      ...character ? design.listReferences('character', character.id) : [],
      ...asset ? design.listReferences('asset', asset.key) : [],
    ];
    const references = [
      ...existing.map((r) => ({ label: `${r.subjectType}: ${r.purpose}`, url: contentUrl(r.sha256) })),
      ...(character?.references ?? []).map((hash) => ({ label: 'character: general', url: contentUrl(hash) })),
    ];

    let style: ReturnType<typeof checkStyle> = [];
    if (['new-asset', 'asset-change', 'new-character', 'character-change'].includes(type)) {
      const picture = (path: string): Picture => ({ extension: extensionOf(path), data: Buffer.from(files.get(path)!) });
      const isCharacter = type.includes('character');
      const kind = text(item['assetKind']) || asset?.kind || '';
      style = checkStyle({
        guide: design.effectiveGuide(projectId),
        standard: isCharacter ? design.document('character', character?.id ?? '').content : design.document('asset-category', kind).content,
        pictures: evaluated.files.filter((p) => !evaluated.references.some((r) => r.file === p)).map(picture),
        referencePurposes: new Set([
          ...evaluated.references.map((r) => r.purpose),
          ...(isCharacter && character ? design.listReferences('character', character.id) : asset ? design.listReferences('asset', asset.key) : []).map((r) => r.purpose),
        ]),
        ...(isCharacter ? (evaluated.definition ? { definition: evaluated.definition } : {}) : { assetKind: kind }),
      });
    }
    return { proposed, current, references, style };
  }

  /** The owner approving a character approves that design version. */
  function approveDesign(id: string, version: number): void {
    const current = design.document('character', id);
    design.saveDocument('character', id, current.version, { ...current.content, approvedVersion: version });
  }

  /** Copies an approved item into the library. Runs inside one transaction. */
  function apply(projectId: string, item: Item, evaluated: Evaluated, files: Files): void {
    const type = text(item['type']);
    const license = text(item['license']).trim();
    const store = (path: string) =>
      shared.addAsset(Buffer.from(files.get(path)!), extensionOf(path), { name: path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.')), license })
        .record['sha256'] as string;
    const attach = (subjectType: SubjectType, subjectId: string, subjectVersion: number) => {
      for (const r of evaluated.references) {
        design.addReference({ subjectType, subjectId, subjectVersion, sha256: store(r.file), purpose: r.purpose, note: r.note });
      }
    };
    const assets = () => Object.fromEntries(Object.entries(evaluated.assets).map(([k, v]) => [k, 'path' in v ? store(v.path) : v.sha256]));
    const description = text(item['description']).slice(0, 2000);

    if (type === 'new-asset') {
      const key = text(item['assetId']);
      design.createDesignAsset({ key, name: text(item['name']).slice(0, 200), kind: text(item['assetKind']), description, sha256: store(text(item['file'])) });
      attach('asset', key, 1);
    } else if (type === 'asset-change') {
      const key = text(item['assetId']);
      const record = design.addAssetVersion(key, store(text(item['file'])), description);
      attach('asset', key, record.versions.at(-1)!.version);
    } else if (type === 'new-character') {
      shared.create({ definition: evaluated.definition!, assets: assets(), note: 'Approved proposal', description });
      const { id } = design.characterByKey(text(evaluated.definition!['id']))!;
      attach('character', id, 1);
      approveDesign(id, 1);
    } else if (type === 'character-change') {
      const current = design.characterByKey(text(item['characterId']))!;
      const { created } = shared.newVersion(current.id, { definition: evaluated.definition!, assets: assets(), note: description });
      if (!created) throw new ApiError(409, 'PROPOSAL_STALE', 'The character is identical to its current version');
      attach('character', current.id, Number(item['proposedVersion']));
      approveDesign(current.id, Number(item['proposedVersion']));
    } else if (type === 'reference') {
      const target = item['target'] as Item;
      const kind = text(target['type']) as SubjectType;
      const id = kind === 'studio' ? '' : kind === 'series' ? projectId
        : kind === 'character' ? design.characterByKey(text(target['id']))!.id : text(target['id']);
      attach(kind, id, 0);
    }
    // An episode variant is a recorded decision only: it never changes the canonical library.
  }

  return {
    importZip,
    /** Which project approved which character or asset. The library itself is shared by all projects. */
    async owners(): Promise<{ projectId: string; key: string }[]> {
      const approved = db.prepare(`SELECT p.id, p.project_id AS projectId, i.data FROM art_proposal_items i
        JOIN art_proposals p ON p.id = i.proposal_id WHERE i.status = 'approved' ORDER BY p.id, i.ordinal`).all() as
        { id: string; projectId: string; data: string }[];
      const zips = new Map<string, Files>();
      const out: { projectId: string; key: string }[] = [];
      for (const row of approved) {
        const item = JSON.parse(row.data) as Item;
        let definition = item['definition'];
        // A definition may be a file of the proposal rather than an inline object.
        if (typeof definition === 'string') {
          if (!zips.has(row.id)) zips.set(row.id, await filesOf(row.id));
          const data = zips.get(row.id)!.get(definition);
          definition = data && parseStrictJson(data);
        }
        const key = text(item['assetId'] ?? item['characterId'] ?? (object(definition) ? definition['id'] : ''));
        if (key) out.push({ projectId: row.projectId, key });
      }
      return out;
    },
    list(projectId: string) {
      library.getProject(projectId);
      return db.prepare(`SELECT p.id, p.title, p.created_at AS createdAt,
        SUM(i.status = 'pending') AS pending, SUM(i.status = 'invalid') AS invalid, COUNT(*) AS items
        FROM art_proposals p JOIN art_proposal_items i ON i.proposal_id = p.id
        WHERE p.project_id = ? AND p.hidden_at IS NULL GROUP BY p.id ORDER BY p.created_at DESC, p.id`).all(projectId);
    },
    /**
     * Removes an import from the list. The library is never touched. A proposal with approved items
     * is only hidden, because those items record which project owns the art (see owners).
     */
    remove(id: string): void {
      const { zipSha256 } = header(id);
      if (db.prepare("SELECT 1 FROM art_proposal_items WHERE proposal_id = ? AND status = 'approved'").get(id)) {
        db.prepare('UPDATE art_proposals SET hidden_at = ? WHERE id = ?').run(now(), id);
        return;
      }
      db.prepare('DELETE FROM art_proposals WHERE id = ?').run(id);
      // The same ZIP may have been imported into another project.
      if (!db.prepare('SELECT 1 FROM art_proposals WHERE zip_sha256 = ?').get(zipSha256)) {
        rmSync(join(directory, `${zipSha256}.zip`), { force: true });
      }
    },
    async detail(id: string) {
      const proposal = header(id);
      const files = await filesOf(id);
      return {
        id, projectId: proposal.projectId, title: proposal.title, createdAt: proposal.createdAt,
        items: rows(id).map((row) => ({ ...row, preview: preview(id, proposal.projectId, row.data, files) })),
      };
    },
    async readFile(id: string, path: string): Promise<{ extension: string; data: Buffer }> {
      const data = (await filesOf(id)).get(path);
      if (!data || path.endsWith('.json')) throw notFound('Proposal file');
      return { extension: extensionOf(path), data: Buffer.from(data) };
    },
    async decide(id: string, ordinal: number, decision: Decision, comment: string) {
      const proposal = header(id);
      const files = await filesOf(id);
      // No await from here on, so the check and the change see the same library.
      db.transaction(() => {
        const row = rows(id).find((r) => r.ordinal === ordinal);
        if (!row) throw notFound('Proposal item');
        if (row.status !== 'pending' && row.status !== 'revision' && !(row.status === 'invalid' && decision === 'reject')) {
          throw new ApiError(409, 'PROPOSAL_DECIDED', `The item is ${row.status}`);
        }
        if (decision === 'approve') {
          const evaluated = evaluate(row.data, files);
          const errors = evaluated.diagnostics.filter((d) => d.level === 'error');
          if (errors.length > 0) {
            throw new ApiError(409, 'PROPOSAL_STALE', 'The item no longer passes its checks', errors.map((e) => ({ path: e.code, message: e.message })));
          }
          apply(proposal.projectId, row.data, evaluated, files);
        }
        const status = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'revision';
        db.prepare('UPDATE art_proposal_items SET status = ?, comment = ?, decided_at = ? WHERE proposal_id = ? AND ordinal = ?')
          .run(status, comment, now(), id, ordinal);
      })();
      return this.detail(id);
    },
    /** Approves every item still waiting. One that fails stays pending and is reported. */
    async approveAll(id: string) {
      header(id);
      const failures: { ordinal: number; message: string }[] = [];
      for (const { ordinal } of rows(id).filter((r) => r.status === 'pending')) {
        try {
          await this.decide(id, ordinal, 'approve', '');
        } catch (e) {
          if (!(e instanceof ApiError)) throw e;
          failures.push({ ordinal, message: [e.message, ...(e.details ?? []).map((d) => `${d.path}: ${d.message}`)].join('; ') });
        }
      }
      return { ...(await this.detail(id)), failures };
    },
  };
}
