# API Contract v1

Base URL `http://127.0.0.1:4000`. JSON, UTF-8. **Health (3A) and the 3B routes are implemented.** Routes marked 3C and 3E are drafts.

## Common rules
- No authentication. The API listens on loopback only.
- `Host` must be `127.0.0.1`, `localhost` or `[::1]`. An `Origin` header, if present, must be a local `http(s)` origin. No CORS headers are sent.
- Responses have `x-request-id`. Errors from the HTTP layer itself (unparsable request: in the body only; unsupported `Expect`: a bare `417`) do not.
- Unknown body properties and query parameters are errors.

## Errors
```ts
{ error: { code: string; message: string; requestId: string; details?: { path: string; message: string }[] } }
```
| Status | Code |
|---|---|
| 400 | `BAD_REQUEST`, `VALIDATION_FAILED` |
| 403 | `HOST_NOT_ALLOWED`, `ORIGIN_NOT_ALLOWED` |
| 404 | `NOT_FOUND` |
| 413 / 414 / 415 | `PAYLOAD_TOO_LARGE` / `URI_TOO_LONG` / `UNSUPPORTED_MEDIA_TYPE` |
| 500 | `INTERNAL_ERROR` (no internal detail) |

Clients should branch on `code`, not `message`.

## Implemented

### GET /v1/health
`200` when the database is readable, otherwise `503`, both with:
```ts
{
  status: 'ok' | 'error';
  service: 'cas-api';
  version: string;
  uptimeSeconds: number;
  database: { ok: boolean; schemaVersion: number | null };
}
```

## Projects, episodes, packages (3B) and renders (3C), implemented
- IDs are UUIDs. `cursor` is the opaque value from `nextCursor`; `limit` defaults to 50.
- Request values are not type-coerced.
- Error codes: `409 EPISODE_NUMBER_TAKEN`, `409 PACKAGE_VERSION_CONFLICT`, `422 PACKAGE_INVALID` with `report: { valid, schemaVersion, validatorVersion, packageHash, errors: Issue[], warnings: Issue[], stats }`.
- Deletes remove the files too. They answer `409 RENDER_IN_PROGRESS` while a job is running; waiting jobs are deleted with their episode.
- Renders: `409 RENDER_FINISHED` on cancelling a completed, failed or cancelled job. `progress` is null unless the job is running or completed; `framesDone` counts within the current `stage` and restarts when the stage changes. `warnings` is filled when a job completes.
- The Studio confirms that a video exists with `Range: bytes=0-0` on the output route and reads its size from `Content-Range`.
- Output: `409 RENDER_NOT_COMPLETED`; `404 OUTPUT_MISSING` for a job completed before 3E; `416 RANGE_NOT_SATISFIABLE`. One byte range is supported; other `Range` forms get the whole file.
- Job history is listed oldest first. A failed job is retried by creating a new one.

Shared types. IDs are server-generated strings; times are ISO 8601 UTC.
```ts
type Page<T> = { items: T[]; nextCursor: string | null };          // query: ?limit=1..100&cursor=
type Project = { id: string; name: string; description: string; createdAt: string; updatedAt: string };
type Episode = { id: string; projectId: string; number: number; title: string; description: string; createdAt: string; updatedAt: string };
type Issue   = { code: string; severity: 'error' | 'warning'; file: string; pointer: string; message: string };
type PackageRecord = {
  id: string; episodeId: string; packageId: string; packageVersion: number; packageHash: string;
  validatorVersion: string; title: string; fps: number; totalFrames: number; warnings: Issue[]; createdAt: string;
};
type AssetRecord = { id: string; type: 'svg' | 'image' | 'audio' | 'font'; path: string; bytes: number; sha256: string; license: string | null };
type Job = {
  id: string; packageRecordId: string;
  status: 'pending' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: { stage: 'prepare' | 'frames' | 'audio' | 'encode' | 'validate'; framesDone: number; framesTotal: number } | null;
  attempt: number; cancelRequested: boolean;
  error: { code: string; message: string } | null; warnings: string[];
  createdAt: string; startedAt: string | null; finishedAt: string | null;
};
```

| Phase | Method and path | Request | Success |
|---|---|---|---|
| 3B | `GET /v1/projects` | page query | `200 Page<Project>` |
| 3B | `POST /v1/projects` | `{ name: 1..200, description?: 0..2000 }` | `201 Project` |
| 3B | `GET /v1/projects/:projectId` | — | `200 Project & { episodes: Episode[] }` |
| 3B | `PATCH /v1/projects/:projectId` | `{ name?, description? }`, at least one | `200 Project` |
| 3B | `DELETE /v1/projects/:projectId` | — | `204`; `409` while a job is running |
| 3B | `GET /v1/projects/:projectId/episodes` | page query | `200 Page<Episode>` |
| 3B | `POST /v1/projects/:projectId/episodes` | `{ number: 1..9999, title: 1..200, description? }` | `201 Episode`; `409` number taken |
| 3B | `GET`, `PATCH`, `DELETE /v1/episodes/:episodeId` | as for projects | `200`, `200`, `204` |
| 3B | `POST /v1/packages/import?episodeId=` | ZIP body, `application/zip`, at most 200 MB (this route raises the 1 MB body limit) | `201 PackageRecord`; `200` if identical; `409` version conflict; `422 { error, report }` |
| 3B | `GET /v1/episodes/:episodeId/packages` | page query | `200 Page<PackageRecord>` |
| 3B | `GET /v1/packages/:packageRecordId` | — | `200 PackageRecord` |
| 3B | `GET /v1/packages/:packageRecordId/assets` | page query | `200 Page<AssetRecord>` |
| 3C | `POST /v1/renders` | `{ packageRecordId }` (profile comes from the package) | `202 Job` |
| 3C | `GET /v1/renders` | page query, `status?`, `episodeId?` | `200 Page<Job>` |
| 3C | `GET /v1/renders/:jobId` | — | `200 Job` |
| 3C | `POST /v1/renders/:jobId/cancel` | — | `202 Job`; `409` if already finished |
| 3E | `GET /v1/renders/:jobId/output` | `Range` supported | `200`/`206 video/mp4`; `409` if not completed |

`:packageRecordId` replaces the draft's `:packageId`, because a manifest `packageId` repeats across versions. The output route streams the file: local use needs no signed URL.

## Library views (4B, ADR-008)
Read-only. Both read the stored `package.zip`.

| Method and path | Success |
|---|---|
| `GET /v1/packages/:packageRecordId/characters` | `200 { items: CharacterDefinition[] }`, each as in the package (Package 1.0) |
| `GET /v1/packages/:packageRecordId/assets/:assetId/content` | `200` with the asset bytes and media type; sandboxing `Content-Security-Policy`; `404 NOT_FOUND` for an unknown asset |

## Shared library (4B, ADR-008)
Lists answer `{ items, nextCursor: null }`. Errors: `422 ASSET_INVALID`, `422 CHARACTER_INVALID` (with `details`), `409 CHARACTER_EXISTS`, `409 CHARACTER_ID_MISMATCH`.

| Method and path | Request |
|---|---|
| `GET /v1/library/assets` | |
| `POST /v1/library/assets?name&extension&license&category&tags` | bytes, `application/octet-stream`, at most 120 MB |
| `POST /v1/library/assets/import` | `{ packageRecordId, assetId }` |
| `PATCH /v1/library/assets/:sha256` | `{ name?, license?, category?, tags? }` |
| `GET /v1/library/assets/:sha256/content` | |
| `GET`, `POST /v1/library/characters` | `{ definition, assets: { assetId: sha256 }, name?, description?, tags?, note? }` |
| `POST /v1/library/characters/import` | `{ packageRecordId, characterId }` |
| `GET`, `PATCH /v1/library/characters/:id` | `{ name?, description?, tags?, references? }` |
| `POST /v1/library/characters/:id/versions` | `{ definition, assets, note? }` |
| `PUT /v1/episodes/:id/characters/:characterId` | `{ version }` |
| `DELETE /v1/episodes/:id/characters/:characterId` | |

## Art direction (4B extension, ADR-009)
Errors: `422 ART_INVALID`, `409 ART_VERSION_CONFLICT`, `409 ASSET_EXISTS`, `422 PROPOSAL_INVALID`, `409 PROPOSAL_STALE`, `409 PROPOSAL_DECIDED`.

| Method and path | Request |
|---|---|
| `GET`, `PUT /v1/art/documents/:kind?subject=` | `{ baseVersion, content }` |
| `GET /v1/art/references?subjectType&subjectId` | |
| `POST /v1/art/references` | `{ subjectType, subjectId, subjectVersion, sha256, purpose, note }` |
| `DELETE /v1/art/references/:id` | |
| `GET /v1/art/status` | approved versions and design asset hashes |
| `GET`, `POST /v1/art/assets` | `{ key, name, kind, sha256, description?, note? }` |
| `POST /v1/art/assets/:key/versions` | `{ sha256, note? }` |
| `GET /v1/art/context?projectId&episodeId` | returns `application/zip` |
| `POST /v1/art/proposals?projectId` | ZIP body, `application/zip`, at most 100 MB |
| `GET /v1/art/proposals?projectId` | |
| `GET /v1/art/proposals/:id`, `GET .../files?path=` | |
| `DELETE /v1/art/proposals/:id` | 204; the library is not changed. With approved items the proposal is only hidden |
| `POST /v1/art/proposals/:id/items/:ordinal` | `{ decision: approve, reject or revise, comment? }` |

## Package documents and art check
| Method and path | Request | Success |
|---|---|---|
| `GET /v1/packages/:id/documents` | | `200 { documents: { manifest, assetIndex, renderProfile, scenes, characters } }` |
| `GET /v1/art/check?projectId&version` plus `characterId` or `assetKey` | | `200 { checks, guidance, references }` |

## Proyek dan aset (Fase 3)
- `Project` memiliki `ratio`: `9:16` (default), `16:9`, atau `both`. Diterima oleh `POST` dan `PATCH /v1/projects`.
- `GET /v1/art/prompt?projectId=&target=characters|world` -> `{ prompt }`.
- `GET /v1/art/prompt/pack` dengan query yang sama -> ZIP context berisi `PROMPT.md`.
- `POST /v1/art/proposals/:id/approve-all` -> detail proposal ditambah `failures: { ordinal, message }[]`.

## Episode, ekspor, dan pemeriksaan (Fase 4 dan 5)
- `Episode` memiliki `script` (maks. 20000), `visualNotes` (maks. 8000), dan `hasAudio`. `PATCH /v1/episodes/:id` menerima `script` dan `visualNotes`.
- `PUT /v1/episodes/:id/audio` (`application/octet-stream`, WAV PCM 48 kHz, maks. 120 MB) -> `Episode`; `422 AUDIO_INVALID`. MP3 dikonversi di Studio.
- `GET /v1/episodes/:id/audio` -> `audio/wav`.
- `GET /v1/episodes/:id/prompt` -> `{ prompt }`; `GET /v1/episodes/:id/context` -> ZIP. `422 EPISODE_INCOMPLETE` tanpa naskah atau audio; `422 LIBRARY_ID_CONFLICT` bila dua aset memakai ID sama.
- ZIP context: `PROMPT.md`, `SERIES_BIBLE.md`, `EPISODE_BRIEF.md`, `audio/narration.wav`, `library/`, `sfx/`, `fonts/`, `example/`, `schemas/`, `PACKAGE_SPEC.md`. Tanpa timestamp dan path lokal.
- ZIP context episode dan ZIP prompt aset hanya memuat karakter dan aset yang disetujui di proyek itu. Karakter yang di-pin ke episode ikut masuk. Item library tanpa proyek tidak ikut.
- `GET /v1/packages/:id/check` -> `{ ratio, findings: { level: diff|info, code, subject, message }[] }`. Hanya laporan; API tidak menolak render karena perbedaan, Studio yang meminta persetujuan pemilik.
- Library dipakai bersama semua proyek. Ekspor mengambil karakter dan aset yang disetujui di proyek ini, ditambah yang tidak berasal dari proposal proyek mana pun.
