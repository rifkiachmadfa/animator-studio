# CAS Final Architecture (v1)

## 1. System boundaries

### A. Creative authoring — Claude Project
Claude produces scripts, shot lists, character/asset specifications, narration and a versioned production package. Claude is not the render server and does not need shell access.

### B. CAS Studio — React application
The browser application handles projects, episode/scene navigation, asset library, package import/validation, storyboard, scene preview, timeline/cue editing, render profiles, job queue and downloads. It does not encode final video in the browser.

### C. Scene runtime — shared rendering package
A deterministic runtime reads validated scene data and mounts scene layers. A CAS-owned evaluator computes each frame (ADR-003). SVG/HTML/CSS are the default rendering primitives. The 2.5D stage uses depth planes, CSS perspective, transforms, parallax and lighting overlays.

### D. Render service — API + worker
The API accepts package uploads, validates them, stores immutable package versions, creates render jobs and reports status. BullMQ/Redis dispatches jobs. Workers run isolated Chromium/Playwright rendering, then FFmpeg encoding and audio muxing.

## 2. Recommended stack

| Layer | Choice | Reason |
|---|---|---|
| Web app | React + TypeScript + Vite | Component UI, fast iteration, browser-based studio |
| UI styling | Tailwind CSS + accessible component primitives | Consistent editor/dashboard UI |
| Scene model | Versioned JSON Schema | Safe, tool-neutral contract for Claude and renderer |
| 2D assets | SVG, PNG, WebP, audio | Crisp scalable characters and efficient media |
| Animation | CAS frame evaluator (ADR-003) | Deterministic cue evaluation per integer frame |
| 2.5D stage | CSS 3D transforms + layered DOM/SVG | Depth without a full 3D engine requirement |
| Advanced effects | PixiJS (optional adapter) | Particles, filters and GPU effects when justified |
| Preview/render browser | Playwright + pinned Chromium | Automated browser control and reproducible capture |
| Encoding | FFmpeg | H.264/AAC MP4 output and audio mixing |
| API | Node.js + TypeScript (Fastify recommended) | Typed upload, validation and job endpoints |
| Jobs | Redis + BullMQ | Durable asynchronous render queue |
| Metadata | PostgreSQL | Projects, package versions, jobs and audit records |
| Media storage | S3-compatible object storage (MinIO locally) | Assets, packages, frames and final outputs |
| Monorepo | pnpm workspaces | Shared contracts/runtime across apps |

## 3. 2.5D visual model

Each scene is a stage containing ordered depth planes (background, far, mid, character, foreground, overlay). A plane has a depth value, transform, parallax factor and optional lighting/atmosphere treatment. Characters remain modular SVG/DOM rigs with independently addressable parts and expression states. Camera movement is applied to the stage/planes, not baked into character artwork.

Do not introduce Three.js in v1. Add it only if a specific requirement cannot be met by CSS 3D and PixiJS. Do not require PixiJS for ordinary scenes.

## 4. Render pipeline

1. Upload ZIP to a quarantine area.
2. Reject path traversal, symlinks, oversized files, unsupported MIME/types and unexpected files.
3. Validate manifest and all scene/character references against pinned JSON Schemas.
4. Copy accepted package to immutable storage; create render job.
5. Worker loads package in a restricted container with no network access.
6. Playwright launches pinned Chromium and loads the local scene runtime.
7. Runtime seeks to exact frame timestamps; capture frame sequence or supported frame stream.
8. FFmpeg encodes video and mixes narration/music/SFX according to cues.
9. Validate duration, dimensions, frame rate, codec and audio stream.
10. Store output and diagnostics; update job status.

## 5. Security and reliability

- Never eval or import code from uploaded packages.
- No shell/Node/Python execution from package contents.
- Reject absolute paths, `..`, symlinks and archive bombs.
- Worker has CPU/memory/time limits, non-root user, read-only base filesystem and isolated temporary workspace.
- Disable outbound network in render workers.
- Keep API secrets server-side; use signed, expiring media URLs.
- Set per-user/project quotas and render concurrency limits.
- Pin browser, FFmpeg and runtime versions in deployment images.
- Record package hash, schema version, engine version and render profile for reproducibility.

## 6. HyperFrames decision

HyperFrames should be treated as a **prototype/adapter candidate**, not a hard dependency in the core architecture. Build a small proof-of-concept comparing package import, timeline control, frame seeking, audio sync and render determinism. Keep CAS's scene schema and runtime adapter-owned so HyperFrames can be replaced without changing authored packages.

## 7. Explicit non-goals for v1

- Full 3D modeling, sculpting or physics.
- Arbitrary user scripting inside imported packages.
- Collaborative real-time multi-user editing.
- Browser-side final MP4 encoding.
- Automatic generative asset creation as a required dependency.
