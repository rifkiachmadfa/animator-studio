# Package Contract 1.0 Test Plan

Phase 1 builds contracts and the validator only. Cases that need a runtime, mixer or renderer are stored as golden data in Phase 1 and executed later.

| Group | Phase 1 | Phase 2 | Phase 3 |
|---|---|---|---|
| Schema, semantics, SVG, ZIP, media, report, sample | run | | |
| Character C1–C7 | golden data | run | |
| Character C8–C15 | run | | |
| Audio A3, A4, A6, A9–A12, A13 limits | run | | |
| Audio A1, A2, A5, A7, A8, A13 samples, A14–A16 | golden data | | run |
| Visual V1–V11 | golden data where numeric | run | |
| Visual V12 | | | run |

## Validator tests (Phase 1)
- **Schema:** valid and invalid case per document; unknown field; version rules.
- **Semantics:** every reference in spec section 5; interval bounds; uniqueness; limits.
- **SVG:** DOCTYPE and XXE, script, event handler, external URL, UTF-16, `use` cycle and `use` expansion.
- **ZIP:** traversal, symlink, duplicate name, overlapping entries, false header sizes, limits enforced while extracting.
- **Media:** wrong signature, animated PNG and WebP, forbidden metadata, `WAVE_FORMAT_EXTENSIBLE`.
- **Report:** same bytes and `validatorVersion` give the same report.
- **Sample package:** no errors and no warnings.

## Character cases
Fixture: canvas 200×400. Element A at (300,1500); element B at (800,1500) with `scaleX = -1`. Hierarchy: torso → head → mouth, eyes; torso → arm → hand.

| Part | position | pivot | drawOrder |
|---|---|---|---|
| torso | 100,250 | 50,100 | 10 |
| head | 50,0 | 40,70 | 20 |
| arm | 90,20 | 10,10 | 5 |
| hand | 10,100 | 10,0 | 6 |
| mouth | 40,55 | 10,5 | 21 |
| eyes | 40,30 | 20,5 | 22 |

Poses: `neutral` = `{}`, `wave` = arm rotation -120. Expressions: `calm` = `{}`, `scared` = mouth `open`, eyes `wide`. Hand variants: `open` (default), `fist`.

| ID | Case | Expected |
|---|---|---|
| C1 | Pivots of A at rest | torso (300,1350), head (300,1250), arm (340,1270), hand (340,1360) |
| C2 | `wave`, frame 0, duration 10, linear | arm -60 at frame 5; hand pivot (417.942,1225) at frame 10 |
| C3 | Hand pivot of B at rest | (760,1360) |
| C4 | Cues on A only | B unchanged |
| C5 | Draw order | arm, hand, torso, head, mouth, eyes |
| C6 | No cues | every part shows `defaultVariant` |
| C7 | `scared`, later `calm` | mouth and eyes change, then return to default |
| C8 | `pose` and `expression` on the same frame | valid |
| C9 | set hand `fist`, later `scared` | hand stays `fist` |
| C10 | `wave` overlapping a head rotation tween | valid |
| C11 | `wave` overlapping an arm rotation tween | timing conflict |
| C12 | `scared` and set mouth variant on the same frame | timing conflict |
| C13 | Two overlapping poses; two touching poses | conflict; valid |
| C14 | Shuffled `cues` array | same values and report |
| C15 | Hierarchy cycle; two roots; duplicate `drawOrder` | error |

C8–C13 are checked after expansion.

## Audio cases
48 000 Hz, 30 fps (`spf` = 1600) unless stated.

| ID | Case | Expected |
|---|---|---|
| A1 | T=360 at 30 fps; 241 at 24; 601 at 60 | 576 000; 482 000; 480 800 PCM samples |
| A2 | Loop: L=10 000, trim 2 frames, duration 10 | source index at n = 0, 6799, 6800, 13599, 13600: 3200, 9999, 3200, 9999, 3200 |
| A3 | L=48 000, duration 30: trim 0; trim 1 | valid; source too short |
| A4 | Loop, trim 30 frames, L=48 000 | trim error |
| A5 | 3-frame fade in and out on a constant 1.0 | g(0)=0; g(4799)=0.999792; last sample 0 |
| A6 | `fadeIn + fadeOut > duration` | error |
| A7 | -6 dB; +12 dB | 0.501187; 3.981072 |
| A8 | Two 0.75 cues of 30 frames, second starting at 15 | sum 1.5, output 1.0, 24 000 clipped samples |
| A9 | 16 and 17 simultaneous cues | valid; limit error |
| A10 | Cue ends at scene end; one frame later | valid; error |
| A11 | Total 18 000 and 18 001 frames | valid; limit error |
| A12 | Source of 28 800 000 samples; one more | valid; limit error |
| A13 | L=100 001, duration 63, no loop; duration 64 | 799 zero samples at the end; source too short |
| A14 | Mono source | both channels equal |
| A15 | Two inputs 0.5 and 0.25 | 0.75 (no automatic input scaling) |
| A16 | Encoded MP4 | T video frames; `0 <= extra audio samples < 1024` |

A1 to A15 are automated in `packages/audio/tests/` (mixer and WAV reader) and, for the cases the validator reports, in `packages/contracts/tests/audio.test.ts`. A16 waits for the Phase 3 encoder.

Clipped samples (A8) are counted as sample frames in which either channel was clipped.

## Audio Engine decision cases
ADR-004 to 006. "Now" and "A1" cases are automated; the others are written with the named phase.

| ID | Case | Expected | Automated |
|---|---|---|---|
| E1 | Scene without fade-out made 90 frames longer | old frames identical; added frames equal the old last frame | now |
| E2 | Scene with fade-out made 90 frames longer | content holds; no fade at the old position; same fade curve at the new end | now |
| E3 | Lengthened sample with `s2-heart` and `bed-drone` extended | no validation errors | now |
| E4 | Loop cue ending at `D_base`; scene grows | only `durationFrames` grows, by the same amount; trim, gain, fades unchanged | A4 |
| E5 | One-shot ending at `D_base`; loop ending before it | both unchanged | A4 |
| E6 | Global loop cue ending at or after the insertion point; global one-shot spanning it | loop end moves; one-shot duration kept, with a warning | A4 |
| E7 | Extended loop with trim: samples before and after the old end | source index follows spec section 11 without a jump at the old end | A4 |
| E8 | Extension that exceeds 16 sounding cues or a duration limit | error; nothing written | A4 |
| P1 | Audio assets without `license` | package valid | now |
| P2 | Same package | one `ASSET_LICENSE_MISSING` warning per such asset; none for the sample | now (A1) |
| P3 | Export of a new version with audio lacking source or license | refused; nothing written; input unchanged | A4 |
| F1 | Voice-over input: PCM 16 and 24 bit, mono and stereo, extensible PCM; MP3, M4A, 44.1 kHz, 8 bit, 32-bit float | first group accepted unchanged; second rejected, nothing converted | A4 |

E4-E8, P3 and F1 are implemented in `packages/authoring` but **not automated yet**.

Transcription, segmentation and manual-editing cases (A5) are **not automated yet**.

## Audio preview cases (A2)
S cases use a fake audio device (`packages/scene-runtime/tests/audio-transport.test.ts`). B cases use Chromium's Web Audio (`tests/browser/audio.test.ts`). Speaker output and waiting for autoplay permission in a real browser are checked by hand.

| ID | Case | Expected |
|---|---|---|
| S1 | Play from the start | sample 0 scheduled; frame follows the device time |
| S2 | Pause, resume | silent and held; resumes at the shown frame |
| S3 | Seek forward and backward | offset of the target frame |
| S4 | Stop, play, restart | silent at 0; starts at sample 0 |
| S5 | Cut during playback; choosing a scene | same source; rescheduled |
| S6 | Every frame | offset `frame * spf`; buffer equals the A1 mix |
| S7, S8 | No cues; no audio assets | no device; plays on the normal clock |
| S9 | Audio missing or not decodable after loading | reason reported; picture plays |
| S10 | 2000 mixed operations | one source while playing, else none |
| S11 | End of timeline | last frame's audio plays out |
| S12 | Destroy while playing; abort while preparing | source stopped, device closed or never opened |
| S13 | No Web Audio; device not at 48 kHz | reason reported; picture plays |
| S14 | Suspended, interrupted, refused, failing device | picture waits, or falls back |
| B1 | Play, seek, scene change, resume | shown frame at most 1 from the audio frame |
| B2 | Play near the end | offset of the frame; ends after the last frame |
| B3 | Offline render from frame 310 | same samples as the mixer |
| B4 | No device; destroy | picture plays; context closed |

The Studio browser test counts sounding sources in Chromium through every control and checks a browser without Web Audio.

## Caption cases (A3)
Automated in `packages/scene-runtime/tests/browser/captions.test.ts` unless stated.

| ID | Case | Expected |
|---|---|---|
| T1 | Frames before, at the start, at the end and after the interval | shown on `[startFrame, startFrame + durationFrames)` only |
| T2 | 8 to 512 px; 1 to 6 lines; empty line; line wider than the stage; output scale 2 | line boxes from `y`, `1.25 * fontSize` apart, centered; no wrapping |
| T3 | Outline; alpha | `fontSize / 12` outside, behind every fill; alpha applies to the group |
| T4 | Blurred and blended planes; two captions; camera zoom and pan; both fades | above planes, list order, unmoved, under the fade |
| T5 | Font not listed, absent, broken or truncated | load error, nothing mounted, no font left |
| T6 | Missing glyph, also in a later scene | `GLYPH_MISSING` with the code point |
| T7 | Play, pause, repeated seek, fresh mount, scene change, no captions | same pixels; nothing left over |
| T8 | Sample package, all 450 frames (`integration.test.ts`) | each caption on exactly its global frames |

WOFF2 and `cmap` reading is tested in `tests/fonts.test.ts`.

## SFX library (A6)
Not automated yet: catalog parsing and search, asset verification, license policy, preview, placement and packaging.

## Horror Intelligence (A7)
Not automated yet: intensity and context rules, determinism, trigger rule, density and narration protection, review decisions, brief parsing.

## Visual regression cases

| ID | Subject | Check |
|---|---|---|
| V1 | SVG paths, strokes, `clipPath`, `mask` | golden image |
| V2 | Same SVG mounted twice | no ID collision |
| V3 | Linear gradient, non-square and rotated box | point samples against formula |
| V4 | Elliptical radial gradient with alpha | premultiplied, ±2 of 255 |
| V5 | Blur 0, 1, 10, 64, including stage edges | golden; edge profile within ±4 of Gaussian |
| V6 | Font: Latin, diacritics, multi-line, outline; missing glyph | golden (`tests/golden/linux-x64/`, `golden.test.ts`); render error |
| V7 | Three blend modes with alpha, opacity and blur | formula ±2 |
| V8 | Camera: parallax 0, 0.5, 1, 2; zoom 0.25, 1, 4 | marker position ±0.5 px |
| V9 | Character opacity with overlapping joints | no see-through |
| V10 | Fades of length 1 and D | exact black frames |
| V11 | Frames rendered forward, backward and shuffled | identical to single-frame renders |
| V12 | Primary colors after encoding | Y matches BT.709, ±2 |

## Render environment
Proposed; exact versions are locked at the start of Phase 2.

- `linux/amd64` container referenced by digest.
- Playwright 1.63.0 with its bundled Chromium, and FFmpeg 6.1.1, as candidate versions.
- `--disable-gpu`, `--disable-partial-raster`, `--force-color-profile=srgb`; device scale factor 1; viewport equals output size.
- Without `--disable-partial-raster`, Chromium reuses tiles of the previously drawn frame and V11 fails on the sample package (differences of 1/255).
- Fixed locale and time zone; no network; package fonts only.
- Before capture: fonts ready, images decoded, two animation frames.
- Fixed x264 thread count.
