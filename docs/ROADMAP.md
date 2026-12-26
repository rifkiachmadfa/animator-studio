# CAS Roadmap

## Phase 0 — Foundation (current)
- [x] Lock Full Studio + 2.5D direction
- [x] Define package-first architecture and repository boundaries
- [x] Define safe declarative import principles
- [ ] Approve this architecture and merge foundation

## Phase 1 — Contracts and sample package
- [ ] Finalize manifest, scene, character and render-profile schemas
- [ ] Build ZIP validator and package inspector
- [ ] Create a complete 10–15 second sample scene
- [ ] Version and document compatibility policy

## Phase 2 — Scene runtime
- [ ] SVG/DOM stage and depth-plane renderer
- [ ] CAS cue evaluator with deterministic seek-to-time
- [ ] Camera parallax, depth sorting, light/atmosphere overlays
- [ ] Character rig parts and expression state system
- [ ] Browser preview harness

## Audio track — Audio Engine
- [ ] A0 decisions (ADR-004 to 006): awaiting approval
- [ ] A1-A7: see `AUDIO_ENGINE.md`

## Phase 3 — Render service
- [ ] API upload/import and project metadata
- [ ] Redis + BullMQ job queue
- [ ] Isolated Playwright worker and FFmpeg pipeline
- [ ] Progress, cancellation, retries, diagnostics and output validation

## Phase 4 — Studio UI
- [ ] Dashboard and project/episode browser
- [ ] Asset and character library
- [ ] Storyboard and scene editor
- [ ] Timeline/cue inspector and preview
- [ ] Render queue and output management

## Phase 5 — Production readiness
- [ ] Auth, quotas, storage lifecycle and signed URLs
- [ ] Security tests and malicious ZIP test suite
- [ ] Render determinism/performance benchmarks
- [ ] Deployable API/worker infrastructure

Build in this order. Do not build the full visual editor before the scene schema and runtime can render a valid sample package.
