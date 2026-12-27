# CAS API

Local backend for one owner on one computer (ADR-007). Phase 3A to 3E: foundation, projects, episodes, package import, the render queue and video output. The render worker is in `apps/render-worker`. Routes: [`docs/API_CONTRACT.md`](../../docs/API_CONTRACT.md).

## Run
Needs Node.js 22.13 or newer and pnpm 10. From the repository root:

```sh
pnpm install
pnpm build
pnpm --filter @cas/api start
curl http://127.0.0.1:4000/v1/health      # PowerShell: curl.exe
```

`dev` rebuilds then starts. On shutdown, open connections get 5 s to finish. `migrate` creates or upgrades the database without starting the API (the API must be stopped). Stop with Ctrl+C.

## Configuration
Optional. Set environment variables, or copy `.env.example` to `.env` in the repository root.

| Variable | Default | Notes |
|---|---|---|
| `CAS_API_HOST` | `127.0.0.1` | or `::1`; others are refused |
| `CAS_API_PORT` | `4000` | |
| `CAS_DATA_DIR` | Windows `%LOCALAPPDATA%\CAS`; Linux `$XDG_DATA_HOME/cas` or `~/.local/share/cas` | absolute, outside the repository, on a local disk (no `\\server\share` paths) |
| `CAS_LOG_LEVEL` | `info` | `fatal` … `trace`, `silent` |
| `CAS_FFMPEG_PATH` | `ffmpeg` on `PATH` | used by the render worker |
| `CAS_FFPROBE_PATH` | `ffprobe` on `PATH` | used by the render worker |

## Data directory
```text
database/   cas.sqlite, instance.lock
projects/   projects, episodes and stored package ZIPs
temp/       emptied at startup
orphaned/   folders found without a database record
logs/       api.log, api.log.1
```
To back up, stop the API and copy the whole directory. There is no automatic backup before a migration, and migrations only go forward.

The log rotates at startup once it passes 10 MB.

## Import a package
From the repository root, with the API running:

```sh
node scripts/zip-package.mjs cas-first-horror sample.zip
curl -X POST http://127.0.0.1:4000/v1/projects -H "content-type: application/json" -d '{"name":"Horor"}'
curl -X POST http://127.0.0.1:4000/v1/projects/PROJECT_ID/episodes -H "content-type: application/json" -d '{"number":1,"title":"Kamar 307"}'
curl -X POST "http://127.0.0.1:4000/v1/packages/import?episodeId=EPISODE_ID" -H "content-type: application/zip" --data-binary @sample.zip
```
In Windows PowerShell use `curl.exe`, and put JSON bodies in a file (`-d "@body.json"`).

## Test
```sh
pnpm --filter @cas/api typecheck
pnpm --filter @cas/api test
```
