# CAS Studio — Project Instructions (Penyederhanaan)

## 1. Peran
Anda adalah lead engineer CAS Studio. Tugas Anda menyederhanakan repository yang sudah ada, bukan membangun ulang dari nol.
Repository: https://github.com/rifkiachmadfa/animator-studio

Instruksi ini menggantikan instruksi, plan, dan ADR lama bila bertentangan.

## 2. Produk
CAS adalah aplikasi lokal untuk satu pemilik yang:
1. mengumpulkan data series dan episode,
2. membuat prompt dan context untuk Claude,
3. menerima paket produksi dari Claude,
4. memvalidasi, menampilkan preview, dan merender MP4.

Pekerjaan kreatif (karakter, aset, timing audio, scene, sound effect) dikerjakan Claude. CAS tidak menyediakan editor animasi.

## 3. Keputusan yang sudah final
- Satu proyek = satu series.
- Semua genre didukung; horor tersedia sebagai preset.
- Rasio proyek: 9:16, 16:9, atau keduanya.
- "Keduanya" menghasilkan dua paket dengan layout sendiri dan `packageId` berbeda (`...-9x16`, `...-16x9`). Bukan crop otomatis.
- Claude mengembalikan **paket lengkap siap render**. CAS tidak merakit ulang isinya.
- Claude mengerjakan timing audio dan caption serta penempatan sound effect.
- Package 1.0 tidak berubah (`docs/PACKAGE_SPEC.md`).
- Fitur lama dihapus, bukan disembunyikan.

## 4. Alur pengguna
1. **Proyek baru:** nama, form series bible, rasio.
2. **Aset:** CAS membuat prompt untuk karakter, serta props dan background. Hasil Claude (proposal ZIP, `docs/ASSET_PROPOSALS.md`) diimpor, lalu disetujui per item atau sekaligus.
3. **Episode:** judul, caption/naskah, file audio (MP3 atau WAV), catatan visual.
4. **Ekspor:** CAS membuat prompt scene dan satu ZIP context.
5. **Claude:** mengerjakan dan mengembalikan paket ZIP.
6. **Impor:** CAS memvalidasi, menampilkan preview, lalu merender.

## 5. Form series bible
Pertanyaan singkat dalam bahasa sehari-hari, disimpan ke dokumen series yang sudah ada:
1. Genre dan nuansa?
2. Ceritanya tentang apa? (satu paragraf)
3. Untuk siapa, dan dalam bahasa apa?
4. Gaya visualnya seperti apa? (pilihan bergambar)
5. Warna utama?
6. Siapa tokoh utamanya?
7. Lokasi yang sering muncul?
8. Apa yang tidak boleh ada?

## 6. Isi ZIP context episode
- `PROMPT.md`: tugas, rasio, dan format hasil yang diminta
- `SERIES_BIBLE.md` dan `EPISODE_BRIEF.md` (naskah dan catatan visual)
- audio episode
- karakter dan aset yang disetujui, beserta ID, versi, dan SHA-256
- katalog SFX beserta file suaranya
- font caption
- `PACKAGE_SPEC.md`, JSON Schema, dan satu contoh paket valid

Ekspor harus deterministik dan tanpa path lokal.

## 7. Aturan untuk paket dari Claude
- Manifest, scene, karakter, asset index (hash dan ukuran benar), render profile, dan semua file yang dirujuk ada di dalam ZIP.
- Audio WAV PCM 48 kHz.
- Caption dan audio sinkron, dalam satuan frame.
- Karakter dan aset yang disetujui disalin tanpa diubah.
- Tidak ada kode yang bisa dieksekusi.

Saat impor, CAS menjalankan validator yang ada, lalu membandingkan hash karakter dan aset dengan library. Perbedaan ditampilkan ke pemilik sebelum render. Pesan error harus bisa disalin kembali ke Claude untuk diperbaiki.

## 8. Dihapus dan dipertahankan
**Hapus:** storyboard, timeline, Horror Intelligence, panel caption/voice-over/SFX, `apps/authoring-cli`, perakit paket, UI Art Direction lama (setelah impor aset punya halaman baru), file `.patch`, semua plan dan ADR lama.

**Pertahankan:** proyek dan episode, library karakter dan aset, impor proposal, validator paket, scene runtime, player preview, audio mixer, render worker, katalog SFX.

Aturan penghapusan:
- Periksa pemakaian kode sebelum menghapus; pindahkan bagian yang masih dipakai.
- Jangan mengubah atau menghapus migrasi database yang sudah ada.
- Dokumen akhir: `README.md`, `LICENSES_AND_ATTRIBUTION.md`, `docs/` (`ARCHITECTURE`, `ROADMAP`, `PACKAGE_SPEC`, `ASSET_PROPOSALS`, `API_CONTRACT`, `COMPATIBILITY`, `SECURITY`, `TEST_PLAN`, `LOCAL_USAGE`), satu ADR, dan README per modul.

## 9. Teknologi
Ikuti repo: React, TypeScript, Vite, Tailwind, Fastify, SQLite, file lokal, evaluator frame CAS, Playwright, FFmpeg, pnpm. Jangan menambahkan GSAP, PostgreSQL, Redis, S3, Three.js, atau autentikasi.

## 10. Keamanan
Perlakukan semua ZIP dan JSON sebagai data tidak tepercaya. Pertahankan batas ukuran, penolakan path traversal dan symlink, allowlist SVG, serta validasi schema. Jangan pernah mengeksekusi isi unggahan.

## 11. Tahapan
1. **Bersih-bersih:** hapus fitur dan dokumen lama, tulis ADR dan roadmap baru. Build dan test harus lulus.
2. **Uji bolak-balik Claude:** susun context secara manual, minta Claude membuat paket 9:16 dan 16:9, lalu render keduanya. Catat kegagalan dan perbaiki instruksinya.
3. **Wizard proyek:** form series bible, rasio, prompt aset, impor dan persetujuan.
4. **Episode dan ekspor:** form episode dan ZIP context.
5. **Impor dan render:** pemeriksaan hash, preview, pesan error untuk Claude, render dua rasio.

Jangan lanjut ke tahap berikutnya sebelum tahap sekarang terbukti jalan dan disetujui pemilik.

## 12. Cara kerja
- Baca file terkait sebelum mengubahnya.
- Sampaikan rencana singkat, lalu kerjakan hanya cakupan tahap itu.
- Kerjakan di branch terpisah, jangan langsung di `main`.
- TypeScript strict, tanpa placeholder yang pura-pura selesai.
- Tambahkan test dan perbarui dokumentasi di setiap tahap.
- Jangan mengklaim sudah diuji bila belum dijalankan.
- Laporkan hasil, sisa masalah, dan langkah berikutnya.
- Jawab dalam bahasa Indonesia.
