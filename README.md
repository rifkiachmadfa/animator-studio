# CAS Studio

Aplikasi lokal untuk satu pemilik: kumpulkan data series dan episode, minta Claude membuat paket produksi, lalu validasi, preview, dan render menjadi MP4.

Alur yang dituju ada di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); yang sudah dan belum dibuat ada di [docs/ROADMAP.md](docs/ROADMAP.md). Alur penuh dari form proyek sampai render sudah ditulis; ekspor context episode dan pemeriksaan impor **belum diuji**.

## Jalankan
Butuh Node.js 22.13+, pnpm 10, dan FFmpeg dengan `libx264`. Lengkapnya di [docs/LOCAL_USAGE.md](docs/LOCAL_USAGE.md).

```sh
pnpm install
pnpm build
pnpm --filter @cas/render-worker install-browser   # sekali saja
pnpm --filter @cas/api start                       # terminal 1
pnpm --filter @cas/studio dev                      # terminal 2
```

## Cek
```sh
pnpm check
pnpm --filter @cas/studio test:browser
pnpm --filter @cas/scene-runtime test:browser
```

## Isi repository
| Folder | Isi |
|---|---|
| `apps/studio` | UI web |
| `apps/api` | API lokal, SQLite, penyimpanan file |
| `apps/render-worker` | Render MP4 |
| `packages/contracts` | Schema, tipe, validator paket |
| `packages/scene-runtime` | Panggung 2.5D dan evaluator frame |
| `packages/audio` | WAV, mixer, katalog SFX |
| `production/sfx-library` | Sound effect berlisensi |
| `schemas` | JSON Schema |
| `cas-first-horror` | Paket contoh |
| `scripts` | `zip-package.mjs` untuk membuat ZIP paket |
