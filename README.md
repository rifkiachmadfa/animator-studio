# Claude Animator Studio (CAS)

**Product direction:** CAS Studio — full browser-based animation production workspace, with a **2.5D visual pipeline**.

CAS separates creative authoring, studio UI, deterministic scene playback, and video rendering. Claude Project creates a validated, declarative production package; CAS Studio manages projects and previews; the render service turns the package into MP4.

## Architecture at a glance

- **Studio UI:** React + TypeScript + Vite.
- **Scene runtime:** HTML/CSS/SVG with a CAS-owned frame evaluator (ADR-003).
- **2.5D system:** layered SVG/DOM planes, CSS perspective/transforms, parallax camera, depth ordering and lighting overlays.
- **Effects:** PixiJS is an optional effects layer, not a dependency of every scene.
- **Render:** Playwright + Chromium for deterministic frame capture; FFmpeg for video/audio muxing and encoding.
- **Backend:** local Node.js + TypeScript API; SQLite metadata and job queue; files on the local filesystem (ADR-007).
- **Package contract:** versioned JSON manifest + scene JSON + referenced assets. No uploaded executable scripts.

## First output target

1080×1920, 9:16, 30 fps, H.264 MP4, AAC audio. Runtime and codec settings are profile-driven.

## Local backend

Phase 3A provides the API foundation. See [`apps/api/README.md`](apps/api/README.md).

```sh
pnpm install
pnpm build
pnpm --filter @cas/api start   # http://127.0.0.1:4000/v1/health
```

## Repository map

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/REPOSITORY_STRUCTURE.md`](docs/REPOSITORY_STRUCTURE.md), and [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Development status

**Current milestone status (2026-12-27):** Phase 0/Foundation, Phase 1/Package Foundation, Phase 2/Studio & Runtime, and Audio Engine A0–A7 and Phase 3/Local Production are **closed by owner acceptance**. Phase 4/Studio Production UI (4A–4E) was accepted by the owner on 2026-12-27. Phase 5 has not started; CAS is for local, single-owner use only. Local usage: [`docs/LOCAL_USAGE.md`](docs/LOCAL_USAGE.md). See [`docs/MILESTONE_CLOSURE.md`](docs/MILESTONE_CLOSURE.md) for the closure record and accepted limitations.
