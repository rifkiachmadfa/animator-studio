# CAS authoring CLI

Voice-over ingestion on a local project folder (ADR-005, ADR-006). No server, no network.

```text
<project>/
  cas.project.json
  base/            an extracted Package 1.0, never modified
  voice/           recordings, 48 kHz PCM WAV, one per scene
  build/v<N>/      written by `build`; existing versions are never overwritten
```

```json
{
  "schemaVersion": "1.0.0",
  "voiceOvers": {
    "scene-001": { "file": "voice/scene-001.wav", "source": "...", "license": "..." }
  },
  "audioSources": {
    "footsteps": { "source": "..." }
  }
}
```

`audioSources` needs an entry for every audio asset in `base/` that a cue uses; `license` is only needed where `assets.json` has none. Schema: `schemas/project/1.0/cas-project.schema.json`.

```bash
pnpm build
pnpm --filter @cas/authoring-cli cas plan  <project>   # report only
pnpm --filter @cas/authoring-cli cas build <project>   # write build/v<N>/
```

## Transcription and captions (A5)

Needs a `whisper-cli` you built from whisper.cpp and a **multilingual** ggml model you downloaded. CAS downloads neither.

```bash
pnpm --filter @cas/authoring-cli cas transcribe <project> scene-001 --language id --whisper <whisper-cli> --model <model.bin>
pnpm --filter @cas/authoring-cli cas captions   <project> scene-001     # -> captions/scene-001.json
# edit that file, set "approved": true
pnpm --filter @cas/authoring-cli cas build      <project>
```

- `--whisper` and `--model` may come from `CAS_WHISPER_CLI` and `CAS_WHISPER_MODEL`, never from the project file.
- `transcripts/<scene>.json` is engine output and can be imported into Studio. Do not edit it.
- In `captions/<scene>.json` edit `captions` only; `generated` is how edits are detected. Times are scene frames, end exclusive. Regenerating over edits needs `--replace-manual`.
- The adapter has not been run against a real binary and model. Indonesian accuracy is untested. Expect errors in punctuation, place names, local terms and unclear words.
