# Phase 3 Plan — Local Production Backend and Render Engine

Status (2026-12-27): **3A merged to `main`. 3B implemented without new automated tests (owner request), awaiting acceptance. 3C implemented without new automated tests (owner request). 3D (frame capture) implemented without new automated tests. 3E (video and audio output) accepted after a successful render on the owner's Windows machine. 3F (production screen) implemented, awaiting the checklist in LOCAL_USAGE.md.**

## Audit summary (base commit `0b8c43c`)

Present: Package 1.0 schemas and `validateDocuments`; `loadPackage` (asset size and SHA-256); `evaluate`, `mountScene`, `createPlayer`; the `@cas/audio` mixer; authoring library and CLI; Studio preview of one bundled sample.

Missing before this phase: any API, database, storage, queue, worker or encoder. `apps/api` and `apps/render-worker` held only a README.

### Gaps that shape the plan
1. **The validator is incomplete.** No ZIP reading, ZIP safety, limits, SVG rules, PNG/WebP/WOFF2 signatures or `packageHash`/validation report (`PACKAGE_SPEC.md` sections 14–17). ADR-006 forbids uploads until these exist and are tested, so 3B builds them **before** the import route.
2. Studio only opens the bundled sample. 3F needs a minimal production screen (projects, episodes, import, render, progress, download). The full UI stays in Phase 4.
3. Golden pixels exist for linux-x64 only. Determinism is guaranteed within one render environment (`PACKAGE_SPEC.md` section 18), not between Windows and Linux.
4. FFmpeg is neither bundled nor version-checked.
5. No CI. Windows behaviour is untested.

### Conflicts and how they are resolved (newest milestone decision wins)
| Older text | Resolution |
|---|---|
| PostgreSQL, Redis/BullMQ, S3 (ADR-001, `ARCHITECTURE.md`, README) | SQLite and filesystem (ADR-007) |
| "All endpoints require authentication" (old `API_CONTRACT.md`) | No authentication; loopback only, Host and Origin checks |
| Trusted-input threat model (`MILESTONE_CLOSURE.md`) | The Phase 3 instructions still require safe ZIP import; 3B implements it |
| Worker in a container without network (`SECURITY.md`, `ARCHITECTURE.md`) | No Docker. See 3D: browser requests are blocked, but this is not OS-level isolation |
| GSAP (older project instructions) | CAS evaluator (ADR-003) |

## Dependencies
3A → 3B → 3C → 3D → 3E → 3F. Inside 3B: ZIP reader and validator first, then storage, then routes.

## 3A — Backend foundation (done)
`apps/api`: configuration, data layout, instance lock, SQLite with migrations, health route, error shape, logging, shutdown.

## 3B — Projects, episodes, packages, assets (implemented)
- `apps/api/src/package/`: strict ZIP reader, SVG rules, PNG/WebP/WOFF2 signatures, report; then the existing `loadPackage`. No schema change.
- Storage: `projects/<projectId>/{project.json, characters/, assets/, episodes/<episodeId>/{episode.json, packages/<recordId>/{package.zip, report.json}, renders/}}`.
- Differences from the design: the validator is in `apps/api` because it uses `loadPackage`; packages are **not extracted**, so entry names never reach the file system (the 3D worker reads the ZIP with the same reader); the upload is held in memory, one import at a time.
- Startup: `temp/` is emptied; folders without a database record move to `orphaned/`, never deleted.
- **Not done: automated tests**, including hostile-archive fixtures. ADR-006 opens uploads only once the validator is "complete and tested", so this is a required follow-up.
- The SVG attribute allowlist (`package/svg.ts`) did not exist before; it needs owner approval. `characters/` and `assets/` are reserved for Phase 4.

## 3C — Render queue (implemented)
Code: `apps/api/src/render/`. No worker ships yet, so jobs stay `queued`. Concurrency is fixed at 1. A clean shutdown requeues the running job without using up an attempt. **Not done: automated tests** for the queue, runner and routes.

- Table `render_jobs`: status, progress, attempt, cancel flag, worker token, heartbeat, error code, timestamps.
- `pending` = created, not yet checked; `queued` = ready. Then `running` → `completed` | `failed` | `cancelled`. A queued job cancels at once; a running one through the flag.
- One worker by default. A claim is a single conditional update. Every worker write carries its token, so a stale worker cannot change a job.
- Recovery at startup: `running` jobs go back to `queued` if attempts remain (default 2), else `failed`; partial output is removed. A worker exits when its parent's IPC channel closes. A missed heartbeat while the API runs kills the child and applies the same rule.
- Only infrastructure failures retry. Invalid input fails at once.

## 3D — Render worker (implemented)
`completed` currently means all PNG frames were written; there is no MP4 until 3E. One scene is mounted at a time. The API finds the built worker next to itself; the worker imports the API's ZIP reader. **Not done: automated determinism test**, Windows verification.

- `apps/render-worker`, forked by the API, talking over IPC. Only the parent writes the database.
- Playwright stays pinned at 1.63.0, the version the Phase 2 tests use.
- Bundle the existing runtime with esbuild; serve it and the package from intercepted requests; abort every other request. No package script is run.
- Mount with `mountScene`; for each global frame call `evaluate` and `render`, then screenshot. No playback controller or wall clock.
- Reuse the flags of the Phase 2 harness (`--force-color-profile=srgb --disable-gpu --disable-partial-raster`): partial raster made pixels depend on seek history.
- Determinism test: same frames in order, shuffled and in a fresh browser.

## 3E — Encode and mux (implemented, not tested)
Differences from the design: the PNG sequence is kept on disk until the video is valid, because streaming capture into the encoder has not been measured; the files are fed to FFmpeg through stdin, so a killed worker does not leave an encoder running for long. PCM is passed as f32le. **Not done:** any test or trial render, the audio duration tolerance measurement, cancellation during encode, Windows verification.

- Audio: `buildTimeline` and `createMixer` in Node write the finished PCM; FFmpeg only encodes it. Record clipped samples.
- Video: PNG frames to `libx264`, `yuv420p`, BT.709 matrix and tags, CRF from the render profile; AAC at the profile bitrate, 48 kHz stereo.
- Disk: stream frames into FFmpeg instead of keeping a PNG sequence, if measurement confirms this is as reliable.
- FFmpeg is found on `PATH` or by setting, started with an argument array, version recorded. `libx264` makes such a build GPL; review before redistributing one.
- Validate with `ffprobe` (size, FPS, frame count, codecs, color tags, streams) and a full decode. Rename to the final name only after that. AAC priming affects the reported duration, so set the tolerance from measurement.

## 3F — End to end
Minimal Studio screen through the Vite proxy (or static build served by the API), the existing `cas-first-horror` zipped by a maintainer script, restart and cancellation tests, local usage guide.

## Open questions for the owner
None block 3B. Windows verification needs either a Windows CI runner or a manual run by the owner.
