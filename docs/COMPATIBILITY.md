# Package Compatibility Policy

## Version number
`schemaVersion` is `MAJOR.MINOR.PATCH`.

| Part | Meaning | Changes accepted input? |
|---|---|---|
| MAJOR | Field removed, renamed or reinterpreted | Yes |
| MINOR | New optional fields or new allowed values | Yes |
| PATCH | Wording and descriptions only | **No** |

## Reader rules
1. A reader supports an explicit list of `MAJOR.MINOR` versions.
2. A package is validated with the schema and semantics of **exactly** its declared `MAJOR.MINOR`. A 1.0 document using a 1.1 field is invalid.
3. An unsupported `MAJOR.MINOR` is rejected with `VERSION_UNSUPPORTED`.
4. PATCH is ignored. Each `MAJOR.MINOR` has one schema, so PATCH cannot change validation.
5. All documents in a package declare the same `MAJOR.MINOR`.

## Schema layout
`schemas/v1/1.0/`, `schemas/v1/1.1/`, and so on. A released directory is frozen except for descriptions. A later minor must accept every document of the earlier minor after only its version string is changed, with the same visual result.

1.0 is a draft until Phase 1 is complete, and may change without a version bump until then.

## Migration
Migration is an explicit, separate step that produces a **new package** with a new `schemaVersion`, `packageVersion` and hash. The importer never converts silently, and the original is kept. A new major needs an ADR, a migration note and, where feasible, a converter.

## Security rules are not schema versions
A validator may become stricter to close a vulnerability without changing `schemaVersion`. Such a change raises `validatorVersion`, is recorded in a changelog with its error code, and may reject a previously accepted package. Stored packages are revalidated before rendering when `validatorVersion` has changed.

## Stored packages and rendering
Imported packages are immutable. Each render records package hash, `schemaVersion`, `validatorVersion`, engine version and render profile. A runtime change that alters frames for an unchanged package requires a new engine version and a changelog note.

## Engine changelog
No render image exists yet, so there is no image digest to use as `engineVersion`. Until Phase 3 the `@cas/scene-runtime` package version marks changes to the pictures.

### Fase 1 (2026-12-30)
Authoring panels, `packages/authoring` and `apps/authoring-cli` were removed. The `cas.project.json` format is no longer read. Package 1.0, the validator and the engine are unchanged.

### scene-runtime 0.2.0 (phase A3)
Captions are drawn. **Frames change** for every package with captions, including the sample. Frames without a visible caption are not intended to change. A package whose caption font is unusable or lacks a character now fails to mount (`ASSET_INVALID`, `GLYPH_MISSING`); before, it was shown without captions. No schema or validator change.

## Validator changelog
`validatorVersion` is exported as `VALIDATOR_VERSION` by `@cas/contracts`. Builds before it had no version number.

### 0.2.0 (phase A1)
No schema change. Audio rules that `PACKAGE_SPEC.md` 1.0 already required are now enforced, so a package that breaks them is **rejected where it was accepted before**. The repository sample passes.

| Code | Severity | Meaning |
|---|---|---|
| `ASSET_WAV_INVALID` | error | Broken or inconsistent WAV structure |
| `ASSET_WAV_FORMAT` | error | Not PCM 16 or 24 bit, 48 000 Hz, mono or stereo |
| `LIMIT_AUDIO_SIZE` | error | Audio file over 120 MB |
| `LIMIT_AUDIO_SOURCE` | error | Audio source over 10 minutes |
| `TIMING_AUDIO_TRIM` | error | Trim starts at or after the end of the source |
| `TIMING_AUDIO_SOURCE_SHORT` | error | Source too short for a cue without `loop` |
| `LIMIT_AUDIO_POLYPHONY` | error | More than 16 cues sound at once |
| `LIMIT_AUDIO_CUES` | error | More than 500 audio cues in the package |
| `ASSET_LICENSE_MISSING` | warning | Audio asset without `license` |

WAV files are checked for every asset of type `audio`, used or not. The file name plays no part.

## Validator `0.2.0+zip.1` (Phase 3B)
The API's import check adds the ZIP, SVG, signature and limit rules already written in `PACKAGE_SPEC.md` sections 14–16. Schemas and `validateDocuments` are unchanged. The SVG attribute allowlist is in `apps/api/src/package/svg.ts`.
