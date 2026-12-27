/**
 * What a render of one stored package will draw, read through existing endpoints.
 * A stored package never changes, so this is also what an earlier job of it drew.
 */
import type { LibraryLock, PackageDocuments } from '@cas/contracts';
import { useEffect, useState } from 'react';
import { all, request, type AssetRecord, type Episode, type PackageRecord, type Project } from '../production/api.js';

export interface Source { record: PackageRecord; episode: Episode; project: Project }
export interface Snapshot extends Source {
  documents: PackageDocuments;
  lock: LibraryLock;
  assets: AssetRecord[];
}

export async function loadSource(recordId: string): Promise<Source> {
  const record = await request<PackageRecord>(`/packages/${recordId}`);
  const episode = await request<Episode>(`/episodes/${record.episodeId}`);
  const project = await request<Project>(`/projects/${episode.projectId}`);
  return { record, episode, project };
}

/** The package, episode and project of each job, loaded once per record. */
export function useSources(recordIds: readonly string[]) {
  const [sources, setSources] = useState<Record<string, Source>>({});
  const key = [...new Set(recordIds)].sort().join(',');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stale = false;
    for (const id of key ? key.split(',') : []) {
      loadSource(id).then(
        (source) => !stale && setSources((old) => ({ ...old, [id]: source })),
        () => { /* The row keeps the job id. */ },
      );
    }
    return () => void (stale = true);
  }, [key, attempt]);
  return { sources, reload: () => setAttempt((n) => n + 1) };
}

export function useSnapshot(recordId: string) {
  const [state, setState] = useState<{ id: string; snapshot?: Snapshot; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stale = false;
    void (async () => {
      const [source, content, assets] = await Promise.all([
        loadSource(recordId),
        request<{ documents: PackageDocuments; lock: LibraryLock }>(`/packages/${recordId}/documents`),
        all<AssetRecord>(`/packages/${recordId}/assets`),
      ]);
      return { ...source, documents: content.documents, lock: content.lock, assets };
    })().then(
      (snapshot) => !stale && setState({ id: recordId, snapshot }),
      (e: Error) => !stale && setState({ id: recordId, error: e.message }),
    );
    return () => void (stale = true);
  }, [recordId, attempt]);
  const current = state?.id === recordId ? state : undefined;
  return { snapshot: current?.snapshot, error: current?.error ?? '', reload: () => setAttempt((n) => n + 1) };
}
