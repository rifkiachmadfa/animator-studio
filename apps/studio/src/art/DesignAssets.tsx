/** Design assets: a stable id over content-addressed library files, with versions. */
import { useState, type FormEvent } from 'react';
import { useList } from '../data/useList.js';
import { contentUrl, type SharedAsset } from '../library/shared.js';
import { post } from '../production/api.js';
import { Button, Empty, ErrorNotice, fieldClass, linkClass, Loading, Panel } from '../ui/index.js';
import { ReferenceManager } from './ReferenceManager.js';
import { ASSET_KINDS, type DesignAsset } from './shared.js';

function PictureSelect({ items }: { items: SharedAsset[] }) {
  return (
    <select name="sha256" required aria-label="Picture" defaultValue="" className={fieldClass}>
      <option value="">Choose a picture</option>
      {items.filter((a) => a.type === 'svg' || a.type === 'image').map((a) => <option key={a.sha256} value={a.sha256}>{a.name}.{a.extension}</option>)}
    </select>
  );
}

export function DesignAssets({ id }: { id: string }) {
  const assets = useList<DesignAsset>('/art/assets');
  const library = useList<SharedAsset>('/library/assets');
  const [error, setError] = useState('');
  const selected = assets.items.find((a) => a.key === id);

  function submit(path: string) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const element = event.currentTarget;
      const body = Object.fromEntries(new FormData(element));
      setError('');
      post(path, body).then(() => { element.reset(); assets.reload(); }, (e: Error) => setError(e.message));
    };
  }

  return (
    <>
      <ErrorNotice message={error || assets.error || library.error} />
      {assets.loading && <Loading />}
      {selected ? (
        <>
          <Panel title={`${selected.name} (${selected.key}, ${selected.kind})`}>
            <a href="#art/assets" className={`text-sm ${linkClass}`}>All design assets</a>
            {selected.description && <p className="text-sm text-neutral-400">{selected.description}</p>}
            <ul className="flex flex-wrap gap-3">
              {selected.versions.map((v) => (
                <li key={v.version} className="w-40 space-y-1 text-xs">
                  <img src={contentUrl(v.sha256)} alt={`Version ${v.version}`} className="h-36 w-40 rounded bg-neutral-700 object-contain" />
                  <p>Version {v.version}{v.note && `: ${v.note}`}</p>
                </li>
              ))}
            </ul>
            <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={submit(`/art/assets/${selected.key}/versions`)}>
              <PictureSelect items={library.items} />
              <input name="note" aria-label="What changed" placeholder="What changed" className={fieldClass} />
              <Button type="submit">Add version</Button>
            </form>
          </Panel>
          <Panel title="References">
            <ReferenceManager key={selected.key} subjectType="asset" subjectId={selected.key} versions={selected.versions.map((v) => v.version)} />
          </Panel>
        </>
      ) : (
        <>
          <Panel title="Design assets">
            {assets.loaded && assets.items.length === 0 && <Empty>No design assets yet.</Empty>}
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {assets.items.map((a) => (
                <li key={a.key}>
                  <a href={`#art/assets/${a.key}`} className="flex h-full flex-col gap-1 rounded-md border border-line p-2 text-sm hover:border-accent">
                    <img src={contentUrl(a.versions.at(-1)!.sha256)} alt="" className="h-28 w-full rounded bg-neutral-700 object-contain" />
                    <span className="font-medium">{a.name}</span>
                    <span className="text-neutral-500">{a.kind}, version {a.versions.at(-1)!.version}</span>
                  </a>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Register a library picture as a design asset">
            <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={submit('/art/assets')}>
              <input name="key" required pattern="[a-z][a-z0-9_\-]{0,63}" aria-label="Asset id" placeholder="Id, e.g. old-lantern" className={fieldClass} />
              <input name="name" required maxLength={200} aria-label="Name" placeholder="Name" className={fieldClass} />
              <select name="kind" aria-label="Category" className={fieldClass}>{ASSET_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
              <PictureSelect items={library.items} />
              <input name="description" aria-label="Description" placeholder="Description" className={fieldClass} />
              <Button type="submit" primary>Register</Button>
            </form>
          </Panel>
        </>
      )}
    </>
  );
}
