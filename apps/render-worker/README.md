# CAS Render Worker

A child process of the API that renders one job from a stored package (Phase 3D and 3E). It draws every frame with the Phase 2 runtime in headless Chromium, without network access or a playback clock, mixes the sound with `@cas/audio`, encodes with FFmpeg and validates the result.

Output, in the episode's `renders/<jobId>/`:
- `video.mp4`: H.264 and AAC, BT.709, from the package's render profile. A package without audio cues gets no audio stream.
- `frames.json`: size, FPS, Chromium version and a SHA-256 per frame.
- `render.json`: package hash, tool versions, profile, output facts and warnings.

PNG frames and raw PCM are temporary. They need disk space during the render (several GB for long videos).

## Requirements
```sh
pnpm --filter @cas/render-worker install-browser   # once, needs a network connection
```
FFmpeg and ffprobe with `libx264` and `aac`, on `PATH` or set with `CAS_FFMPEG_PATH` and `CAS_FFPROBE_PATH`. FFmpeg is not bundled. A build with `libx264` is GPL; review this before redistributing one.

The API starts the worker itself once `pnpm build` has run. Frames are identical only within one machine and browser build (`PACKAGE_SPEC.md` section 18).
