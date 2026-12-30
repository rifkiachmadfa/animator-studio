# ADR-014: Alur sederhana dengan paket dari Claude

- Status: Diterima pemilik, 2026-12-30
- Menggantikan semua ADR sebelumnya. Teks lama ada di riwayat git.

## Konteks
Studio berkembang menjadi editor animasi lengkap. Pemilik hanya membutuhkan: isi data, minta Claude memproduksi, lalu render.

## Keputusan baru
- Satu proyek = satu series. Semua genre; horor sebagai preset.
- Claude mengerjakan karakter, aset, timing audio dan caption, scene, dan sound effect.
- Claude mengembalikan paket lengkap siap render. CAS tidak merakit isinya.
- Rasio 9:16 dan 16:9 sekaligus berarti dua paket dengan `packageId` berbeda.
- Saat impor, hash karakter dan aset dibandingkan dengan library.
- Storyboard, timeline, Horror Intelligence, panel authoring, CLI authoring, dan perakit paket dihapus.

## Keputusan lama yang tetap berlaku
- **Kontrak paket 1.0** bersifat deklaratif. Struktur di `schemas/`, arti di `PACKAGE_SPEC.md`. Perubahan kontrak perlu ADR baru.
- **Animasi** dihitung oleh evaluator frame milik CAS, fungsi murni dari (paket, frame). GSAP tidak dipakai karena lisensinya belum jelas untuk alat pembuat animasi.
- **Audio:** satu mixer deterministik untuk preview dan render; audio menjadi jam playback. Setiap file audio punya hash, sumber, dan lisensi. Paket tanpa lisensi tetap valid dengan peringatan.
- **SFX:** hanya dari katalog berlisensi; byte yang sudah terbit tidak diubah.
- **Backend lokal:** Fastify di loopback, SQLite, file di luar repository, satu proses per data directory. Tanpa autentikasi.
- **Library:** versi karakter dan aset bersifat tetap; impor dari Claude selalu berupa proposal yang disetujui pemilik.
- **Migrasi database** hanya maju dan tidak pernah disunting.

## Konsekuensi
- Kualitas hasil bergantung pada context yang diekspor, sehingga alur Claude diuji sebelum UI dibuat.
- Perbaikan scene dilakukan dengan meminta Claude, bukan menyunting di CAS.

## Nomor ADR lama di komentar kode
001 arsitektur, 002 kontrak paket, 003 evaluator animasi, 004 audio, 005 timing voice-over, 006 authoring lokal, 007 backend lokal, 008 library aset, 009 art direction, 010 komposisi library, 011 revisi storyboard, 012 laporan render, 013 voice-over storyboard.
