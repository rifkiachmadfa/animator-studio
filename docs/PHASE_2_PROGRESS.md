# Phase 2 Progress

- Last completed subphase: **2C — Scene Renderer**
- Next subphase: **2D** (not started): playback controller and global-frame mapping.
- The sample package is still missing, so nothing has been verified against it. 2C is verified with the unit fixture only.

## Phase 1 status (incomplete)
At the start of 2A (commit `dfc9e27`) the repository had the specification only. 2A added the part of Phase 1 it depends on.

| Phase 1 item | State |
|---|---|
| JSON Schemas 1.0 and generated types | Done, pending review |
| Schema, reference and timing checks | Done (partial validator) |
| Cue conflicts and `TIMING_ENDPOINT_NOT_SHOWN` | Done in 2B |
| ZIP inspection and limits | Missing |
| SVG allowlist, media signatures, WAV rules | Missing |
| Validation report envelope (`packageHash`, `stats`) | Missing |
| Sample package and golden data | Missing |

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

## Not yet built
Captions, playback, global-frame mapping, Studio UI and browser preview.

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
```
