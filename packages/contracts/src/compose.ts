/**
 * Builds the documents of a new package revision from a stored package, the edited
 * scenes and chosen library content (ADR-011). Pure and deterministic: the Studio
 * previews with it and the API saves with it, so both see the same result.
 */
import type { Asset, AssetType, Character, PackageDocuments, Scene } from './types.js';

export type AudioCue = Scene['audio'][number];
export type SceneTransition = NonNullable<PackageDocuments['manifest']['scenes'][number]['transitionIn']>;

export interface SceneDraft { data: Scene; transitionIn?: SceneTransition; transitionOut?: SceneTransition }
/** Kept in reports/storyboard.json. Package 1.0 treats reports/ as informational. */
export interface StoryboardNote { title: string; description: string }

export interface LockedCharacter { characterKey: string; libraryId: string; version: number }
export interface LockedAsset { assetId: string; key: string; version: number; sha256: string }
/** reports/library-lock.json: which library versions the package content came from. */
export interface LibraryLock { characters: LockedCharacter[]; assets: LockedAsset[] }

export interface LibraryFile { sha256: string; type: AssetType; extension: string; bytes: number; license: string | null }
export interface CharacterAddition {
  libraryId: string;
  version: number;
  definition: Character;
  /** By the asset ids the definition uses. */
  assets: Record<string, LibraryFile>;
}
export interface AssetAddition { id: string; key: string; version: number; file: LibraryFile }

/** An uploaded recording from the shared library (ADR-013). */
export interface SoundAddition { id: string; file: LibraryFile }

export interface ComposeInput {
  base: PackageDocuments;
  lock: LibraryLock;
  scenes: readonly SceneDraft[];
  /** Manifest audio, on the global timeline. */
  audio: readonly AudioCue[];
  characters: readonly CharacterAddition[];
  assets: readonly AssetAddition[];
  sounds?: readonly SoundAddition[];
}

export interface Composed {
  documents: PackageDocuments;
  lock: LibraryLock;
  /** Asset entries that the base package does not have. Their bytes come from the library. */
  added: Asset[];
  /** Art of a replaced character that nothing uses any more. */
  removed: Asset[];
}

const libraryPath = (file: LibraryFile) => `assets/library/${file.sha256}.${file.extension}`;

/**
 * The package asset id for library bytes. The same bytes keep their id, so an instance
 * never becomes a second copy of an asset. A taken id gets a suffix.
 */
export function assetIdFor(assets: readonly Asset[], wanted: string, sha256: string): string {
  const same = assets.find((a) => a.sha256 === sha256);
  if (same) return same.id;
  const used = new Set(assets.map((a) => a.id));
  if (!used.has(wanted)) return wanted;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const id = `${wanted.slice(0, 64 - suffix.length)}${suffix}`;
    if (!used.has(id)) return id;
  }
}

function addFile(assets: Asset[], added: Asset[], wanted: string, file: LibraryFile): string {
  const id = assetIdFor(assets, wanted, file.sha256);
  if (!assets.some((a) => a.id === id)) {
    const entry: Asset = {
      id, type: file.type, path: libraryPath(file), sha256: file.sha256, bytes: file.bytes,
      ...(file.license ? { license: file.license } : {}),
    };
    assets.push(entry);
    added.push(entry);
  }
  return id;
}

const characterArt = (c: Character) => c.parts.flatMap((p) => Object.values(p.variants));

export function composePackage({ base, lock, scenes, audio, characters: additions, assets: assetAdditions, sounds = [] }: ComposeInput): Composed {
  const assets: Asset[] = [...base.assetIndex.assets];
  const added: Asset[] = [];
  const characters = new Map(base.characters.map((c) => [c.id, c]));
  const entries = new Map(base.manifest.characters.map((c) => [c.id, c.path]));
  const lockedCharacters = new Map(lock.characters.map((c) => [c.characterKey, c]));
  const lockedAssets = new Map(lock.assets.map((a) => [a.assetId, a]));

  const elements = scenes.flatMap((s) => s.data.planes.flatMap((p) => p.elements));
  const usedCharacters = new Set(elements.flatMap((e) => (e.type === 'character' ? [e.characterId] : [])));
  const usedImages = new Set(elements.flatMap((e) => (e.type === 'image' ? [e.assetId] : [])));

  const replacedArt = new Set<string>();
  for (const { libraryId, version, definition, assets: files } of additions) {
    // Content added and removed again before saving leaves no trace.
    if (!usedCharacters.has(definition.id)) continue;
    const ids = new Map(Object.entries(files).map(([localId, file]) =>
      [localId, addFile(assets, added, localId, file)] as const));
    const rewritten: Character = {
      ...definition,
      parts: definition.parts.map((part) => ({
        ...part,
        variants: Object.fromEntries(Object.entries(part.variants).map(([name, localId]) => [name, ids.get(localId) ?? localId])),
      })),
    };
    const previous = characters.get(definition.id);
    if (previous) characterArt(previous).forEach((id) => replacedArt.add(id));
    characters.set(definition.id, rewritten);
    if (!entries.has(definition.id)) entries.set(definition.id, `characters/${definition.id}.json`);
    lockedCharacters.set(definition.id, { characterKey: definition.id, libraryId, version });
  }

  for (const { id, key, version, file } of assetAdditions) {
    if (!usedImages.has(id)) continue;
    const stored = addFile(assets, added, id, file);
    lockedAssets.set(stored, { assetId: stored, key, version, sha256: file.sha256 });
  }

  const usedSounds = new Set([...audio, ...scenes.flatMap((s) => s.data.audio)].map((a) => a.assetId));
  // The same bytes may already exist under a different package asset id. Always rewrite
  // every cue to the id actually present in the asset index, not the proposed library id.
  const soundIds = new Map<string, string>();
  for (const { id, file } of sounds) {
    if (usedSounds.has(id)) soundIds.set(id, addFile(assets, added, id, file));
  }
  const remapSound = (cue: AudioCue): AudioCue => {
    const assetId = soundIds.get(cue.assetId);
    return assetId && assetId !== cue.assetId ? { ...cue, assetId } : cue;
  };
  const composedAudio = audio.map(remapSound);
  const composedScenes = scenes.map((scene) => ({
    ...scene,
    data: { ...scene.data, audio: scene.data.audio.map(remapSound) },
  }));

  // Only art that a replacement made unused is dropped. Everything else is preserved.
  const stillUsed = new Set([
    ...usedImages,
    ...[...characters.values()].flatMap(characterArt),
    ...composedAudio.map((a) => a.assetId),
    ...composedScenes.flatMap((s) => [...s.data.audio.map((a) => a.assetId), ...s.data.captions.map((c) => c.fontAssetId)]),
  ]);
  const removed = assets.filter((a) => replacedArt.has(a.id) && !stillUsed.has(a.id));
  const kept = assets.filter((a) => !removed.includes(a));

  const paths = new Map(base.manifest.scenes.map((s) => [s.id, s.path]));
  const taken = new Set(paths.values());
  const sceneEntries = composedScenes.map(({ data, transitionIn, transitionOut }) => {
    let path = paths.get(data.id);
    if (!path) {
      path = `scenes/${data.id}.json`;
      for (let n = 2; taken.has(path); n++) path = `scenes/${data.id}-${n}.json`;
      taken.add(path);
    }
    return { id: data.id, path, ...(transitionIn ? { transitionIn } : {}), ...(transitionOut ? { transitionOut } : {}) };
  });

  const { audio: _, ...manifest } = base.manifest;
  const characterList = [...entries].map(([id, path]) => ({ id, path }));
  return {
    documents: {
      manifest: { ...manifest, scenes: sceneEntries, characters: characterList, ...(composedAudio.length > 0 ? { audio: composedAudio } : {}) },
      assetIndex: { ...base.assetIndex, assets: kept },
      renderProfile: base.renderProfile,
      scenes: composedScenes.map((s) => s.data),
      characters: characterList.map((c) => characters.get(c.id)!),
    },
    lock: {
      characters: [...lockedCharacters.values()],
      assets: [...lockedAssets.values()].filter((a) => kept.some((k) => k.id === a.assetId && k.sha256 === a.sha256)),
    },
    added,
    removed: removed.filter((a) => !added.includes(a)),
  };
}

/** The JSON files of a package, keyed by package path. */
export function serializeDocuments(documents: PackageDocuments): Map<string, Uint8Array> {
  const { manifest, assetIndex, renderProfile, scenes, characters } = documents;
  const encoder = new TextEncoder();
  const json = (value: unknown) => encoder.encode(`${JSON.stringify(value, null, 2)}\n`);
  return new Map([
    ['manifest.json', json(manifest)],
    [manifest.assetIndex, json(assetIndex)],
    [manifest.renderProfile, json(renderProfile)],
    ...manifest.scenes.map((s, i) => [s.path, json(scenes[i])] as const),
    ...manifest.characters.map((c, i) => [c.path, json(characters[i])] as const),
  ]);
}
