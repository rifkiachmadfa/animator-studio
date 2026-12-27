# Phase 2 Progress — Historical Implementation Record

> **Closure update (2026-12-27):** Phase 1, Phase 2, and Audio Engine A0–A7 are closed by owner acceptance. This document retains implementation notes and known limitations from the development snapshot; its historical pending/missing labels are not the current milestone status. See [MILESTONE_CLOSURE.md](MILESTONE_CLOSURE.md).

- Last completed subphase: **2F — Integration & Stabilization**
- Audio track (`AUDIO_ENGINE.md`): A3 caption drawing implemented, awaiting approval. Next is A4, voice-over ingestion and timing.
- Sample package `cas-first-horror/` loads with no warnings and plays in the Studio preview. Audio plays since A2; captions are drawn since A3.

## Phase 1 implementation snapshot (historical; owner-accepted for closure)
At the start of 2A (commit `dfc9e27`) the repository had the specification only. 2A added the part of Phase 1 it depends on.

| Phase 1 item | State |
|---|---|
| JSON Schemas 1.0 and generated types | Done, pending review |
| Schema, reference and timing checks | Done (partial validator) |
| Cue conflicts and `TIMING_ENDPOINT_NOT_SHOWN` | Done in 2B |
| ZIP inspection and limits | Missing |
| SVG allowlist, media signatures, WAV rules | Missing |
| Validation report envelope (`packageHash`, `stats`) | Missing |
| Sample package | Added as `cas-first-horror/` (folder, no ZIP) |
| Golden data | Missing |

## 2A delivered
- `@cas/contracts`: `validateDocuments`, `parseStrictJson`, types, precompiled validators.
- `@cas/scene-runtime`: `loadPackage`, runtime model, asset resolver with size and SHA-256 checks, `RuntimeError`, `PackageLoadError`.

## 2B delivered
- `@cas/contracts`: `expandCues`, `findCueConflicts`, shared by validator and runtime. New codes `TIMING_CUE_CONFLICT` (error) and `TIMING_ENDPOINT_NOT_SHOWN` (warning), both with pointer `/cues` and cue IDs in the message so that reports do not depend on cue order.
- `@cas/scene-runtime`: `evaluate(scene, characters, frame) -> RenderState`, `ease`. Channels are expanded once at load (`RuntimeScene.channels`).
- `RenderState` includes visible captions and the scene's fade alpha.
- TEST_PLAN cases covered: C2 (rotation values), C4-C14. Pivot positions (C1, C2, C3) need transforms.

## 2C delivered
- `mountScene(host, pkg, sceneId, { scale? })`: stage, planes, image, fill and character elements, part hierarchy, variants, element, part and plane opacity, camera and parallax, blur, blend modes, fade transitions.
- Pure transform functions (`elementMatrix`, `cameraMatrix`, `partTransforms`) and fill paint as CSS gradients.
- Package SVG is drawn through `<img>` object URLs and never inlined.
- New error codes: `ASSET_INVALID`, `STATE_MISMATCH`, `RENDERER_DESTROYED`.
- Browser tests (`pnpm test:browser`, Playwright 1.63.0, bundled Chromium, `--disable-gpu`, sRGB).
- TEST_PLAN cases covered: C1-C3, V2-V5, V7-V11. V3, V4, V5, V7 use point samples against the formulas, not golden images.

## 2D delivered
- `createPlaybackController(timeline, { clock, apply })`: play, pause, stop, seek, seekScene, state with frame, time, FPS and duration, subscriptions. The global integer frame is the only position.
- `createPlayer(host, pkg, { scale?, clock? })`: one renderer per scene, one visible, synchronous scene switching.
- New error code: `PLAYER_DESTROYED`. Part and element images decode synchronously.
- Choices not fixed by the spec: stop returns to global frame 0; the last frame pauses and play then starts over; seek while not playing leaves the status `paused`; no looping.

## 2E delivered
- `@cas/studio` (React, Vite, Tailwind): preview page with stage, play/pause, stop, frame scrubber, scene selector, frame, time, FPS and duration.
- Bundles `cas-first-horror/` and loads it through `loadPackage`; load errors are listed on screen. No upload.
- Browser tests (`pnpm --filter @cas/studio test:browser`) against the production build and the dev server.

## 2F delivered
End-to-end test over `cas-first-horror/` (`packages/scene-runtime/tests/browser/integration.test.ts`, 8 cases):
- Loads without warnings; all listed assets decode (SVG, PNG, font, WAV).
- Every element and character part of the 3 scenes is mounted and decoded.
- Playback with a manual clock shows frames 0..449 once, in order, with the right scene; pauses on 449; play restarts.
- Camera and parallax transforms read from the DOM match section 8 on every frame.
- Removing any single cue changes at least one sampled picture.
- 55 sampled frames give the same pixels in order, shuffled, and (4 of them) in a fresh page.

Fixed:
- Playback: a failed draw paused without telling listeners, so the UI kept showing `playing`; the next seek to the same frame did not redraw.
- Render environment: with Chromium partial raster, scrubbing forward differed from a fresh draw by 1/255 (5 of 55 sampled frames). `--disable-partial-raster` added to the test browser and to `TEST_PLAN.md`. The Phase 3 render worker must use it. The Studio preview in a user's browser is not affected by this flag.
- Sample content (`packageVersion` 2): the floor shadow in `scene-001` started at x=330, where Sari ends, not at x=130, where she starts. Cue `shadow-x-start` had no effect.

Results on 2026-12-27: `pnpm check` passes (106 unit tests); browser tests pass (scene-runtime 55, three runs in a row; studio 7).

## Schema choices to approve
`PACKAGE_SPEC.md` leaves these open. The schemas chose:
1. `parts[].variants` is an object: variant name -> SVG asset ID. At least one entry.
2. Part, pose, expression, variant and anchor names follow the ID pattern.
3. `voice` and `usageNotes` are strings (max 2000); `palette` is an array of colors (max 64).
4. `scene.durationFrames` is at most 36 000 (10 minutes at 60 fps).
5. `drawOrder` is any integer; `license` is a string (max 500).
6. `position`, `pivot` and anchor coordinates use the x/y range of section 2.

## Known limits
- Trusted packages only until ZIP, SVG and media checks exist. The renderer does not inline package SVG.
- Audio rules that need the source length (trim, loop, polyphony) are not checked.
- Schema error messages for cues are generic.

## Preview limits
- Only the bundled sample package can be opened.
- The script bundle is about 580 kB (103 kB gzip); Vite warns above 500 kB. Not split yet.
- The sample's WAV files are downloaded and hash checked although audio is not played.
- Frame rate was 30 of 30 fps for the sample in headless Chromium without GPU on 2 cores; other machines are not measured.
- No CI workflow runs these checks.

## Playback limits
- All scenes are mounted up front and each holds its own images. Fine for the sample (3 scenes); not measured near the 100-scene limit.
- Playback follows real time. A hidden browser tab stops animation frames, and playback jumps ahead when it returns.

## Renderer limits
- Captions are not drawn. A missing glyph must be a render error (spec section 12), which needs font parsing; `unsupported` reports `captions`.
- V1 (SVG `clipPath`/`mask` golden image) and V6 (fonts) are not covered.
- Tested in headless Chromium only.
- A host page rule with `!important` can override the renderer's inline styles.

## Verify
```bash
corepack enable
pnpm install --frozen-lockfile
pnpm check
pnpm --filter @cas/scene-runtime exec playwright install chromium
pnpm --filter @cas/scene-runtime test:browser
pnpm --filter @cas/studio test:browser
pnpm --filter @cas/studio dev
```
