# ADR-002: Package Contract 1.0

- Status: Accepted
- Date: 2026-12-27

## Context
ADR-001 chose a declarative JSON package but did not define it. `schemas/` and `packages/contracts/` both claimed the schemas.

## Decision
- `schemas/v1/1.0/` holds JSON Schema 2020-12 and defines structure. `@cas/contracts` generates TypeScript types from it.
- `docs/PACKAGE_SPEC.md` defines semantics.
- One integer-frame timebase; half-open intervals; exactly `T` output frames.
- Animation is a pure function of (package, frame). Overlapping writes to a channel are errors, so there is no cue priority.
- Camera, parallax, compositing and audio mixing are defined by formulas, not by a library.
- `blendMode` belongs to planes, and every plane is an isolated layer. Compositing is premultiplied sRGB.
- `pose` and `expression` cues write only parts that some pose or expression of that character names.
- Video is converted with the BT.709 matrix.
- Determinism is stated per level: values, PCM, pixels. MP4 bytes are not promised.
- Cue types and easing names are CAS-owned.
- Audio is WAV; fonts are bundled; SVG is allowlisted and rejected on violation.
- Validation uses the exact declared minor version.

## Differences from ARCHITECTURE.md
- A plane has `parallax` and list order instead of separate depth and parallax values.
- No 3D rotation or perspective fields in 1.0. CSS 3D may be used internally if output matches the formulas.
- Particle effects (PixiJS) are deferred.

## Alternatives considered
- TypeScript-first schemas (Zod): the contract must stay tool-neutral.
- Cue priority by array order: hides authoring mistakes.
- `pose` and `expression` writing every part: unrelated variants were reset and unrelated tweens conflicted.
- Validating old minors with the newest schema: validity would depend on the reader.
- Blend modes per element: results would change with plane opacity or blur.
- MP3 or AAC sources: deferred; WAV gives exact sample arithmetic.
- Sanitizing SVG: silently changing approved art is unsafe.

## Consequences
- WAV makes packages larger; size limits are set for this.
- Authors must resolve cue conflicts and place caption line breaks.
- A runtime must follow the specified compositing even where browser defaults differ.
