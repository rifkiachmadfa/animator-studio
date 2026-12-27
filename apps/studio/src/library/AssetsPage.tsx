/** The shared asset library: upload, preview, describe, search. */
import { useState, type FormEvent } from 'react';
import { useArtStatus } from '../art/shared.js';
import { useList } from '../data/useList.js';
import { request, send } from '../production/api.js';
import { Button, buttonClass, Empty, ErrorNotice, fieldClass, Loading, Page, Panel } from '../ui/index.js';
import { PackageAssetsPage } from './PackageAssetsPage.js';
import { contentUrl, matches, splitTags, type SharedAsset } from './shared.js';

const CATEGORIES = ['character', 'background', 'prop', 'effect', 'audio', 'other'];
const options = (values: string[]) => values.map((v) => <option key={v} value={v}>{v}</option>);

function Upload({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    const failures: string[] = [];
    for (const file of form.getAll('files') as File[]) {
      const dot = file.name.lastIndexOf('.');
      const query = new URLSearchParams({
        name: file.name.slice(0, dot), extension: file.name.slice(dot + 1).toLowerCase(), category: String(form.get('category')),
        license: String(form.get('license')).trim(), tags: String(form.get('tags')),
      });
      await request(`/library/assets?${query}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file })
        .catch((e: Error) => failures.push(`${file.name}: ${e.message}`));
    }
    setBusy(false);
    setError(failures.join('\n'));
    if (failures.length === 0) element.reset();
    onDone();
  }

  return (
    <Panel title="Upload assets">
      <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={(e) => void submit(e)}>
        <input type="file" name="files" multiple required accept=".svg,.png,.webp,.wav,.woff2" aria-label="Files" />
        <select name="category" aria-label="Category" className={fieldClass}>{options(CATEGORIES)}</select>
        <input name="license" required aria-label="Source and license" placeholder="Source and license" className={fieldClass} />
        <input name="tags" aria-label="Tags" placeholder="Tags, comma separated" className={fieldClass} />
        <Button type="submit" primary disabled={busy}>Upload</Button>
      </form>
      <ErrorNotice message={error} />
    </Panel>
  );
}

function Card({ asset, design, onSaved }: { asset: SharedAsset; design: string | undefined; onSaved: () => void }) {
  const [error, setError] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    send('PATCH', `/library/assets/${asset.sha256}`, {
      name: String(form.get('name')), category: String(form.get('category')),
      license: String(form.get('license')).trim() || null, tags: splitTags(String(form.get('tags'))),
    }).then(onSaved, (e: Error) => setError(e.message));
  }
  return (
    <li className="space-y-2 rounded-md border border-line bg-surface p-3 text-sm">
      {(asset.type === 'svg' || asset.type === 'image') && <img src={contentUrl(asset.sha256)} alt="" loading="lazy" className="h-28 w-full rounded bg-neutral-700 object-contain" />}
      {asset.type === 'audio' && <audio controls preload="none" src={contentUrl(asset.sha256)} aria-label={asset.name} className="w-full" />}
      <p className="font-medium">{asset.name}.{asset.extension}</p>
      {design && <p className="text-emerald-400">Design asset {design}</p>}
      <p className="text-neutral-500">{[asset.category || 'uncategorised', `${(asset.bytes / 1024).toFixed(1)} KB`, ...asset.tags].join(', ')}</p>
      <p className={asset.license ? 'text-neutral-400' : 'text-amber-400'}>{asset.license ?? 'No license recorded'}</p>
      <a href={contentUrl(asset.sha256)} download={`${asset.name}.${asset.extension}`} className={buttonClass}>Download</a>
      <details>
        <summary className="cursor-pointer">Edit details</summary>
        <form className="space-y-2 pt-2" onSubmit={save}>
          <input name="name" aria-label="Name" defaultValue={asset.name} required className={`${fieldClass} w-full`} />
          <select name="category" aria-label="Category" defaultValue={asset.category} className={`${fieldClass} w-full`}><option value="">uncategorised</option>{options(CATEGORIES)}</select>
          <input name="license" aria-label="Source and license" defaultValue={asset.license ?? ''} placeholder="Source and license" className={`${fieldClass} w-full`} />
          <input name="tags" aria-label="Tags" defaultValue={asset.tags.join(', ')} placeholder="Tags" className={`${fieldClass} w-full`} />
          <Button type="submit">Save details</Button>
        </form>
        <ErrorNotice message={error} />
      </details>
    </li>
  );
}

function AssetLibrary() {
  const assets = useList<SharedAsset>('/library/assets');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const status = useArtStatus();
  const shown = assets.items.filter((a) => (!category || a.category === category) && (!type || a.type === type) && matches(search, a.name, ...a.tags));
  return (
    <Page title="Assets" actions={<div className="flex flex-wrap gap-2">
      <a href="#art/assets" className={buttonClass}>Design assets</a>
      <a href="#assets/from" className={buttonClass}>Add from a package</a>
    </div>}>
      <Upload onDone={assets.reload} />
      <ErrorNotice message={assets.error} onRetry={assets.reload} />
      {assets.loading && <Loading />}
      {assets.loaded && assets.items.length === 0 && <Empty>The library is empty. Upload files, or add them from an imported package.</Empty>}
      <div className="flex flex-wrap gap-2">
        <input type="search" aria-label="Search assets" placeholder="Search name or tag" value={search} onChange={(e) => setSearch(e.target.value)} className={fieldClass} />
        <select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)} className={fieldClass}><option value="">All categories</option>{options(CATEGORIES)}</select>
        <select aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)} className={fieldClass}><option value="">All types</option>{options(['svg', 'image', 'audio', 'font'])}</select>
      </div>
      <ul className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((a) => <Card key={a.sha256} asset={a} design={status?.assets[a.sha256]} onSaved={assets.reload} />)}
      </ul>
    </Page>
  );
}

export function AssetsPage({ id, projectId }: { id: string; projectId: string }) {
  return id === 'from' ? <PackageAssetsPage projectId={projectId} /> : <AssetLibrary />;
}
