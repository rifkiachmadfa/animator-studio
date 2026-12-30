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
Open the address Vite prints (usually `http://localhost:5173/`); it shows the Dashboard. The sample package preview is under **Sample preview** (`#preview`). The proxy expects the API on port 4000.

## Dari proyek sampai MP4
1. **Projects**: buat proyek, isi series bible dan rasio, lalu minta, impor, dan setujui aset.
2. Buat episode, pilih **Buka episode**, isi naskah (satu baris per kalimat), catatan visual, dan audio MP3 atau WAV. Simpan.
3. **Unduh ZIP context**, unggah ke chat Claude baru, dan minta Claude mengikuti `PROMPT.md`.
4. Impor ZIP paket dari Claude. Bila ditolak, salin pesan errornya ke Claude.
5. Baca perbedaan dengan library, buka **Preview**, lalu **Render** (atau **Render dua rasio**).

To zip the sample: `node scripts/zip-package.mjs cas-first-horror sample.zip`.

After `git pull`, run `pnpm install` and `pnpm build` again.

## Acceptance checklist
1. A new project, episode and import lead to a completed render with a playable MP4 and sound.
2. Cancel during a render: the job ends as `cancelled`.
3. Stop the API (Ctrl+C) during a render and start it again: the job runs again and completes.
4. After a restart, projects, episodes, packages and videos are still listed.
5. After the API has stopped, `temp/` in the data directory holds no render folders.
