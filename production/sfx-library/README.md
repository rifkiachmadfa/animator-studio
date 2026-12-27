# CAS SFX Library

`catalog.json` holds the metadata; `files/` holds the audio. Structure: `schemas/sfx-library/1.0/sfx-catalog.schema.json`; rules: `packages/authoring/src/sfx/catalog.ts`.

| Part | Where |
|---|---|
| Catalog | `catalog.json`, versioned by `libraryVersion` |
| Storage | `files/<assetId>/v<N>.wav`, read through `SfxStorage` |
| Project usage | `sfx[]` in `cas.project.json` (Studio keeps it in the tab) |
| Package asset | an unchanged copy, `audio/<assetId>-v<N>.wav` |

## Sounds
Seven synthesised sounds, copied byte for byte from `cas-first-horror/audio/`. Source and license are those recorded for the sample: "Original work created for CAS Studio". **The owner must confirm that he holds the rights to distribute them for commercial use.**

Also 16 third-party CC0 recordings (footsteps, wood creaks, doors, key in lock), converted to 48 kHz 24-bit WAV. Not yet approved by ear.

## Licenses
Allowed ids: `cas-original`, `cc0-1.0`, `cc-by-4.0` (attribution required), `custom` (terms stated and proven). Every entry needs commercial use. A `public` catalog also needs redistribution of the raw file; other sounds belong in a `private` library outside this repository, used with `--library`.

## Adding a sound
1. Confirm the license and keep proof of it.
2. `pnpm --filter @cas/authoring-cli cas sfx inspect <file.wav>` prints hash, size, format, duration and peak. Convert beforehand if the file is rejected; CAS converts nothing.
3. Copy the file to `files/<assetId>/v<N>.wav`.
4. Add the entry to `catalog.json` and raise `libraryVersion`.
5. `pnpm --filter @cas/authoring-cli cas sfx check`

`assetId` never changes. Published bytes never change: new audio is a new version entry and a new file, and old versions stay. Audio from imported packages is not added unless someone follows these steps for it.
