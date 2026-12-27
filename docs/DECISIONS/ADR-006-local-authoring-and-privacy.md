# ADR-006: Local Authoring, Project File, Privacy and Upload Gate

- Status: Proposed. Owner decisions recorded on 2026-12-27; awaiting approval of the A0 result
- Date: 2026-12-27

## Context
There is no API until Phase 3, and package validation is incomplete (no ZIP, SVG or media checks).

## Decision

### Local CLI
Until Phase 3, voice-over ingestion and authoring run through `apps/authoring-cli`. It has no server and no temporary API. The logic is in `packages/authoring`, so the Phase 3 API can call the same functions.

### Project folder

```text
<project>/
  cas.project.json     settings and everything with no 1.0 field
  base/                input package folder, never modified
  voice/               recordings, one per scene
  transcripts/         one JSON per scene, with word times
  build/v<N>/          generated package 1.0, N = new packageVersion
```

`cas.project.json` has its own `schemaVersion` and holds: scene briefs and intensity, voice-over file, hash and start, caption edits, SFX seed, rules and library versions, choices with reasons, manual overrides, and audio source and license. It is not part of the package and the runtime never reads it. Its schema is written in the first phase that reads it (A4).

A build depends only on `base/`, the project file and the files it names. Running it again with the same inputs gives the same content. Paths in the project file are relative and must stay inside the project folder. A build that fails leaves no partial output.

### Audio input
Approved: the first A4 version accepts **only** WAV as in `PACKAGE_SPEC.md` section 11: RIFF WAVE, PCM integer 16 or 24 bit (format tag 1, or `WAVE_FORMAT_EXTENSIBLE` with the PCM subformat), 48 000 Hz, mono or stereo. Anything else is rejected with a message; nothing is converted or resampled.

MP3, M4A and conversion are deferred until a later ingestion decision. Mono 16 bit is recommended: 10 minutes of 24 bit stereo exceeds the 120 MB file limit.

### Transcription
- Behind a `Transcriber` interface that returns segments and word times with provider and model names.
- The default is local. No provider or model is chosen before the A5 evaluation.
- Sending audio to an external service needs explicit consent **for that run**, naming the provider and the files. Consent is not stored as a standing permission.
- Keys come from the environment, never from the project file, package or client code.
- Transcripts stay in the project folder. Tests use a fake transcriber and no network.

### Upload gate
CAS accepts **no untrusted package or media upload** until the Phase 1 security validator is complete and tested: ZIP inspection and limits, SVG allowlist, media signatures, WAV rules and the validation report. The CLI works on folders the local user prepared, reads no ZIP and runs nothing from a package. It still parses WAV with bounds checks.

## Alternatives considered
- A small temporary HTTP server: duplicates the Phase 3 API and opens an upload path before validation exists.
- Storing authoring data inside the package: unknown fields are errors in 1.0.

## Consequences
- Authoring needs a terminal until the Studio UI exists.
- The project folder, not the generated package, is what the user must back up.

## Amendment (Proposed, A4): ingestion in Studio
The owner's A4 instructions ask for voice-over ingestion in Studio without a backend. This amends "Local CLI" above and needs the owner's confirmation.

- Studio calls `packages/authoring` in the browser. A recording is read from a file picker, never sent or stored.
- This is not the package or media upload of the upload gate: nothing crosses a server, and the only untrusted parser involved is the bounds-checked WAV reader. Studio still opens no user-supplied package.
- Limitation: recordings and built versions live in the tab. Version numbers restart after a reload, so only the CLI's `build/v<N>/` is a durable record.
- Phase 3: the API stores the base package and recordings and calls the same `planBuild` and `buildPackage`, and owns version numbers.

## Amendment: MP3 voice-over in Studio
Requested by the owner. This supersedes the MP3 deferral in "Audio input" for Studio only.

- Studio decodes MP3 with the browser's decoder and encodes 48 kHz, 16-bit PCM WAV before ingestion. Mono stays mono. Input is limited to 25 MB and 10 minutes.
- Packages, `packages/authoring`, the CLI and the runtime still accept only the WAV of `PACKAGE_SPEC.md` section 11. The contract does not change.
- Decoders differ between browsers, so converting the same MP3 elsewhere may not give the same bytes. The WAV in the built package is the source of truth; Studio offers it for download.
