# ADR-001: CAS Full Studio and 2.5D Architecture

- Status: Accepted as proposed baseline
- Date: 2026-12-26
- Amended: GSAP is replaced by a CAS-owned evaluator (ADR-003).
- Amended: PostgreSQL, Redis/BullMQ and S3 are replaced by SQLite and the filesystem (ADR-007).

## Context
CAS needs to turn Claude-authored creative packages into repeatable vertical videos while eventually offering a browser-based studio.

## Decision
Use a pnpm TypeScript monorepo. React is the studio UI, not the animation renderer. Use a declarative JSON package contract, SVG/HTML/CSS scene runtime, CAS-owned frame evaluator (ADR-003), CSS 3D depth planes, optional PixiJS effects, Playwright/Chromium capture and FFmpeg encoding. API and workers are separate deployables; use PostgreSQL, Redis/BullMQ and S3-compatible storage.

## Consequences
- More initial architecture than a one-off script, but clean separation of authoring, editing and rendering.
- Package format remains independent from any single rendering library.
- 2.5D effects remain achievable without a full 3D engine in v1.
- Rendering and imported content require strict isolation.
