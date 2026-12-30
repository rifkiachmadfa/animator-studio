/** Client of the local API (docs/API_CONTRACT.md), reached through the Vite proxy. */
export interface Project { ratio: '9:16' | '16:9' | 'both'; id: string; name: string; description: string; createdAt: string; updatedAt: string }
export interface Episode { id: string; projectId: string; number: number; title: string }
export interface Issue { code: string; file: string; message: string }
export interface PackageRecord {
  id: string; episodeId: string; title: string; packageVersion: number; fps: number; totalFrames: number; warnings: Issue[];
  packageId: string; packageHash: string; validatorVersion: string; createdAt: string;
}
export interface AssetRecord { id: string; type: 'svg' | 'image' | 'audio' | 'font'; path: string; bytes: number; sha256: string; license: string | null }
export interface Job {
  id: string; packageRecordId: string; status: 'pending' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: { stage: string; framesDone: number; framesTotal: number } | null;
  cancelRequested: boolean; error: { code: string; message: string } | null; warnings: string[]; createdAt: string;
  attempt: number; startedAt: string | null; finishedAt: string | null;
}

export const isActive = (job: Job) => job.status === 'pending' || job.status === 'queued' || job.status === 'running';

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/v1${path}`, init).catch(() => null);
  if (response?.status === 204) return undefined as T;
  const body = await response?.json().catch(() => null) as
    (T & { error?: { code: string; message: string; details?: { path: string; message: string }[] }; report?: { errors: { file: string; message: string }[] } }) | null | undefined;
  if (!response?.ok || !body) {
    const issues = [
      ...body?.report?.errors.slice(0, 5).map((e) => `${e.file}: ${e.message}`) ?? [],
      ...body?.error?.details?.slice(0, 5).map((e) => `${e.path}: ${e.message}`) ?? [],
    ];
    throw new Error([body?.error?.message ?? 'Cannot reach the CAS API. Is it running?', ...issues].join('\n'));
  }
  return body;
}

export const post = <T>(path: string, body?: unknown) => request<T>(path, body === undefined
  ? { method: 'POST' }
  : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const importZip = (episodeId: string, file: File) => request<PackageRecord>(
  `/packages/import?episodeId=${encodeURIComponent(episodeId)}`,
  { method: 'POST', headers: { 'content-type': 'application/zip' }, body: file },
);

/** Follows the cursor to the end of a list. */
export async function all<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '100', ...(cursor ? { cursor } : {}) });
    const page: { items: T[]; nextCursor: string | null } = await request(`${path}${path.includes('?') ? '&' : '?'}${query}`);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

export const outputUrl = (jobId: string) => `/v1/renders/${jobId}/output`;

/** Asks the API for the first byte of a video: proof that the file is there, and its size. */
export async function outputSize(jobId: string, signal?: AbortSignal): Promise<number> {
  const response = await fetch(outputUrl(jobId), { headers: { range: 'bytes=0-0' }, ...(signal ? { signal } : {}) }).catch(() => null);
  const size = Number(response?.headers.get('content-range')?.split('/')[1]);
  if (response?.status === 206 && size > 0) return size;
  const body = await response?.json().catch(() => null) as { error?: { code: string; message: string } } | null | undefined;
  throw new Error(body?.error ? `${body.error.code}: ${body.error.message}`
    : response ? `The video is not readable (HTTP ${response.status}).` : 'Cannot reach the CAS API. Is it running?');
}

export const send = <T>(method: 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown) => request<T>(path, body === undefined
  ? { method }
  : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
