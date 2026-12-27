# Phase 4 Plan — Studio Production UI

**Closed by owner acceptance on 2026-12-27.** The status notes below are historical. See [MILESTONE_CLOSURE.md](MILESTONE_CLOSURE.md).

Status (2026-12-27): **4B: shared library implemented per [ADR-008](DECISIONS/ADR-008-asset-library.md); no tests written or run; awaiting owner review. 4A: implemented. Typecheck and build only; unit tests, browser tests and the manual smoke test have not been run. No Phase 4 work has been accepted yet.**

## Goal

Turn the Phase 3 local production backend into a cohesive, usable desktop-first animation production workspace. The Studio remains a browser UI backed by the local API on the same Windows/Linux computer.

## Baseline and constraints

- Phase 0–3 and Audio Engine A0–A7 are owner-accepted closed milestones. See [MILESTONE_CLOSURE.md](MILESTONE_CLOSURE.md).
- Existing Studio is React 19 + TypeScript + Vite + Tailwind.
- Existing `ProductionPage` is a minimal Phase 3F UI for projects, episodes, package ZIP import, render jobs, and MP4 output. Extend/reorganize it; do not discard working Phase 3 flows.
- Phase 3 API, SQLite persistence, filesystem storage, render queue, Playwright worker, and FFmpeg pipeline remain the production backend. Do not create a second backend or duplicate persistence.
- Keep the application local-first and single-owner. No mandatory cloud, SaaS, PostgreSQL, Redis, MinIO, Docker, or multi-user authentication.
- Keep Package 1.0 backward-compatible. Any contract/schema change requires an ADR and owner approval.
- Keep scene evaluation and render behavior deterministic. Audio Engine A0–A7 is reused, not rewritten.
- Windows and Linux path handling must remain portable.
- Do not claim platform support or tests that have not actually been run.

## Workstreams

### 4A — Studio Shell and Project Dashboard

- Audit current Studio routes, components, API client, design tokens, and Phase 3F production screen.
- Establish the application shell/navigation and a coherent production workspace layout.
- Build a dashboard/project browser using the existing API for project and episode data.
- Preserve create/select project and episode, package import, render status, cancellation, preview, and MP4 download.
- Provide empty, loading, error, and API-offline states.
- Establish reusable UI primitives and responsive desktop/tablet layout without introducing a new UI framework unnecessarily.
- No new backend endpoints unless a concrete missing requirement is documented and approved.

**4A acceptance:** typecheck, unit/browser tests for core navigation and project flows, build, and a manual local smoke test against the existing Phase 3 API. Existing production functionality must not regress.

### 4B — Character and Asset Libraries

- Persistent library browsing and management using existing storage/API capabilities.
- Character identity, versioning, preview thumbnails, tags, and asset references.
- Asset import/validation and clear distinction between reusable canonical assets and episode-local assets.
- Define how an episode references a library character without silently copying or mutating canonical identity.
- Character/asset schema changes require an ADR and explicit owner approval.

### 4B extension — Art Direction and Claude continuity

Proposed, not started. See [PHASE_4B_EXTENSION_AUDIT.md](PHASE_4B_EXTENSION_AUDIT.md), ADR-009 and ADR-010.

### 4C — Storyboard and Scene Editor

- Episode scene list and storyboard navigation.
- Scene overview, thumbnail/preview, duration, ordering, and scene metadata.
- Edit scene content through the existing declarative package/authoring model.
- Do not introduce arbitrary script execution or bypass package validation.
- Define safe save/version behavior before editing persisted packages.

#### 4C status (2026-12-27)

**Implemented, typecheck and build only** (per owner instruction): storyboard board and rail, add/duplicate/delete/reorder, scene names and descriptions, canvas selection and dragging, scene and element properties, layer order, library characters/props/backgrounds by version, series style notes, scene preview on the existing runtime, save as a new package version ([ADR-011](DECISIONS/ADR-011-storyboard-revisions.md), proposed).

**Not tested:** no unit, API or browser tests were written or run; no manual run of the app.

**Deferred:** creating a package from nothing; adding or removing depth planes by hand; captions and audio editing; deleting old package versions; drafts that survive a page reload (the browser warns before leaving).

### 4D — Timeline and Cue Inspector

- Timeline tracks and time/frame ruler.
- Select, inspect, and edit supported cues with integer-frame timing.
- Character movement/pose/expression, camera, captions, voice-over, music, and SFX workflows reuse existing runtime/audio contracts.
- Preserve deterministic seeking and audio synchronization.
- Any new cue contract requires ADR and owner approval.

#### 4D status (2026-12-27)

**Implemented, typecheck and build only** (per owner instruction): frame and time ruler, playhead, zoom, scroll, tracks, add/move/resize/duplicate/delete, cue inspector, scene and episode audio, undo/redo. No new contract. Details and limits: [TIMELINE.md](TIMELINE.md).

**Not done:** unit and browser tests, manual run, screenshots, owner review.

### 4E — Render Queue and Output Management

- Integrate the Phase 3 render lifecycle into the main workspace.
- Job progress, stage, cancellation, errors, warnings, output preview, and file location/download.
- Preserve existing render API behavior; improve UI and diagnostics, not the render engine.
- Provide recoverable states when the local API or worker is unavailable.

#### 4E status (2026-12-27)

**Implemented, typecheck and build only** (per owner instruction): Renders screen (queue, history, outputs, details), review of the package snapshot before a job is created, cancel, new job from the same snapshot, output availability check, preview and download. No API, database or worker change. Details: [RENDER_WORKFLOW.md](RENDER_WORKFLOW.md). Possible API extension: [ADR-012](DECISIONS/ADR-012-render-report.md) (proposed, not implemented).

**Not done:** unit, browser and render integration tests, manual run, screenshots, owner review.

## Delivery rules

1. Work on a feature branch, never directly on `main`.
2. Start with a source audit and a short implementation plan for the active subphase.
3. Implement one subphase at a time; do not silently expand scope.
4. Run relevant tests, typecheck, and build. Report commands and actual results.
5. Do not invent test results or claim manual checks were performed.
6. Keep docs and roadmap synchronized with merged/owner-accepted work.
7. Stop after 4A and request owner review before beginning 4B.

## Explicit non-goals for Phase 4

- Cloud sync, multi-user collaboration, SaaS deployment, and remote public uploads.
- Replacing the Phase 3 backend or render pipeline.
- Rewriting Audio Engine A0–A7.
- Generative video rendering.
- Unrestricted scripting inside imported project packages.

## First task

Begin with **4A only**: audit the current Studio UI and API usage, map existing reusable components, propose the smallest coherent shell/dashboard design, then implement and verify 4A. Preserve the existing Phase 3F production workflow. Stop for owner review when 4A acceptance evidence is ready.
