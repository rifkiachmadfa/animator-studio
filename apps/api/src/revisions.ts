/**
 * Saving a storyboard edit (ADR-011). A stored package never changes: the edit
 * becomes a new, self-contained Package 1.0 that passes the normal import.
 */
import {
  composePackage, serializeDocuments, validateScene,
  type AssetAddition, type AudioCue, type Character, type CharacterAddition, type LibraryFile, type LibraryLock,
  type PackageDocuments, type SceneDraft, type StoryboardNote,
} from '@cas/contracts';
import type { Design } from './art/design.js';
import { writeZip } from './art/zip-write.js';
import type { CanonicalLibrary } from './canonical.js';
import type { Db } from './db/database.js';
import { ApiError } from './errors.js';
import type { Library } from './library.js';

export interface RevisionInput {
  scenes: SceneDraft[];
  audio: AudioCue[];
  storyboard: Record<string, StoryboardNote>;
  characters: { libraryId: string; version: number }[];
  assets: { id: string; key: string; version: number }[];
  sounds?: { id: string; sha256: string }[];
}

const STORYBOARD = 'reports/storyboard.json';
const LOCK = 'reports/library-lock.json';

export type Revisions = ReturnType<typeof createRevisions>;

export function createRevisions(db: Db, library: Library, shared: CanonicalLibrary, design: Design) {
  async function read(recordId: string) {
    const files = await library.packageFiles(recordId);
    const json = <T>(path: string): T => JSON.parse(Buffer.from(files.get(path)!).toString('utf8')) as T;
    /** reports/ is not validated at import, so a damaged or foreign report is ignored. */
    const report = <T>(path: string, fallback: T, ok: (value: T) => boolean): T => {
      if (!files.has(path)) return fallback;
      try {
        const value = json<T>(path);
        return ok(value) ? value : fallback;
      } catch {
        return fallback;
      }
    };
    const manifest = json<PackageDocuments['manifest']>('manifest.json');
    const documents: PackageDocuments = {
      manifest,
      assetIndex: json(manifest.assetIndex),
      renderProfile: json(manifest.renderProfile),
      scenes: manifest.scenes.map((s) => json(s.path)),
      characters: manifest.characters.map((c) => json(c.path)),
    };
    const storyboard = report<Record<string, StoryboardNote>>(STORYBOARD, {},
      (v) => !!v && typeof v === 'object' && Object.values(v).every((n) => typeof n?.title === 'string' && typeof n.description === 'string'));
    const lock = report<LibraryLock>(LOCK, { characters: [], assets: [] },
      (v) => Array.isArray(v?.characters) && Array.isArray(v.assets));
    return { files, documents, storyboard, lock };
  }

  const unavailable = (what: string) => new ApiError(422, 'ASSET_UNAVAILABLE', `${what} is not available in the library. Nothing was substituted.`);

  async function libraryFile(sha256: string, what: string): Promise<{ file: LibraryFile; data: Buffer }> {
    const row = db.prepare('SELECT type, extension, bytes, license FROM library_assets WHERE sha256 = ?')
      .get(sha256) as Omit<LibraryFile, 'sha256'> | undefined;
    if (!row) throw unavailable(what);
    const { data } = await shared.readAsset(sha256).catch(() => { throw unavailable(what); });
    return { file: { sha256, ...row }, data };
  }

  return {
    async documents(recordId: string) {
      const { documents, storyboard, lock } = await read(recordId);
      return { documents, storyboard, lock };
    },

    async save(baseRecordId: string, input: RevisionInput) {
      const record = library.getPackage(baseRecordId);
      if (library.latestRevision(record.episodeId, record.packageId).id !== record.id) {
        throw new ApiError(409, 'REVISION_CONFLICT', 'A newer version of this package exists. Open the newest version and apply the change there.');
      }
      for (const { data } of input.scenes) {
        const issues = validateScene(data);
        if (issues.length > 0) {
          throw new ApiError(422, 'SCENE_INVALID', 'A scene failed validation',
            issues.slice(0, 20).map((i) => ({ path: i.pointer, message: i.message })));
        }
      }

      const base = await read(baseRecordId);
      const bytes = new Map<string, Buffer>();

      const characters: CharacterAddition[] = [];
      for (const { libraryId, version } of input.characters) {
        const identity = design.character(libraryId);
        const found = identity.versions.find((v) => v.version === version);
        if (!found) throw unavailable(`${identity.name} version ${version}`);
        const pinned = base.lock.characters.some((c) => c.libraryId === libraryId && c.version === version);
        if (!pinned && design.document('character', libraryId).content.approvedVersion !== version) {
          throw new ApiError(422, 'CHARACTER_NOT_APPROVED', `${identity.name} version ${version} is not the approved version`);
        }
        const assets: Record<string, LibraryFile> = {};
        for (const [localId, sha256] of Object.entries(found.assets)) {
          const { file, data } = await libraryFile(sha256, `Art "${localId}" of ${identity.name}`);
          assets[localId] = file;
          bytes.set(sha256, data);
        }
        characters.push({ libraryId, version, definition: found.definition as unknown as Character, assets });
      }

      const assets: AssetAddition[] = [];
      for (const { id, key, version } of input.assets) {
        const found = design.designAsset(key).versions.find((v) => v.version === version);
        if (!found) throw unavailable(`${key} version ${version}`);
        const { file, data } = await libraryFile(found.sha256, `${key} version ${version}`);
        bytes.set(found.sha256, data);
        assets.push({ id, key, version, file });
      }

      const sounds: { id: string; file: LibraryFile }[] = [];
      for (const { id, sha256 } of input.sounds ?? []) {
        const { file, data } = await libraryFile(sha256, `Sound "${id}"`);
        if (file.type !== 'audio') throw new ApiError(422, 'ASSET_INVALID', `"${id}" is not an audio file`);
        bytes.set(sha256, data);
        sounds.push({ id, file });
      }

      const composed = composePackage({ base: base.documents, lock: base.lock, scenes: input.scenes, audio: input.audio, characters, assets, sounds });
      const { documents } = composed;
      documents.manifest.packageVersion = library.latestRevision(record.episodeId, record.packageId).packageVersion + 1;

      const files = new Map<string, Buffer>([...base.files].map(([path, data]) => [path, Buffer.from(data)] as const));
      const old = base.documents.manifest;
      for (const path of ['manifest.json', old.assetIndex, ...old.scenes.map((s) => s.path), ...old.characters.map((c) => c.path), ...composed.removed.map((a) => a.path)]) {
        files.delete(path);
      }
      for (const [path, data] of serializeDocuments(documents)) files.set(path, Buffer.from(data));
      for (const asset of composed.added) files.set(asset.path, bytes.get(asset.sha256)!);
      const sceneIds = new Set(documents.scenes.map((s) => s.id));
      const notes = Object.fromEntries(Object.entries(input.storyboard).filter(([id]) => sceneIds.has(id)));
      files.set(STORYBOARD, Buffer.from(`${JSON.stringify(notes, null, 2)}\n`));
      files.set(LOCK, Buffer.from(`${JSON.stringify({ basePackageHash: record.packageHash, ...composed.lock }, null, 2)}\n`));

      const result = await library.importPackage(record.episodeId, writeZip(files));
      // The ADR-008 pin follows what the package really holds.
      for (const c of characters) {
        if (composed.lock.characters.some((l) => l.libraryId === c.libraryId && l.version === c.version)) {
          shared.pin(record.episodeId, c.libraryId, c.version);
        }
      }
      return result;
    },
  };
}
