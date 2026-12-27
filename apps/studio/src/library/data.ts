/** A project's library, derived from the packages of its episodes. Nothing is stored. */
import { useEffect, useState } from 'react';
import { all, request, type AssetRecord, type Episode, type PackageRecord } from '../production/api.js';

export interface CharacterDef {
  id: string; name: string; designVersion: number; status: string; usageNotes?: string; palette?: string[];
  canvas: { width: number; height: number };
  parts: {
    id: string; parentId: string | null; position: { x: number; y: number }; pivot: { x: number; y: number };
    drawOrder: number; variants: Record<string, string>; defaultVariant: string;
  }[];
  poses?: Record<string, Record<string, { x?: number; y?: number; rotation?: number; scaleX?: number; scaleY?: number }>>;
  expressions?: Record<string, Record<string, string>>;
}

export interface LibraryAsset extends AssetRecord { url: string; recordId: string; episodes: string[] }
export interface LibraryCharacter {
  key: string; def: CharacterDef; episodes: string[];
  recordId: string;
  /** Asset URLs by asset id, from the package the definition was read from. */
  urls: Record<string, string>;
}

const assetUrl = (recordId: string, assetId: string) => `/v1/packages/${recordId}/assets/${encodeURIComponent(assetId)}/content`;

async function load(projectId: string) {
  const assets = new Map<string, LibraryAsset>();
  const characters = new Map<string, LibraryCharacter>();
  for (const episode of await all<Episode>(`/projects/${projectId}/episodes`)) {
    const label = `${episode.number}. ${episode.title}`;
    const addEpisode = (list: string[]) => { if (!list.includes(label)) list.push(label); };
    // One package at a time: the API opens each ZIP to answer.
    for (const record of await all<PackageRecord>(`/episodes/${episode.id}/packages`)) {
      const index = await all<AssetRecord>(`/packages/${record.id}/assets`);
      for (const a of index) {
        const asset = assets.get(a.sha256) ?? { ...a, url: assetUrl(record.id, a.id), recordId: record.id, episodes: [] };
        addEpisode(asset.episodes);
        assets.set(a.sha256, asset);
      }
      const hashes = new Map(index.map((a) => [a.id, a.sha256]));
      const { items } = await request<{ items: CharacterDef[] }>(`/packages/${record.id}/characters`);
      for (const def of items) {
        const ids = def.parts.flatMap((p) => Object.values(p.variants));
        // The same id is the same content only if the definition and its art both match.
        const key = JSON.stringify([def, ids.map((id) => hashes.get(id))]);
        const character = characters.get(key)
          ?? { key, def, recordId: record.id, episodes: [], urls: Object.fromEntries(ids.map((id) => [id, assetUrl(record.id, id)])) };
        addEpisode(character.episodes);
        characters.set(key, character);
      }
    }
  }
  return {
    assets: [...assets.values()].sort((a, b) => a.id.localeCompare(b.id)),
    characters: [...characters.values()].sort((a, b) => a.def.name.localeCompare(b.def.name) || a.def.designVersion - b.def.designVersion),
  };
}

export function useProjectLibrary(projectId: string) {
  const [result, setResult] = useState<{ projectId: string; data?: Awaited<ReturnType<typeof load>>; error?: string }>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!projectId) return;
    let stale = false;
    setResult(undefined);
    load(projectId).then(
      (data) => !stale && setResult({ projectId, data }),
      (e: Error) => !stale && setResult({ projectId, error: e.message }),
    );
    return () => void (stale = true);
  }, [projectId, version]);
  const current = result?.projectId === projectId ? result : undefined;
  return { data: current?.data, error: current?.error ?? '', loading: projectId !== '' && !current, reload: () => setVersion((v) => v + 1) };
}
