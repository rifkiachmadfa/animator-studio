# Phase 2 Progress

- Last completed subphase: **2B — Animation Evaluator**
- Next subphase: **2C — Scene Renderer** (not started). It needs the sample package first.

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

## Not yet built
Transforms and inherited opacity, renderer, playback, global-frame mapping, Studio UI.

## Schema choices to approve
`PACKAGE_SPEC.md` leaves these open. The schemas chose:
1. `parts[].variants` is an object: variant name -> SVG asset ID. At least one entry.
2. Part, pose, expression, variant and anchor names follow the ID pattern.
3. `voice` and `usageNotes` are strings (max 2000); `palette` is an array of colors (max 64).
4. `scene.durationFrames` is at most 36 000 (10 minutes at 60 fps).
5. `drawOrder` is any integer; `license` is a string (max 500).
6. `position`, `pivot` and anchor coordinates use the x/y range of section 2.

## Known limits
- Trusted packages only until ZIP, SVG and media checks exist. The renderer must not inline package SVG before then.
- Audio rules that need the source length (trim, loop, polyphony) are not checked.
- Schema error messages for cues are generic.

## Verify
```bash
corepack enable
pnpm install --frozen-lockfile
pnpm check
```
