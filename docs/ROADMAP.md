# CAS Roadmap

Status updated: 2026-12-27. Phase closure is recorded in [MILESTONE_CLOSURE.md](MILESTONE_CLOSURE.md).

## Phase 0 — Foundation
- [x] Lock Full Studio + 2.5D direction
- [x] Define package-first architecture and repository boundaries
- [x] Define safe declarative import principles
- [x] Architecture and repository foundation accepted by owner

## Phase 1 — Package Foundation
- [x] Package 1.0 schemas and generated types
- [x] Package validation and asset/reference checks
- [x] Sample production package
- [x] Compatibility and versioning policy
- [x] Phase 1 accepted and closed by owner

## Phase 2 — Studio & Scene Runtime
- [x] SVG/DOM stage and depth-plane renderer
- [x] CAS cue evaluator with deterministic frame seeking
- [x] Camera parallax, depth ordering, atmosphere and transitions
- [x] Character rig parts, poses and expressions
- [x] Browser preview and integration harness
- [x] Phase 2 accepted and closed by owner

## Audio Engine — A0–A7
- [x] A0 — Decisions and ADRs
- [x] A1 — WAV parsing, validation and deterministic mixer
- [x] A2 — Audio preview and playback synchronization
- [x] A3 — Caption rendering
- [x] A4 — Voice-over ingestion and scene duration synchronization
- [x] A5 — Transcription and caption synchronization workflow
- [x] A6 — SFX library and asset management
- [x] A7 — Horror Intelligence and automatic SFX placement
- [x] Audio Engine A0–A7 accepted and closed by owner

## Phase 3 — Local Production Backend & Render Engine
Plan and status: [PHASE_3_PLAN.md](PHASE_3_PLAN.md). 3A (backend foundation) is merged; 3B (persistence and import) is implemented without new automated tests; 3C (render queue) likewise. The items below are still open.

- [ ] Local API for projects, episodes, packages and render jobs
- [ ] Persistent project and asset storage
- [ ] Render queue and job lifecycle
- [ ] Isolated Playwright/Chromium frame renderer
- [ ] FFmpeg H.264/AAC encoding and muxing
- [ ] Progress, cancellation, diagnostics and output validation
- [ ] End-to-end local production workflow

## Phase 4 — Studio Production UI
- [ ] Dashboard and project/episode browser
- [ ] Persistent character and asset library
- [ ] Storyboard and scene editor
- [ ] Timeline and cue inspector
- [ ] Render queue and output management

## Phase 5 — Optional Distribution & Production Hardening
- [ ] Optional multi-user authentication and access control
- [ ] Optional cloud/object storage and deployment
- [ ] Resource quotas, lifecycle policies and operational monitoring
- [ ] Additional security and performance hardening for remote/untrusted use

## Planning rules
- Phase 3 targets a **local-first, single-owner workflow**. Do not introduce SaaS-only infrastructure unless a concrete requirement justifies it.
- Keep Package 1.0 backward-compatible. Any contract change requires an ADR and owner approval.
- Preserve deterministic integer-frame evaluation and reproducible rendering.
- Owner-accepted limitations from earlier milestones are tracked in [MILESTONE_CLOSURE.md](MILESTONE_CLOSURE.md); they are not silently represented as automated test coverage.
