# Local Usage

## Once
Needs Node.js 22.13+, pnpm 10, and FFmpeg with `libx264` (`ffmpeg` and `ffprobe` on `PATH`, or see `apps/api/README.md`).
```sh
pnpm install
pnpm build
pnpm --filter @cas/render-worker install-browser
```

## Every time
In two terminals, from the repository root:
```sh
pnpm --filter @cas/api start
pnpm --filter @cas/studio dev
```
Open the address Vite prints, with `#production` at the end (usually `http://localhost:5173/#production`). The proxy expects the API on port 4000.

Create a project and an episode, import a package ZIP, press Render, then open Video to play or download the MP4. To zip the sample: `node scripts/zip-package.mjs cas-first-horror sample.zip`.

After `git pull`, run `pnpm install` and `pnpm build` again.

## Acceptance checklist
1. A new project, episode and import lead to a completed render with a playable MP4 and sound.
2. Cancel during a render: the job ends as `cancelled`.
3. Stop the API (Ctrl+C) during a render and start it again: the job runs again and completes.
4. After a restart, projects, episodes, packages and videos are still listed.
5. After the API has stopped, `temp/` in the data directory holds no render folders.
