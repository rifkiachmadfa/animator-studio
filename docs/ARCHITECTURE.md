# Arsitektur

Keputusan: [ADR-014](DECISIONS/ADR-014-claude-authored-workflow.md). Urutan kerja: [ROADMAP.md](ROADMAP.md). Dokumen ini menggambarkan arah tujuan; yang belum dibuat tercatat di roadmap.

## Alur
1. CAS mengumpulkan series bible, aset, dan data episode.
2. CAS mengekspor prompt dan context.
3. Claude membuat paket produksi ([PACKAGE_SPEC.md](PACKAGE_SPEC.md)).
4. CAS memvalidasi, menampilkan preview, dan merender MP4.

## Bagian
| Bagian | Tugas |
|---|---|
| `apps/studio` | React, Vite, Tailwind: proyek, episode, library, preview, antrean render |
| `apps/api` | Fastify lokal, SQLite, file: impor, library, context, job ([API_CONTRACT.md](API_CONTRACT.md)) |
| `apps/render-worker` | Playwright dan FFmpeg: frame, audio, MP4 H.264/AAC |
| `packages/contracts` | Schema, tipe, validasi paket |
| `packages/scene-runtime` | Panggung 2.5D SVG/DOM dan evaluator frame |
| `packages/audio` | Pembaca WAV, mixer deterministik, katalog SFX |
| `production/sfx-library` | Sound effect berlisensi |

`apps/studio/src/audio/convert.ts` (MP3 ke WAV PCM 48 kHz) disimpan untuk form episode (Fase 4) dan belum dipakai UI.

## Di luar cakupan
Editor animasi, 3D penuh, kolaborasi multi-user, cloud, autentikasi, dan menjalankan kode dari paket.
