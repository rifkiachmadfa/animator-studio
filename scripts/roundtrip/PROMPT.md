# Tugas
Anda memproduksi satu episode animasi 2D. Buat **paket produksi CAS 1.0** berbentuk ZIP yang siap render.
Buat dua paket dengan layout sendiri-sendiri (bukan crop):

| Rasio | stage dan render profile | packageId |
|---|---|---|
| 9:16 | 1080x1920 | `lantai-tiga-e01-9x16` |
| 16:9 | 1920x1080 | `lantai-tiga-e01-16x9` |

fps 30, `packageVersion` 1, `language` "id".

Baca dulu `SERIES_BIBLE.md`, `EPISODE_BRIEF.md`, `PACKAGE_SPEC.md`, `schemas/`, `library/library.json`, `sfx/catalog.json`, dan `example/`.

# Aturan
1. ZIP berisi `manifest.json` di akar, tanpa folder pembungkus. Jangan sertakan file context (`PROMPT.md`, brief, bible, `library/`, `schemas/`, `sfx/`, `example/`). Hanya JSON, SVG, PNG, WebP, WAV, WOFF2 (serta `README.md` dan `reports/`). Tanpa kode, tanpa file `.py` atau `.js`.
2. Karakter dan aset di `library/` sudah disetujui: salin byte-nya apa adanya, pakai ID yang sama seperti di `library/library.json`. `character.json` juga disalin tanpa diubah. Sertakan semua aset milik karakter.
3. Aset baru hanya bila library tidak cukup (misalnya latar landscape). ID diawali `new-`. Daftarkan di `reports/new-assets.md`.
4. SFX hanya dari `sfx/`: salin tanpa diubah ke `audio/<assetId>-v<N>.wav`, ID aset = `assetId` katalog, isi `license` dengan nama lisensinya.
5. Narasi: salin `audio/narration.wav` tanpa diubah, ID aset `narration`, bus `narration`, sebagai cue di `manifest.audio` mulai frame 0. `durationFrames` tidak boleh lebih dari ceil(jumlah sample / 1600).
6. Setiap file di ZIP yang berupa media harus ada di `assets.json` dengan `sha256` dan `bytes` yang **dihitung dari file**, bukan ditulis dari ingatan.

# Timing (wajib diukur, jangan ditebak)
Anda tidak bisa mendengar audio. Analisis `audio/narration.wav` dengan kode: cari jeda diam (amplitudo di bawah -40 dBFS selama minimal 0,4 detik). Cocokkan potongan suara dengan baris naskah secara berurutan. Bila jumlah potongan tidak sama dengan jumlah baris, sesuaikan ambang jeda lalu periksa lagi; jangan membagi rata.
- frame = sample / 1600.
- Caption mulai pada awal suara frasanya dan berakhir sekitar 6 frame setelah suaranya selesai, tanpa menimpa caption berikutnya.
- Pergantian scene ditaruh di tengah jeda, tidak di tengah kalimat.
- Jumlah `durationFrames` semua scene minimal sepanjang narasi.

# Hal yang sering salah
- Caption tidak dibungkus otomatis. Pecah dengan `\n`, maksimal 26 karakter per baris (9:16) atau 48 (16:9).
- `y` caption antara 10% dan 80% tinggi stage. Font hanya punya huruf Latin: jangan pakai emoji atau simbol khusus.
- Caption memakai frame lokal scene dan harus selesai di dalam scene.
- Dua cue pada target dan properti yang sama tidak boleh tumpang tindih. `pose` dan `expression` juga menulis ke part karakter.
- Audio tanpa `loop` tidak boleh lebih panjang dari sumbernya: `durationFrames` maksimal ceil(`durationSamples` / 1600) dari `sfx/catalog.json`. Hitung dari katalog untuk setiap SFX.
- SVG: tanpa `style`, `<text>`, `<image>`, atau `on*`. Elemen yang boleh: svg g defs path rect circle ellipse line polyline polygon linearGradient radialGradient stop clipPath mask use title desc. Pakai atribut presentasi biasa (`fill`, `stroke`, `opacity`).

# Periksa sebelum menyerahkan
Jalankan pemeriksaan dengan kode: semua JSON lolos schema, hash dan ukuran cocok, semua rujukan ada, caption dan cue berada di dalam scene. Serahkan dua ZIP dan ringkasan singkat timing per frasa.
