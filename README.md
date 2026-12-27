# Claude Animator Studio (CAS)

**Product direction:** CAS Studio — full browser-based animation production workspace, with a **2.5D visual pipeline**.

CAS separates creative authoring, studio UI, deterministic scene playback, and video rendering. Claude Project creates a validated, declarative production package; CAS Studio manages projects and previews; the render service turns the package into MP4.

## Architecture at a glance

- **Studio UI:** React + TypeScript + Vite.
- **Scene runtime:** HTML/CSS/SVG with a CAS-owned frame evaluator (ADR-003).
- **2.5D system:** layered SVG/DOM planes, CSS perspective/transforms, parallax camera, depth ordering and lighting overlays.
- **Effects:** PixiJS is an optional effects layer, not a dependency of every scene.
- **Render:** Playwright + Chromium for deterministic frame capture; FFmpeg for video/audio muxing and encoding.
- **Backend:** Node.js + TypeScript API; PostgreSQL metadata; Redis + BullMQ jobs; S3-compatible object storage.
- **Package contract:** versioned JSON manifest + scene JSON + referenced assets. No uploaded executable scripts.

## First output target

1080×1920, 9:16, 30 fps, H.264 MP4, AAC audio. Runtime and codec settings are profile-driven.

## Repository map

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/REPOSITORY_STRUCTURE.md`](docs/REPOSITORY_STRUCTURE.md), and [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Development status

**Current milestone status (2026-12-27):** Phase 0/Foundation, Phase 1/Package Foundation, Phase 2/Studio & Runtime, and Audio Engine A0–A7 are **closed by owner acceptance**. Phase 3 is the next active milestone. See [`docs/MILESTONE_CLOSURE.md`](docs/MILESTONE_CLOSURE.md) for the closure record and accepted limitations.
