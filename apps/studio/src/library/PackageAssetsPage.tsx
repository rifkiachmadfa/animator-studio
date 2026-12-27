import { useState } from 'react';
import { Empty, fieldClass } from '../ui/index.js';
import { AddToLibrary } from './AddToLibrary.js';
import type { LibraryAsset } from './data.js';
import { LibraryPage } from './LibraryPage.js';

const TYPES = ['svg', 'image', 'audio', 'font'] as const;

function AssetList({ assets }: { assets: LibraryAsset[] }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const text = search.trim().toLowerCase();
  const shown = assets.filter((a) => (!type || a.type === type) && `${a.id} ${a.path}`.toLowerCase().includes(text));

  if (assets.length === 0) return <Empty>No assets yet. Import a package into an episode.</Empty>;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search assets" placeholder="Search by name or path" value={search}
          onChange={(e) => setSearch(e.target.value)} className={fieldClass} />
        <select aria-label="Asset type" value={type} onChange={(e) => setType(e.target.value)} className={fieldClass}>
          <option value="">All types</option>
          {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <p className="text-sm text-neutral-400">{shown.length} of {assets.length}. From this project’s packages.</p>
      </div>
      {shown.length === 0 && <Empty>No asset matches.</Empty>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((a) => (
          <li key={a.sha256} className="space-y-2 rounded-md border border-line bg-surface p-3 text-sm">
            {(a.type === 'svg' || a.type === 'image') && <img src={a.url} alt="" loading="lazy" className="h-28 w-full rounded bg-neutral-700 object-contain" />}
            {a.type === 'audio' && <audio controls preload="none" src={a.url} aria-label={a.id} className="w-full" />}
            <p className="truncate font-medium" title={a.path}>{a.id}</p>
            <p className="text-neutral-500">{a.type}, {(a.bytes / 1024).toFixed(1)} KB</p>
            <p className={a.license ? 'text-neutral-400' : 'text-amber-400'}>{a.license ?? 'No license recorded'}</p>
            <p className="text-neutral-500">Used in: {a.episodes.join(', ')}</p>
            <AddToLibrary path="/library/assets/import" body={{ packageRecordId: a.recordId, assetId: a.id }} />
          </li>
        ))}
      </ul>
    </>
  );
}

export function PackageAssetsPage({ projectId }: { projectId: string }) {
  return (
    <LibraryPage title="Assets in packages" page="assets" projectId={projectId}>
      {({ assets }) => <AssetList key={projectId} assets={assets} />}
    </LibraryPage>
  );
}
