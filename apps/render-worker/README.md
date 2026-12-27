# CAS Render Worker

A child process of the API that renders one job from a stored package (Phase 3D). It draws every frame with the Phase 2 runtime in headless Chromium, without network access or a playback clock.

Output, in the episode's `renders/<jobId>/`: `frames/000000.png …` and `frames.json` (size, FPS, Chromium version and a SHA-256 per frame). **There is no video or sound yet**: encoding with FFmpeg is Phase 3E.

Install the browser once (needs a network connection):

```sh
pnpm --filter @cas/render-worker install-browser
```

The API starts the worker itself once `pnpm build` has run. Frames are identical only within one machine and browser build (`PACKAGE_SPEC.md` section 18). A 1080×1920 render can take hundreds of MB.
