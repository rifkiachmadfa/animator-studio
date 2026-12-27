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
