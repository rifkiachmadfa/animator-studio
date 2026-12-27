# ADR-013: Voice-over upload in the storyboard

Status: **Proposed**. No Package 1.0 schema, renderer, Audio Engine or database change.

## Decision
- The Studio converts MP3 to 48 kHz WAV in the browser and uploads it with the existing `POST /v1/library/assets` (ADR-008).
- A revision may name uploaded sounds (`sounds: { id, sha256 }[]`). The API copies each used one into the new package (ADR-011).
- Multiple voice-over clips per scene: each upload appends a narration cue and preserves existing clips. Clips can be duplicated and independently moved, trimmed and adjusted in the timeline; duplicates reuse the same audio asset. A scene grows to fit the latest clip end and never shrinks. Looping sounds that reached the end of the scene or episode are extended.

## Limits
- Other episode-wide sounds and captions keep their frames.
- Removing a clip does not delete its source from the shared library.
- The recording stays in the shared library.
