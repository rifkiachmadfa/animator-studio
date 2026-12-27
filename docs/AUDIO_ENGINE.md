# Audio Engine Plan (A0-A7)

> **Closure update (2026-12-27):** A0–A7 are closed by owner acceptance. Some optional automated tests, manual evaluations, and external asset-rights confirmations remain recorded below as accepted limitations/follow-up items. Closure does not claim that an unrun test was executed or that an unverified license was independently audited. See [MILESTONE_CLOSURE.md](MILESTONE_CLOSURE.md).

Decisions: ADR-004 (engine, clock, SFX, rules), ADR-005 (voice-over timing), ADR-006 (CLI, project file, privacy).

## Data flow

```text
voice/*.wav -> ingest -> duration sync ----------------\
            -> transcriber -> captions (review) --------> project file + base/ -> build/v<N> (package 1.0)
scene brief + seed + SFX library -> rules (review) ----/

build/v<N> -> validator -> evaluate(frame) -> renderer
                        -> mixer (PCM)     -> preview now, AAC in Phase 3
```

## Gate for every phase
- `pnpm check` and **all** browser tests pass.
- Package 1.0 stays unchanged and the existing sample still loads.
- No rendered or audible result is claimed without a test or a named manual check.
- A phase starts only after the owner approves the one before it.

## Phases

### A0: Decisions
- **Scope:** ADR-004, 005, 006, this plan, TEST_PLAN cases, regression tests for existing behaviour that the decisions rely on.
- **Accept:**
  1. The ADRs record every owner decision, including: ending loop cues follow the new scene end and one-shots do not; a fade-out moves to the new end; audio without license stays valid with a warning and blocks export of a new version; A4 accepts only spec WAV.
  2. TEST_PLAN lists a case for each rule and states which are automated now.
  3. E1, E2, E3 and P1 pass.
  4. `pnpm check` and all browser tests pass.
  5. No change to schemas, `PACKAGE_SPEC.md`, runtime or validator source, or the sample package.
  6. The owner approves the result.

### A1: WAV and mixer
- **Scope:** `packages/audio`: WAV parser and rules, source-length rules, polyphony, pure mixer. Sample bus fix (`s3-whisper` to `sfx`). Warning `ASSET_LICENSE_MISSING`.
- **Accept:** TEST_PLAN A1-A15 and P2 pass (A16 is Phase 3), P1 still passes; any chunk size gives identical samples; malformed WAV gives an error, never a crash.
- **Tests:** unit per case with golden PCM; integration: mix of the sample twice and against stored values; regression: sample pictures unchanged.
- **Docs:** TEST_PLAN, PACKAGE_SPEC section 5 (warning), COMPATIBILITY changelog (new codes, `validatorVersion`), sample README.

**Status:** approved. Choices made while implementing:
- The validator applies the WAV, source-length, polyphony and cue-count rules, so `@cas/contracts` depends on `@cas/audio`; `@cas/audio` has no dependencies.
- A source is decoded range by range. The encoded WAV bytes of each used source stay in memory; decoded audio and the mix do not. `SampleSource` allows a file-backed source later.
- The mixer returns `Float64Array` stereo and, per range, the number of clipped sample frames.
- A blank `license` counts as missing.

### A2: Audio preview
- **Scope:** audio transport and audio clock (ADR-004 section 6).
- **Accept:** play, pause, resume, stop, seek and scene selection schedule the sample offset of the shown frame; position differs from the frame by at most one frame in the browser test; end of timeline plays the last frame's audio.
- **Tests:** unit with a fake audio clock; browser tests with a real `AudioContext`; manual listening check by the owner.
- **Docs:** scene-runtime README, progress file.

**Status:** implemented, awaiting the manual listening check and owner approval. Choices made while implementing:
- Sound is opt-in on `createPlayer`; `scene-runtime` depends on `@cas/audio`.
- The whole timeline is mixed once before the player is ready; one `AudioBufferSourceNode` plays it from the chosen sample.
- A source starts 20 ms ahead of the device time.
- The browser test compares the shown frame with the frame the audio is in (at most 1 apart).
- Output latency is not compensated (ADR-004 names `currentTime`). Changing that needs an owner decision.

Manual listening check (owner), with `pnpm --filter @cas/studio dev`:
1. Press Play in a freshly loaded page: sound starts with the picture.
2. Footsteps, door creak, heartbeat and sting fall on their actions.
3. Pause, resume, scrub, change scene and Restart: no doubled or lingering sound.
4. Repeat on Safari or iOS (silent switch off) and once with Bluetooth headphones; note any lag.

### A3: Caption drawing
- **Scope:** draw captions per spec section 12; missing glyph detection.
- **Accept:** V6 passes; the same frame gives the same pixels after any seek; a missing glyph is an error.
- **Tests:** golden images, seek determinism, integration over the sample.
- **Docs:** changelog and new engine version (sample pictures change), TEST_PLAN.

**Status:** implemented, awaiting owner approval. Choices made while implementing:
- Captions are SVG text, which gives the outline round joins.
- The runtime reads `cmap`, `head` and `hhea` from the WOFF2 itself; `scene-runtime` depends on `brotli` 2.2.0 for decompression.
- The baseline uses `hhea` metrics on every platform.
- The glyph check runs when a scene is mounted, for all its captions, without Unicode normalization.
- `unsupported` was removed from `SceneRenderer` and `Player`.
- Golden images exist for Linux x64 only, until the Phase 3 render image is pinned.

### A4: Voice-over ingestion and timing
- **Scope:** CLI, `packages/authoring`, project schema, ADR-005 duration rules, silence analysis (reporting only).
- **Accept:** TEST_PLAN E4-E8, P3 and F1 pass; longer voice-over holds the last frame; shorter leaves `D_base`; global cues rebased; output passes the validator; two builds are equal; `base/` untouched.
- **Tests:** unit for the formulas and rebasing; integration from project to loaded package; regression for packages without voice-over.
- **Docs:** CLI guide, project file schema.

**Status:** implemented, **not yet tested** (the owner asked for tests to come later). Build and typecheck pass; E4-E8, P3 and F1 are not written. Choices made while implementing:
- `packages/authoring` is browser-safe; the CLI and Studio call the same functions.
- A build always starts from the base package, with every recording supplied again.
- IDs: asset `vo-<first 16 hex of SHA-256>`, cue `vo-<sceneId>`.
- Silence: both channels at or below -50 dBFS for at least 200 ms. Reported only.
- Studio builds are held in memory and are lost on reload; it opens only the repository sample.

### A5: Transcription and captions
- **Scope:** `Transcriber` interface, one local adapter after an evaluation on Indonesian speech, script alignment, segmentation, manual edits.
- **Accept:** captions fit spec limits; manual edits survive a rerun; nothing is sent out without consent for that run.
- **Tests:** fake transcriber; alignment and segmentation units; a test that fails on network use.
- **Docs:** privacy and setup guide, licenses of the adapter and model.

**Status:** implemented, **not yet tested**. Build and typecheck pass. The whisper.cpp adapter has never run against a binary and model, and the Indonesian evaluation this phase asked for has not been done, so no provider or model is chosen. Choices made while implementing:
- Times are whole milliseconds; frames follow ADR-005.
- whisper.cpp runs only through the CLI (`-ml 1 -sow -ojf`); its word times are marked `estimated`. Studio imports the transcript file.
- No cloud provider exists. `runTranscription` refuses one without per-run consent; a consent dialog is still to be built with the first provider.
- Zero-length or overlapping words are merged with a neighbour; no time is divided or invented.
- Segmentation: at most 2 lines of 86% stage width, 1 to 6 s, break on a 600 ms pause or sentence end. Manual text may use 6 lines.
- Line width uses the package font's advances without kerning.
- There is no script alignment yet.
- `scene-runtime` gains the `./font` export for authoring; its pictures do not change.
- whisper.cpp is MIT licensed and is not redistributed; model licenses must be checked when one is chosen.

### A6: SFX library
- **Scope:** catalog schema, first licensed set, list and preview in the CLI.
- **Accept:** every entry has source, license, proof and a matching hash; files meet the WAV rules.
- **Tests:** catalog validation over all entries; hash mismatch fails.
- **Docs:** LICENSES_AND_ATTRIBUTION, how to add a sound.

**Status:** implemented, awaiting owner approval. **A6 tests are not written** (the owner asked for none); `pnpm check` and the existing browser tests pass. Choices made while implementing:
- The catalog logic is in `packages/authoring`; a chosen sound is one more input of `buildPackage`, always on bus `sfx`, scene cues only.
- Seven sounds from the sample start the library; the owner still has to confirm their distribution rights.
- Preview is in Studio, on its own audio context with samples from the A1 mixer. It is off while the scene plays. The CLI lists and checks but does not play.
- The project file gains an optional `sfx` list.

### A7: Horror Intelligence
- **Scope:** rules, intensity levels, placement, reasons, user overrides.
- **Accept:** same inputs give the same cues; no stinger without a trigger event; at most 16 sounding; only library sounds; imported and manual cues preserved.
- **Tests:** unit per rule; golden output for a fixed seed; integration to a validated package.
- **Docs:** intensity guide, brief format.

**Status:** implemented, awaiting owner approval. **A7 tests are not written** (the owner asked for none). Guide: `HORROR_INTELLIGENCE.md`.

## Intensity levels (tuned in A7)

| Level | Character of the placement |
|---|---|
| 1 Calm | Sparse room tone and small spot sounds |
| 2 Uneasy | Odd isolated sounds, long gaps |
| 3 Suspense | A tension bed, slowly rising density |
| 4 High Tension | Denser layers and closer spot sounds |
| 5 Shock | Strong contrast around explicit events |

No level adds a stinger by itself.

## Not in this plan
AI voice or SFX generation, ducking, package 1.1, upload, API, AAC encoding (Phase 3), timeline editor (Phase 4).

## Risks
| Risk | Handling |
|---|---|
| Audio clock changes playback behaviour | Optional transport; existing playback tests stay |
| Caption glyph check needs font parsing | Spike at the start of A3 |
| Decode and mix time or memory on long episodes | Chunked mix; measure in A1 and A2 |
| Indonesian word timing quality unknown | Evaluate before choosing an adapter; manual edit |
| No suitably licensed sounds | Start small; keep restricted files outside the repository |
| Phase 1 still incomplete | Upload gate (ADR-006) |
