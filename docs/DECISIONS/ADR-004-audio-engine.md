# ADR-004: Audio Engine Boundaries, Mixing and Playback Clock

- Status: Proposed. Owner decisions recorded on 2026-12-27; awaiting approval of the A0 result
- Date: 2026-12-27

## Context
Package 1.0 defines audio cues, the WAV format and the mix formulas (`PACKAGE_SPEC.md` sections 11, 17, 18). Nothing mixes or plays audio yet. CAS also needs voice-over authoring, a built-in SFX library and automatic SFX placement.

## Decision

### 1. Authoring is separate from execution
- **Authoring** (analysis, transcription, recommendation) may be probabilistic. Its result is always written down as ordinary package data: audio cues and captions.
- **Execution** (validate, evaluate, mix, render) reads only the package and is deterministic. It never calls a model or a provider.

| Module | Responsibility | Must not |
|---|---|---|
| `packages/audio` | WAV parsing and rules, pure mixer (spec section 11) | Use DOM, Web Audio, FFmpeg filters, clocks or randomness |
| `packages/authoring` | Duration sync, caption segmentation, SFX rules | Be imported by `scene-runtime` or `audio` |
| `packages/scene-runtime` | Playback, later caption drawing | Change `evaluate()` for audio |
| `apps/authoring-cli` | Local command line over `authoring` (ADR-006) | Run a server |
| `production/sfx-library/` | Catalog and licensed sounds | Accept files from imported packages |

`packages/authoring` and `apps/authoring-cli` are additions to the repository structure.

### 2. Package stays 1.0
No new field, no schema change. Data with no 1.0 field lives in the project file (ADR-006). A 1.1 needs its own ADR and a compatibility reason.

### 3. One mixer
Preview and the Phase 3 worker use the same `packages/audio` mixer. FFmpeg only encodes the finished PCM. The mixer works on sample ranges so that a 10 minute mix does not need to be held in 64-bit memory at once; any chunk size must give the same samples.

### 4. Static gain only
No ducking, limiting or loudness normalization, as in 1.0. Authoring may choose a cue's `gainDb` when it places it. It does not change the gain of the voice-over.

### 5. Bus meaning
| Bus | Use |
|---|---|
| `narration` | Recorded speech only |
| `music` | Music and tonal beds |
| `sfx` | Everything else, including wordless voice-like effects |

Buses are labels with no processing. Speech cannot be detected by the validator, so CAS authoring writes `narration` only for ingested voice-over. The sample cue `s3-whisper` is a wordless effect on `narration`; A1 moves it to `sfx` and raises the sample `packageVersion` to 3. The mix is unchanged.

### 6. Audio is the playback clock
- The global integer frame stays the only position. Frame `F` corresponds to sample `F * spf`.
- While playing, `Clock.now()` is derived from `AudioContext.currentTime` (context at 48 000 Hz). `requestFrame` stays `requestAnimationFrame`.
- The controller gets an optional audio transport: `start(frame)` schedules the mix from sample `frame * spf` and returns the clock time used as the anchor; `stop()` silences it.
- Play, resume and seek while playing restart the transport. Pause, stop, a failed draw and destroy stop it. Before the anchor time, the frame does not move backwards.
- The mix is one global timeline, so a scene change needs no audio action.
- The last frame's audio plays out before the transport stops.
- A suspended or interrupted audio context stops the clock, so the picture waits. A hidden tab catches up to the audio position.
- Without audio or Web Audio support, the current clock is used and the preview says that it is silent.

**Scope of determinism:** the picture for a frame and the samples for a frame range are deterministic. The moment sound leaves a device is not: it depends on the browser and hardware. Tests check scheduling offsets and frame positions, not speaker output.

### 7. Provenance
Every audio file CAS writes into a package has:
- **hash**: `sha256` in `assets.json` (already required),
- **license**: `license` in `assets.json` (optional in 1.0, always filled by CAS),
- **source**: recorded in the project file and exported to `reports/audio-provenance.md`.

Approved rules:
- An imported 1.0 package whose audio asset has no `license` **stays valid**. It is never rejected or modified for that reason.
- The validator reports warning `ASSET_LICENSE_MISSING` for each such asset (file `assets.json`, pointer `/assets/<i>`).
- CAS must not export a new package version while any audio asset it uses lacks source or license information. The user supplies them in the project file (ADR-006). Nothing is written on refusal.

The warning is **not implemented yet**. A1 adds it with `validatorVersion` raised, a note in `PACKAGE_SPEC.md` section 5 and `COMPATIBILITY.md`, and compatibility tests (TEST_PLAN P1, P2). It changes no schema and no validity result.

### 8. SFX library
- Each entry: stable `id`, `version`, `sha256`, category, tags, role (`ambient`, `spot`, `loop`, `stinger`), duration, peak level, source, license, proof of license.
- Published bytes never change. Changed bytes get a new version.
- A used sound is copied into the package as a hashed asset, so a render never depends on the library.
- Automatic placement chooses **only** from this library.
- Imported packages may keep their own valid SFX cues. They are never removed, replaced or added to the catalog automatically.
- Licenses must allow commercial use and, for files kept in this repository, redistribution of the raw file. The repository can be cloned anonymously. Sounds that do not allow this stay outside it.

### 9. Horror Intelligence 1.0 is a rules engine
- Input: the scene brief from the project file (location, actions, events, intensity 1-5), scene duration, voice-over intervals, existing cues.
- Output: cues plus, in the project file, the reason, rule and library version for each.
- A choice among equal candidates takes the lowest `SHA-256(seed, sceneId, eventOrSlotId, assetId, version)`. No `Math.random`, clock or iteration order. A change in one scene does not reshuffle another.
- The same brief, seed, rules version and library version give the same cues.
- A **stinger** is placed only for an event that the brief marks explicitly as a trigger. It is never inferred from intensity, cues or text.
- Placement respects the 16 sounding cues of the spec, counting existing ones.
- Cues the user added, changed or removed are never overwritten by a later run.
- AI may later propose briefs or suggestions; the user accepts them before the rules run.

## Alternatives considered
- Web Audio gain nodes or FFmpeg filters for mixing: their fades and summing are not the spec formulas.
- Wall clock with audio corrected to follow it: audible jumps or speed changes.
- Model-driven placement: not reproducible.

## Consequences
- Preview must decode sources and mix before sound can start.
- Static gain may need hand adjustment under speech.
- `createPlaybackController` gains an option; existing callers keep working.
