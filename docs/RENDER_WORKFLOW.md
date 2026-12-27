# Render workflow and snapshots (Phase 4E)

Status: **implemented; typecheck and build only. Not tested, not run in a browser, not owner-accepted.**

Edit episode → save a package version → **Review and render** (Production) → **Create render job** → monitor in **Renders** → preview → download.

## Snapshot
A job references one stored package record. A stored package is never changed: an edit becomes a new version (ADR-011). The worker reads only that record's `package.zip` and never the library, so a later library version, approval or Series Bible change does not alter a queued, running or finished job. Deleting an episode removes its packages, jobs and videos.

## What the review and job details show
Project (the series), episode, package id, version and SHA-256, validator version, render profile, characters with design version and library pin, asset hashes, audio references and import warnings. All from existing endpoints (`/packages/:id`, `/documents`, `/assets`).

## Not recorded or not possible yet
- The Series Bible version at render time.
- Library pins come from `reports/library-lock.json`. It is informational: an imported ZIP can claim anything or omit it.
- A package imported as a ZIP is not linked to the library. Composition exists only for content added in the scene editor (ADR-011, proposed).
- Approval is not enforced at render time. The review shows where the current approval differs from the pinned version.
- The stored ZIP is not compared with its recorded hash before rendering.
- `render.json` (engine versions, output details) is written by the worker but not exposed by the API.
- Per-job render settings, and retry of an existing job. "Render this snapshot again" creates a new job.
- Errors of automatic earlier attempts: the queue keeps only the last one.
- Worker health: the API does not report it. The Studio only warns when a queued job is not picked up for 15 seconds.

## Job states
`pending`, `queued`, `running`, `completed`, `failed`, `cancelled`, as reported by the API. Progress is frames within the current stage (`prepare`, `frames`, `audio`, `encode`, `validate`). `completed` means the worker validated the video; the Studio also checks that the file is still there before offering it.
