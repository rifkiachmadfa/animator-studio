/** Plays a stored package, rebuilt from the documents and assets the API serves. */
import type { PackageDocuments } from '@cas/contracts';
import { useCallback, useRef } from 'react';
import { Controls } from '../preview/Controls.js';
import { Stage } from '../preview/Stage.js';
import { usePlayer } from '../preview/usePlayer.js';
import { all, request, type AssetRecord } from '../production/api.js';
import { ErrorNotice, Loading } from '../ui/index.js';

async function packageFiles(recordId: string, signal: AbortSignal): Promise<Map<string, Uint8Array>> {
  const [{ documents }, assets] = await Promise.all([
    request<{ documents: PackageDocuments }>(`/packages/${recordId}/documents`, { signal }),
    all<AssetRecord>(`/packages/${recordId}/assets`),
  ]);
  const { manifest, assetIndex, renderProfile, scenes, characters } = documents;
  const files = new Map<string, Uint8Array>();
  const json = (path: string, value: unknown) => files.set(path, new TextEncoder().encode(JSON.stringify(value)));
  json('manifest.json', manifest);
  json(manifest.assetIndex, assetIndex);
  json(manifest.renderProfile, renderProfile);
  manifest.scenes.forEach((s, i) => json(s.path, scenes[i]));
  manifest.characters.forEach((c, i) => json(c.path, characters[i]));
  await Promise.all(assets.map(async (a) => {
    const response = await fetch(`/v1/packages/${recordId}/assets/${encodeURIComponent(a.id)}/content`, { signal });
    if (!response.ok) throw new Error(`Aset ${a.id} tidak bisa dibaca (HTTP ${response.status}).`);
    files.set(a.path, new Uint8Array(await response.arrayBuffer()));
  }));
  return files;
}

export function PackagePreview({ recordId }: { recordId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const session = usePlayer(host, useCallback((signal: AbortSignal) => packageFiles(recordId, signal), [recordId]));
  const ready = session.status === 'ready' ? session : undefined;
  const stage = ready?.pkg.manifest.stage ?? { width: 1080, height: 1920 };
  return (
    <div className="flex h-[70dvh] min-h-[420px] flex-col gap-2">
      {session.status === 'loading' && <Loading />}
      {session.status === 'error' && <ErrorNotice message={`Preview gagal: ${(session.error as Error).message}`} />}
      <Stage host={host} width={stage.width} height={stage.height} />
      {ready && <Controls pkg={ready.pkg} player={ready.player} state={ready.state} audio={ready.audio} />}
    </div>
  );
}
