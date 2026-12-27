# CAS Studio Web App

React + TypeScript + Vite + Tailwind CSS. Planned modules: dashboard, projects, episodes, storyboard, scene editor, asset/character library, preview, timeline inspector, render queue and settings.

## Current state (A3): preview with sound and captions

One page that plays the repository sample package `cas-first-horror/`: stage, play/pause, stop, restart, frame scrubber, scene selector, frame, time, FPS, duration and sound status, with the package's audio. Captions are drawn. It opens no other package: uploads need the ZIP and SVG checks first.

```bash
pnpm install --frozen-lockfile
pnpm build                          # the app imports the built packages
pnpm --filter @cas/studio dev       # open the printed localhost URL
```

Open it on `localhost` or over HTTPS. On a plain HTTP network address the browser withholds Web Crypto and loading fails.

After changing a package, run `pnpm build` again. `pnpm --filter @cas/studio test:browser` needs Chromium (`pnpm --filter @cas/studio exec playwright install chromium`).

## Voice-over (A4)

The side panel takes one 48 kHz PCM WAV per scene, shows its analysis and the proposed changes, and creates a new package version after you confirm. Source and license are required. Everything stays in the tab and is lost on reload.

## Captions (A5)

For a scene with a voice-over: import the CLI's transcript (or add captions by hand), review and edit, preview on stage, then approve to create a new version. Studio runs no speech recognition and sends no audio anywhere.
