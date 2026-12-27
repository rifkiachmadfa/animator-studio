/**
 * The editable copy of one stored package. Drafts are kept for the life of the tab,
 * so leaving the screen does not lose work. Preview and validation use the same
 * composition as saving (ADR-011).
 */
import {
  composePackage, serializeDocuments, validateDocuments,
  type Composed, type Issue, type LibraryLock, type PackageDocuments, type StoryboardNote,
} from '@cas/contracts';
import { parseWav, samplesPerFrame } from '@cas/audio';
import type { PackageFiles } from '@cas/scene-runtime';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { post, request, type PackageRecord } from '../production/api.js';
import { elementsOf, type Draft } from './model.js';

interface Base {
  documents: PackageDocuments;
  lock: LibraryLock;
  storyboard: Record<string, StoryboardNote>;
  /** Asset bytes of the stored package, by package path. */
  bytes: Map<string, Uint8Array>;
}
interface Entry { base: Base; initial: Draft; draft: Draft; past: Draft[]; future: Draft[] }

const HISTORY = 100;

const store = new Map<string, Entry>();
const libraryBytes = new Map<string, Uint8Array>();
/** Lets an uploaded sound be measured and previewed without fetching it again. */
export const rememberLibraryBytes = (sha256: string, data: Uint8Array) => void libraryBytes.set(sha256, data);
const isDirty = (e: Entry) => e.draft !== e.initial && JSON.stringify(e.draft) !== JSON.stringify(e.initial);

addEventListener('beforeunload', (event) => {
  if ([...store.values()].some(isDirty)) event.preventDefault();
});

async function bytesOf(url: string, what: string): Promise<Uint8Array> {
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) throw new Error(`${what} is not available. Nothing was substituted.`);
  return new Uint8Array(await response.arrayBuffer());
}

async function load(recordId: string): Promise<Entry> {
  const { documents, storyboard, lock } = await request<Omit<Base, 'bytes'>>(`/packages/${recordId}/documents`);
  const bytes = new Map<string, Uint8Array>();
  await Promise.all(documents.assetIndex.assets.map(async (a) => {
    bytes.set(a.path, await bytesOf(`/v1/packages/${recordId}/assets/${encodeURIComponent(a.id)}/content`, `Asset "${a.id}"`));
  }));
  const draft: Draft = {
    scenes: documents.manifest.scenes.map(({ transitionIn, transitionOut }, i) => ({
      data: documents.scenes[i]!, ...(transitionIn ? { transitionIn } : {}), ...(transitionOut ? { transitionOut } : {}),
    })),
    audio: documents.manifest.audio ?? [],
    storyboard, characters: [], assets: [], sounds: [],
  };
  return { base: { documents, lock, storyboard, bytes }, initial: draft, draft, past: [], future: [] };
}

export interface Checked {
  /** The newest files that passed validation; the preview shows these. */
  files: PackageFiles | undefined;
  errors: Issue[];
  warnings: Issue[];
  /** True while the newest edit has not been checked yet. */
  pending: boolean;
}

export function useDraft(recordId: string) {
  const [entry, setEntry] = useState<Entry | undefined>(() => store.get(recordId));
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const known = store.get(recordId);
    if (known) return setEntry(known);
    let stale = false;
    setError('');
    load(recordId).then(
      (loaded) => {
        if (stale) return;
        store.set(recordId, loaded);
        setEntry(loaded);
      },
      (e: Error) => !stale && setError(e.message),
    );
    return () => void (stale = true);
  }, [recordId, attempt]);

  const commit = useCallback((next: (current: Entry) => Entry | undefined) => {
    const current = store.get(recordId);
    const updated = current && next(current);
    if (!updated) return;
    store.set(recordId, updated);
    setEntry(updated);
    setSaveError('');
  }, [recordId]);

  const change = useCallback((edit: (draft: Draft) => Draft) => commit((current) => {
    const draft = edit(current.draft);
    if (draft === current.draft) return undefined;
    return { ...current, draft, past: [...current.past, current.draft].slice(-HISTORY), future: [] };
  }), [commit]);

  const undo = useCallback(() => commit((current) => {
    const draft = current.past.at(-1);
    return draft && { ...current, draft, past: current.past.slice(0, -1), future: [current.draft, ...current.future] };
  }), [commit]);

  const redo = useCallback(() => commit((current) => {
    const [draft, ...future] = current.future;
    return draft && { ...current, draft, past: [...current.past, current.draft], future };
  }), [commit]);

  /** Length of a package sound in frames, from the stored bytes. */
  const audioFrames = useMemo(() => {
    const known = new Map<string, number | undefined>();
    return (assetId: string) => {
      if (!entry) return undefined;
      if (!known.has(assetId)) {
        const { documents, bytes } = entry.base;
        const added = entry.draft.sounds.find((s) => s.id === assetId);
        const data = bytes.get(documents.assetIndex.assets.find((a) => a.id === assetId)?.path ?? '')
          ?? (added && libraryBytes.get(added.file.sha256));
        try {
          if (data) known.set(assetId, Math.ceil(parseWav(data).length / samplesPerFrame(documents.manifest.fps)));
        } catch {
          known.set(assetId, undefined);
        }
      }
      return known.get(assetId);
    };
    // The stored bytes never change for one record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.base, entry?.draft.sounds]);

  const composed = useMemo<Composed | undefined>(() => (entry
    ? composePackage({ base: entry.base.documents, lock: entry.base.lock, ...entry.draft })
    : undefined), [entry]);

  const [checked, setChecked] = useState<Checked & { of?: Composed }>({ files: undefined, errors: [], warnings: [], pending: true });

  useEffect(() => {
    if (!composed || !entry) return;
    let stale = false;
    const timer = setTimeout(() => void (async () => {
      try {
        const files = serializeDocuments(composed.documents);
        for (const asset of composed.documents.assetIndex.assets) {
          let data = entry.base.bytes.get(asset.path) ?? libraryBytes.get(asset.sha256);
          if (!data) {
            data = await bytesOf(`/v1/library/assets/${asset.sha256}/content`, `Library asset "${asset.id}"`);
            libraryBytes.set(asset.sha256, data);
          }
          files.set(asset.path, data);
        }
        if (stale) return;
        const result = validateDocuments(files);
        setChecked((old) => ({
          of: composed, pending: false, files: result.valid ? files : old.files, errors: result.errors, warnings: result.warnings,
        }));
      } catch (e) {
        if (!stale) {
          setChecked((old) => ({
            ...old, of: composed, pending: false,
            errors: [{ code: 'ASSET_UNAVAILABLE', severity: 'error', file: '', pointer: '', message: (e as Error).message }],
          }));
        }
      }
    })(), 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [composed, entry]);

  const pending = checked.pending || checked.of !== composed;

  async function save(): Promise<PackageRecord | undefined> {
    const current = store.get(recordId);
    if (!current) return undefined;
    const { scenes, audio, storyboard, characters, assets, sounds } = current.draft;
    const usedSounds = new Set([...audio, ...scenes.flatMap((s) => s.data.audio)].map((a) => a.assetId));
    const elements = scenes.flatMap((s) => elementsOf(s.data));
    const usedCharacters = new Set(elements.flatMap((e) => (e.type === 'character' ? [e.characterId] : [])));
    const usedImages = new Set(elements.flatMap((e) => (e.type === 'image' ? [e.assetId] : [])));
    setSaving(true);
    setSaveError('');
    try {
      const record = await post<PackageRecord>(`/packages/${recordId}/revisions`, {
        scenes, audio, storyboard,
        characters: characters.filter((c) => usedCharacters.has(c.definition.id)).map(({ libraryId, version }) => ({ libraryId, version })),
        assets: assets.filter((a) => usedImages.has(a.id)).map(({ id, key, version }) => ({ id, key, version })),
        sounds: sounds.filter((s) => usedSounds.has(s.id)).map(({ id, file }) => ({ id, sha256: file.sha256 })),
      });
      // The editor is inert while saving, so the draft cannot have changed.
      store.delete(recordId);
      return record;
    } catch (e) {
      setSaveError((e as Error).message);
      return undefined;
    } finally {
      setSaving(false);
    }
  }

  /** Back to the stored package. Undo brings the discarded draft back. */
  const discard = () => change(() => store.get(recordId)!.initial);

  return {
    base: entry?.base, draft: entry?.draft, composed, change, save, discard, audioFrames,
    undo: entry?.past.length ? undo : undefined,
    redo: entry?.future.length ? redo : undefined,
    dirty: entry ? isDirty(entry) : false,
    checked: { ...checked, pending },
    saving, saveError, error, retry: () => setAttempt((n) => n + 1),
  };
}
