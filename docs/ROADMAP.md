# Roadmap Pembaruan CAS

Berlaku sejak 2026-12-30. Keputusan: [ADR-014](DECISIONS/ADR-014-claude-authored-workflow.md). Centang hanya setelah dibuktikan. Jangan lanjut ke fase berikutnya sebelum fase sekarang disetujui pemilik.

## Fase 1 — Bersih-bersih kode
- [x] 1A: hapus storyboard, timeline, dan revisi paket (UI, API, `compose.ts`)
- [x] 1B: hapus Horror Intelligence, panel caption/voice-over/SFX, dan `apps/authoring-cli`
- [x] 1C: pindahkan katalog SFX dan konverter MP3 ke WAV, lalu hapus sisa `packages/authoring` dan file `.patch`

Selesai bila: build dan test lulus, dan paket contoh tetap bisa dirender.

## Fase 2 — Uji coba dengan Claude
- [x] Susun ZIP context manual untuk satu episode pendek (30–60 detik)
- [x] Claude membuat paket 9:16 dan 16:9
- [x] Impor dan render keduanya (dilaporkan pemilik)
- [x] Catat error dan perbaiki prompt serta isi context

Selesai bila: dua MP4 jadi, dan caption serta audio sinkron menurut pemilik.

## Fase 3 — Proyek dan aset
Diuji 2026-12-30 lewat test API (`apps/api/tests/assets-flow.test.ts`) dan sekali jalan di browser headless, memakai proposal dari contoh Dito. Belum diuji dengan proposal buatan Claude, dan belum disetujui pemilik; Fase 4 menunggu keduanya.

- [x] Form proyek: nama, series bible, rasio (9:16, 16:9, keduanya)
- [x] Generator prompt karakter, props, dan background
- [x] Halaman impor aset dengan "Setujui semua"
- [x] Hapus UI Art Direction lama setelah halaman baru jalan

Selesai bila: proyek baru sampai punya aset tersimpan tanpa menu lama.

## Fase 4 — Episode dan ekspor
Kode sudah ditulis 2026-12-30 atas permintaan pemilik, tanpa test. Hanya `pnpm build`, `pnpm typecheck`, dan API menyala yang dicek. Belum dicentang sampai dibuktikan.

- [ ] Form episode: judul, naskah/caption, audio, catatan visual
- [ ] Generator prompt scene
- [ ] Ekspor ZIP context mengikuti format yang terbukti di Fase 2

Selesai bila: ZIP ekspor bisa dipakai Claude tanpa tambahan manual.

## Fase 5 — Impor dan render
Kode sudah ditulis 2026-12-30, dengan status yang sama seperti Fase 4: belum diuji dan belum disetujui.

- [ ] Impor paket lengkap dari Claude
- [ ] Pemeriksaan hash karakter dan aset terhadap library
- [ ] Preview paket
- [ ] Tombol salin pesan error untuk Claude
- [ ] Render dua rasio

Selesai bila: satu episode selesai dari form sampai MP4 hanya lewat CAS dan Claude.
