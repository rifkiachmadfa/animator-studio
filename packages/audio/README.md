# @cas/audio

WAV reader, cue rules and the deterministic mixer of `docs/PACKAGE_SPEC.md` section 11.

No dependencies, no DOM, Web Audio, clocks or randomness. It does not play or encode audio; preview is in `@cas/scene-runtime` and AAC in the render worker.

```ts
import { buildTimeline, createMixer, parseWav } from '@cas/audio';

const mixer = createMixer(buildTimeline({ manifest, scenes }), (assetId) => parseWav(bytesOf(assetId)));
for (const { start, left, right, clippedSamples } of mixer.chunks(48_000)) {
  // Float64 samples in [-1, 1], in timeline order.
}
```

`createMixer` checks every cue first and throws `MixError`; `parseWav` throws `WavError`.

```bash
pnpm --filter @cas/audio build
pnpm --filter @cas/audio test
```

## Katalog SFX
`parseSfxCatalog`, `verifySfx`, `inspectSfx`, dan `searchSfx` membaca `production/sfx-library/`. Modul ini hanya membaca; tidak ada yang menulis ke katalog.
