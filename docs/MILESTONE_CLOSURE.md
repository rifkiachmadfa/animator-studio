# Milestone Closure Record

**Date:** 2026-12-27  
**Repository:** `rifkiachmadfa/animator-studio`  
**Base commit:** `f2b24c8d33732c89a8a3ffc4a25f2469fe4134c4` (`a7`)  
**Decision authority:** Project owner

## Decision

The project owner has explicitly accepted closure of the following milestones:

| Milestone | Status | Closure basis |
|---|---|---|
| Phase 0 — Foundation | Closed | Architecture and repository direction accepted |
| Phase 1 — Package Foundation | Closed | Package contract, validation foundation and sample accepted |
| Phase 2 — Studio & Scene Runtime | Closed | Runtime, preview and integration implementation accepted |
| Audio A0 — A7 | Closed | Audio architecture and implemented workflows accepted |

**Phase 3 is authorized to start.** Its target is a local-first, single-owner production workflow. This is a milestone decision, not a claim that Phase 3 has already been implemented.

## Operating assumptions

- CAS is initially operated locally by its owner.
- Phase 3 does not need SaaS-first authentication, public multi-tenant infrastructure, or cloud deployment.
- Package validation remains useful for integrity and predictable local operation, but the initial threat model is trusted, owner-operated local input.
- Remote access, multi-user operation, public uploads, or processing untrusted third-party packages require a renewed security review before enabling those capabilities.
- Package 1.0 remains the compatibility baseline. Contract changes require an ADR and owner approval.

## Accepted limitations and follow-up items

The following items remain visible in historical progress and test documentation. They are **not represented as completed tests** merely because the milestones are closed:

1. Some Phase 1 validator/security edge cases and golden fixtures may not have exhaustive automated coverage.
2. Phase 2 visual/runtime behavior has documented environment and scale limits; browser tests do not establish performance on every device.
3. A2 includes a manual listening check across real output devices.
4. A4/A5 include workflow and transcription quality evaluations that may require owner-run checks with real Indonesian recordings and a local whisper.cpp installation/model.
5. A6 records seven starter SFX assets; their commercial-use and redistribution rights must be confirmed by the owner before redistributing the audio files publicly or commercially.
6. A7's rules and review workflow are accepted for the current local workflow; future changes should add regression tests for determinism, trigger gating, polyphony, and preserving manual edits.
7. AAC/MP4 encoding and the production render worker belong to Phase 3, not the closed audio foundation.

These are transparent accepted limitations and future hardening tasks. Do not rewrite historical test results to imply tests were run when they were not.

## Phase 3 scope

Phase 3 starts with the smallest reliable local architecture:

- Local API for projects, episodes, packages, and render jobs.
- Persistent project and asset storage with a clear filesystem layout.
- A local render queue and observable job lifecycle.
- A pinned Playwright/Chromium renderer using deterministic frame capture.
- FFmpeg H.264 video and AAC audio encoding/muxing.
- Progress, cancellation, structured diagnostics, cleanup, and output validation.
- End-to-end proof: load an accepted package, render it locally, and verify the resulting MP4.

Choose the simplest maintainable local implementation. PostgreSQL, Redis/BullMQ, and S3-compatible storage are architectural options, not mandatory dependencies unless measurements or requirements justify them. Keep future migration paths open without prematurely building cloud infrastructure.

## Definition of done for this closure patch

- Roadmap reflects accepted milestone status.
- README points to this closure record and Phase 3.
- Historical progress documents are clearly labeled as historical snapshots.
- No source code, package schema, runtime behavior, or test result is changed by this documentation-only patch.

## Phase 3 closure (2026-12-27)

**Base commit:** `6c2dc3f`. **Decision authority:** project owner.

Phase 3 (3A–3F), the local production backend and render engine, is closed.

**Basis:** the owner rendered the sample on Windows to a validated MP4, checked it, then reported testing the production screen and asked for closure. Results of the individual `LOCAL_USAGE.md` checklist items were not recorded.

**Accepted limitations. These are not completed tests:**
1. No new automated tests for 3B–3F.
2. The ZIP validator has no hostile-archive tests. ADR-006 requires them before uploads are opened, so import only packages you trust.
3. No render determinism test.
4. The end-to-end workflow is not verified on Linux. There is no CI.
5. The SVG attribute allowlist (`apps/api/src/package/svg.ts`) has no recorded owner review.
6. Review FFmpeg's GPL terms before redistributing a build with `libx264`.

## Phase 4 — Studio Production UI (2026-12-27)

The project owner reported that manual testing passed and asked to finalize for production. Subphases 4A–4E are closed and ADR-011 is accepted. ADR-010 and ADR-012 remain proposed.

Automated checks run on `a9c503b` (Linux, Node 22): build, typecheck, 307 unit/API tests and 10 Studio browser tests passed.

Accepted limitations:

- The automated tests do not cover most 4A–4E screens (library, storyboard, timeline, render queue). The owner's manual test is the evidence for them.
- The scene-runtime browser tests and an end-to-end render were not part of this check.
- "Production" means local, single-owner use. There is no authentication; do not expose the API to a network (Phase 5).
