# ADR-005: Voice-over and Scene Timing

- Status: Proposed. Owner decisions recorded on 2026-12-27; awaiting approval of the A0 result
- Date: 2026-12-27

## Context
Package 1.0 audio never extends the video, and a scene cue must end inside its scene. The owner decided: longer voice-over holds the last frame; shorter voice-over changes nothing; one file per scene.

## Decision

### Duration
Synchronization is an authoring step that writes a **new package**. The input package is never changed.

```text
voFrames = ceil(L / spf)                       L = voice-over length in samples, spf = 48000 / fps
D        = max(D_base, voStart + voFrames)     voStart >= 0, default 0
```

- `D_base` is always the duration in the base package, so replacing a long recording with a short one returns the scene to `D_base`.
- The voice-over is one scene cue: bus `narration`, `startFrame = voStart`, `durationFrames = voFrames`, no trim, no loop. The last partial frame is zero-padded (spec section 11).
- No speed, pitch or gain change. No animation cue is moved or stretched.
- A scene over 36 000 frames or a total over `600 * fps` is an error and nothing is written.

### What "hold last frame" does
Checked on 2026-12-27 by adding 90 frames to each sample scene and comparing `evaluate()` results:

| Scene | Frames `0 .. D_base-1` | Added frames |
|---|---|---|
| `scene-001` (fade in) | unchanged | equal to the old last frame |
| `scene-002` (cut) | unchanged | equal to the old last frame |
| `scene-003` (fade out) | last 12 differ | fade moves to the new end |

So the evaluator needs no change, and none is made. Two rules follow (approved):
1. A fade-out moves to the **new end of the scene** with the same length. The last picture is held until the fade starts, then fades. Cues that ran under the old fade are now visible.
2. A tween with `start + duration = D_base` (warning `TIMING_ENDPOINT_NOT_SHOWN`) reaches its target on the first added frame, one step beyond the old last frame. This is accepted; cues are not rewritten.

The sample has no idle animation, so held frames are completely still.

### Audio during the extension (approved)
- A scene cue with `loop: true` and `startFrame + durationFrames = D_base` is extended to end at the new `D`: `durationFrames` grows by `D - D_base`. In the sample this is `s2-heart`.
- A cue without `loop` (one-shot) is never extended. A looping cue that ends before `D_base` is unchanged.
- Only `durationFrames` changes. `startFrame`, `trimStartFrames`, `gainDb` and fade lengths are kept, so the fade-out moves with the end.
- The result must satisfy `PACKAGE_SPEC.md` 1.0: the loop region stays `[trim, L)` with no crossfade, `trim < L`, fades fit the cue, the cue ends within the scene, and at most 16 cues sound at once. A violation is an error and nothing is written.

### Global (manifest) cues
These rules extend the approved loop rule to the global timeline. Scenes after an extended scene move by the added frames. For each insertion point `p` (old global end of the extended scene) with `delta` frames:
- `startFrame >= p` moves by `delta`.
- A looping cue with old end `>= p` also has its end moved by `delta`. The sample's `bed-drone` therefore still covers the whole video.
- A non-looping cue keeps its duration. If it spans `p`, authoring warns that it now ends earlier relative to later scenes.

Insertion points are applied from last to first, using old positions.

### Captions
- Base captions are kept unless the user accepts a transcript-derived set for that scene, which then replaces them.
- Word times become frames as `voStart + floor(t0 * fps)` and `voStart + ceil(t1 * fps)`, clamped to the scene. Captions of one set do not overlap.
- Text is split to at most 6 lines and 200 characters, with explicit `\n`, measured with the package font. A missing glyph is an error.
- Manual timing and text edits are stored in the project file and win over a new transcription.

These behaviours are covered by `packages/scene-runtime/tests/extension.test.ts` (TEST_PLAN E1-E3). The authoring rules themselves are tested in A4 (E4-E8).

## Consequences
- A long recording can leave a long still picture. The CLI reports the number of held frames per scene.
- Voice-over ending inside a fade-out is heard over black, and a caption there is hidden. The CLI warns.
- One recording for a whole episode is not supported in this version.
