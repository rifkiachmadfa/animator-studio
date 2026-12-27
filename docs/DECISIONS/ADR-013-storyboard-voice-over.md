# ADR-013: Voice-over upload in the storyboard

Status: **Proposed**. No Package 1.0 schema, renderer, Audio Engine or database change.

## Decision
- The Studio converts MP3 to 48 kHz WAV in the browser and uploads it with the existing `POST /v1/library/assets` (ADR-008).
- A revision may name uploaded sounds (`sounds: { id, sha256 }[]`). The API copies each used one into the new package (ADR-011).
- One voice-over per scene: a new one replaces the scene's narration cues. A scene grows to fit and never shrinks. Looping sounds that reached the end of the scene or episode are extended.

## Limits
- Other episode-wide sounds and captions keep their frames.
- A replaced recording stays in the package as an unused asset.
- The recording stays in the shared library.
