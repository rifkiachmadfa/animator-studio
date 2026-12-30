# CAS SFX Library

`catalog.json` holds the metadata; `files/` holds the audio. Structure: `schemas/sfx-library/1.0/sfx-catalog.schema.json`; rules: `packages/audio/src/sfx-catalog.ts`.

| Part | Where |
|---|---|
| Catalog | `catalog.json`, versioned by `libraryVersion` |
| Storage | `files/<assetId>/v<N>.wav`, read through `SfxStorage` |
| Package asset | an unchanged copy, `audio/<assetId>-v<N>.wav` |

## Sounds
Seven synthesised sounds, copied byte for byte from `cas-first-horror/audio/`. Source and license are those recorded for the sample: "Original work created for CAS Studio". **The owner must confirm that he holds the rights to distribute them for commercial use.**

Also 16 third-party CC0 recordings (footsteps, wood creaks, doors, key in lock), converted to 48 kHz 24-bit WAV. Not yet approved by ear.

## Licenses
Allowed ids: `cas-original`, `cc0-1.0`, `cc-by-4.0` (attribution required), `custom` (terms stated and proven). Every entry needs commercial use. A `public` catalog also needs redistribution of the raw file; other sounds belong in a `private` library outside this repository.

## Adding a sound
1. Confirm the license and keep proof of it.
2. The file must be 48 kHz PCM WAV, 16 or 24 bit, mono or stereo. Convert beforehand; CAS converts nothing here.
3. Copy the file to `files/<assetId>/v<N>.wav`.
4. Add the entry to `catalog.json` and raise `libraryVersion`. `inspectSfx` from `@cas/audio` measures the hash, size, format, duration and peak.
5. `pnpm --filter @cas/audio test` verifies the catalog against every file.

`assetId` never changes. Published bytes never change: new audio is a new version entry and a new file, and old versions stay. Audio from imported packages is not added unless someone follows these steps for it.
