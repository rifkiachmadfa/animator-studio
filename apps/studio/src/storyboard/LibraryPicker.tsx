/** Adds characters, props and backgrounds from the shared library, by exact version. */
import type { AssetAddition, Character, CharacterAddition, LibraryFile, Scene } from '@cas/contracts';
import { assetIdFor, type Composed } from '@cas/contracts';
import { useEffect, useState } from 'react';
import { useArtStatus, type DesignAsset } from '../art/shared.js';
import { useList } from '../data/useList.js';
import { CharacterThumbnail } from '../library/CharacterThumbnail.js';
import { contentUrl, urlsOf, type CharacterRecord, type CharacterSummary, type SharedAsset } from '../library/shared.js';
import { request } from '../production/api.js';
import { Button, Empty, ErrorNotice, fieldClass, linkClass, Loading } from '../ui/index.js';
import { addElement, newElementId, sameAsLibrary, updateElement, updateScene, type Draft, type Stage } from './model.js';

interface Props {
  projectId: string;
  sceneId: string;
  stage: Stage;
  composed: Composed;
  change(edit: (draft: Draft) => Draft): void;
  select(elementId: string): void;
}

interface StyleInfo {
  checks: { check: string; status: 'pass' | 'warn' | 'info'; message: string }[];
  guidance: { name: string; text: string }[];
  references: { sha256: string; purpose: string }[];
}

function StyleNotes({ projectId, subject, version }: { projectId: string; subject: string; version: number }) {
  const [info, setInfo] = useState<StyleInfo>();
  const [error, setError] = useState('');
  useEffect(() => {
    let stale = false;
    setInfo(undefined);
    setError('');
    request<StyleInfo>(`/art/check?projectId=${encodeURIComponent(projectId)}&${subject}&version=${version}`)
      .then((r) => !stale && setInfo(r), (e: Error) => !stale && setError(e.message));
    return () => void (stale = true);
  }, [projectId, subject, version]);
  if (error) return <ErrorNotice message={error} />;
  if (!info) return <Loading />;
  const warnings = info.checks.filter((c) => c.status === 'warn');
  return (
    <div className="space-y-1 text-xs">
      {warnings.map((w) => <p key={w.check + w.message} className="text-amber-400">Series rule: {w.message}</p>)}
      {warnings.length === 0 && <p className="text-neutral-500">No measurable style rule is broken.</p>}
      {(info.guidance.length > 0 || info.references.length > 0) && (
        <details>
          <summary className="cursor-pointer text-neutral-300">Style guidance</summary>
          <dl className="space-y-1 py-1">{info.guidance.map((g, i) => <div key={i}><dt className="text-neutral-500">{g.name}</dt><dd className="whitespace-pre-line">{g.text}</dd></div>)}</dl>
          <div className="flex flex-wrap gap-1">
            {info.references.map((r) => <img key={r.sha256 + r.purpose} src={contentUrl(r.sha256)} alt={`${r.purpose} reference`} title={r.purpose} className="h-16 rounded-sm bg-neutral-800 object-contain" />)}
          </div>
        </details>
      )}
    </div>
  );
}

const fileOf = (a: SharedAsset): LibraryFile => ({ sha256: a.sha256, type: a.type, extension: a.extension, bytes: a.bytes, license: a.license });

/** Places a character instance. The definition stays one per package. */
function place(scene: Scene, stage: Stage, character: Character): { scene: Scene; id: string } {
  const id = newElementId(scene, character.id);
  const scale = Math.round(Math.min(1, (stage.height * 0.7) / character.canvas.height) * 100) / 100;
  return {
    id,
    scene: addElement(scene, 'character', {
      id, type: 'character', characterId: character.id, x: stage.width / 2, y: Math.round(stage.height * 0.9), scaleX: scale, scaleY: scale,
    }),
  };
}

function Characters({ projectId, sceneId, stage, composed, change, select }: Props) {
  const list = useList<CharacterSummary>('/library/characters');
  const assets = useList<SharedAsset>('/library/assets');
  const status = useArtStatus();
  const [chosen, setChosen] = useState('');
  const [record, setRecord] = useState<CharacterRecord>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!chosen) return;
    let stale = false;
    setRecord(undefined);
    setError('');
    request<CharacterRecord>(`/library/characters/${chosen}`).then((r) => !stale && setRecord(r), (e: Error) => !stale && setError(e.message));
    return () => void (stale = true);
  }, [chosen]);

  const instance = (character: Character, addition?: CharacterAddition) => {
    let added = '';
    change((d) => {
      const next = updateScene(d, sceneId, (s) => {
        const placed = place(s, stage, character);
        added = placed.id;
        return placed.scene;
      });
      return addition
        ? { ...next, characters: [...next.characters.filter((c) => c.definition.id !== character.id), addition] }
        : next;
    });
    select(added);
  };

  const inPackage = composed.documents.characters;
  const approved = record && status?.characters[record.id];
  const version = record?.versions.find((v) => v.version === approved);
  const definition = version?.definition as unknown as Character | undefined;
  const current = definition && inPackage.find((c) => c.id === definition.id);
  const hashes = new Map(composed.documents.assetIndex.assets.map((a) => [a.id, a.sha256]));
  const same = !!current && !!version && sameAsLibrary(current, hashes, definition!, version.assets);

  function add() {
    if (!record || !version || !definition) return;
    if (current && same) return instance(current);
    if (current && !confirm(`This episode package already holds another copy of "${definition.name}". Replace it with library version ${version.version} in every scene of this package?`)) return;
    const files: Record<string, LibraryFile> = {};
    for (const [localId, sha256] of Object.entries(version.assets)) {
      const asset = assets.items.find((a) => a.sha256 === sha256);
      if (!asset) return setError(`Art "${localId}" of version ${version.version} is missing from the library. Nothing was substituted.`);
      files[localId] = fileOf(asset);
    }
    instance(definition, { libraryId: record.id, version: version.version, definition, assets: files });
  }

  return (
    <div className="space-y-2">
      {inPackage.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-neutral-500">Already in this package</p>
          <div className="flex flex-wrap gap-1">{inPackage.map((c) => <Button key={c.id} onClick={() => instance(c)}>Add {c.name}</Button>)}</div>
        </div>
      )}
      <ErrorNotice message={list.error || assets.error || error} onRetry={() => { list.reload(); assets.reload(); }} />
      {list.loaded && list.items.length === 0 && <Empty>The library has no characters. Add one on the Characters screen.</Empty>}
      {list.items.length > 0 && (
        <select aria-label="Library character" className={`${fieldClass} w-full`} value={chosen} onChange={(e) => setChosen(e.target.value)}>
          <option value="">Choose from the library</option>
          {list.items.map((c) => <option key={c.id} value={c.id}>{c.name}{status && status.characters[c.id] === undefined ? ' (not approved)' : ''}</option>)}
        </select>
      )}
      {chosen && !record && !error && <Loading />}
      {record && record.id === chosen && status && !version && (
        <Empty>No approved version. <a className={linkClass} href={`#characters/${record.id}`}>Approve one on the character page</a>.</Empty>
      )}
      {record && record.id === chosen && version && definition && (
        <div className="space-y-2">
          <CharacterThumbnail def={version.definition} urls={urlsOf(version.assets)} height={140} />
          <p className="text-xs text-neutral-400">
            {definition.id}, approved library version {version.version}.
            {current ? (same ? ' Same as the copy in this package.' : ' Differs from the copy in this package.') : ''}
          </p>
          <StyleNotes projectId={projectId} subject={`characterId=${record.id}`} version={version.version} />
          <Button primary disabled={!assets.loaded} onClick={add}>Add to scene</Button>
        </div>
      )}
    </div>
  );
}

const measure = (url: string) => new Promise<{ width: number; height: number }>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
  image.onerror = () => reject(new Error('The picture cannot be read. Nothing was substituted.'));
  image.src = url;
});

function Pictures({ kind, projectId, sceneId, stage, composed, change, select }: Props & { kind: 'prop' | 'background' }) {
  const list = useList<DesignAsset>('/art/assets');
  const assets = useList<SharedAsset>('/library/assets');
  const [key, setKey] = useState('');
  const [picked, setPicked] = useState(0);
  const [error, setError] = useState('');
  const isBackground = (k: string) => ['background', 'location', 'environment'].includes(k);
  const items = list.items.filter((a) => isBackground(a.kind) === (kind === 'background'));
  const asset = items.find((a) => a.key === key);
  const version = asset?.versions.find((v) => v.version === picked) ?? asset?.versions.at(-1);

  async function add() {
    if (!asset || !version) return;
    setError('');
    const file = assets.items.find((a) => a.sha256 === version.sha256);
    if (!file) return setError('This version is missing from the library. Nothing was substituted.');
    try {
      const natural = await measure(contentUrl(version.sha256));
      const width = natural.width || stage.width / 4;
      const height = natural.height || stage.height / 4;
      // A background covers the stage; a prop is at most a third of it. Proportions are kept.
      const fit = kind === 'background'
        ? Math.max(stage.width / width, stage.height / height)
        : Math.min(1, stage.width / 3 / width, stage.height / 3 / height);
      const id = assetIdFor(composed.documents.assetIndex.assets, asset.key, version.sha256);
      const addition: AssetAddition = { id, key: asset.key, version: version.version, file: fileOf(file) };
      let element = '';
      change((d) => {
        const next = updateScene(d, sceneId, (s) => {
          const size = { width: Math.round(width * fit), height: Math.round(height * fit) };
          const old = kind === 'background'
            ? s.planes.find((p) => p.role === 'background')?.elements.find((e) => e.type === 'image')
            : undefined;
          // Choosing a background again swaps the picture and keeps the element and its cues.
          if (old) {
            element = old.id;
            return updateElement(s, old.id, (e) => (e.type === 'image' ? { ...e, assetId: id, ...size } : e));
          }
          element = newElementId(s, asset.key);
          return addElement(s, kind === 'background' ? 'background' : 'mid', {
            id: element, type: 'image', assetId: id, x: stage.width / 2, y: stage.height / 2, ...size,
          });
        });
        return { ...next, assets: [...next.assets.filter((a) => a.id !== id), addition] };
      });
      select(element);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="space-y-2">
      <ErrorNotice message={list.error || assets.error || error} onRetry={() => { list.reload(); assets.reload(); }} />
      {list.loaded && items.length === 0 && <Empty>No {kind === 'prop' ? 'props' : 'backgrounds'} yet. <a className={linkClass} href="#art/assets">Add design assets in Art Direction</a>.</Empty>}
      {items.length > 0 && (
        <select aria-label={kind === 'prop' ? 'Library prop' : 'Library background'} className={`${fieldClass} w-full`} value={key}
          onChange={(e) => { setKey(e.target.value); setPicked(0); }}>
          <option value="">Choose from the library</option>
          {items.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
        </select>
      )}
      {asset && version && (
        <div className="space-y-2">
          <img src={contentUrl(version.sha256)} alt={asset.name} className="max-h-32 rounded-sm bg-neutral-800 object-contain" />
          <select aria-label="Version" className={fieldClass} value={version.version} onChange={(e) => setPicked(Number(e.target.value))}>
            {asset.versions.map((v) => <option key={v.version} value={v.version}>Version {v.version}</option>)}
          </select>
          <StyleNotes projectId={projectId} subject={`assetKey=${asset.key}`} version={version.version} />
          <Button primary disabled={!assets.loaded} onClick={() => void add()}>{kind === 'prop' ? 'Add to scene' : 'Use as background'}</Button>
        </div>
      )}
    </div>
  );
}

const TABS = [['character', 'Characters'], ['prop', 'Props'], ['background', 'Backgrounds']] as const;

export function LibraryPicker(props: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('character');
  return (
    <section className="space-y-2" aria-label="Add from library">
      <h2 className="text-sm font-semibold">Add to scene</h2>
      <div className="flex gap-1">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
            className="rounded px-2 py-1 text-xs text-neutral-400 aria-pressed:bg-neutral-800 aria-pressed:text-accent">{label}</button>
        ))}
      </div>
      {tab === 'character' ? <Characters {...props} /> : <Pictures key={tab} kind={tab} {...props} />}
    </section>
  );
}
