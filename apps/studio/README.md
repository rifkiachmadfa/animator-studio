# CAS Studio Web App

React + TypeScript + Vite + Tailwind CSS. Planned modules: dashboard, projects, episodes, storyboard, scene editor, asset/character library, preview, timeline inspector, render queue and settings.

## Current state (Phase 2E): preview

One page that plays the repository sample package `cas-first-horror/`: stage, play/pause, stop, frame scrubber, scene selector, frame, time, FPS and duration. Captions and audio are not output yet. It opens no other package: uploads need the ZIP and SVG checks first.

```bash
pnpm install --frozen-lockfile
pnpm build                          # the app imports the built packages
pnpm --filter @cas/studio dev       # open the printed localhost URL
```

Open it on `localhost` or over HTTPS. On a plain HTTP network address the browser withholds Web Crypto and loading fails.

After changing a package, run `pnpm build` again. `pnpm --filter @cas/studio test:browser` needs Chromium (`pnpm --filter @cas/studio exec playwright install chromium`).
