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
Plan: [PHASE_3_PLAN.md](PHASE_3_PLAN.md). Usage: [LOCAL_USAGE.md](LOCAL_USAGE.md).

- [x] Local API for projects, episodes, packages and render jobs
- [x] Persistent project and asset storage
- [x] Render queue and job lifecycle
- [x] Playwright/Chromium frame renderer in a separate process (no OS-level isolation)
- [x] FFmpeg H.264/AAC encoding and muxing
- [x] Progress, cancellation, diagnostics and output validation
- [x] End-to-end local production workflow
- [x] Phase 3 accepted and closed by owner

## Phase 4 — Studio Production UI
- [ ] Dashboard and project/episode browser (4A implemented; tests and owner review pending)
- [ ] Persistent character and asset library (4B implemented per ADR-008; tests and owner review pending)
- [ ] Art direction and Claude asset continuity (4B extension; proposed in ADR-009 and ADR-010)
- [ ] Storyboard and scene editor (4C implemented per proposed ADR-011; typecheck and build only, tests and owner review pending)
- [ ] Timeline and cue inspector (4D implemented; typecheck and build only, tests and owner review pending)
- [ ] Render queue and output management (4E implemented; typecheck and build only, tests and owner review pending)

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
