# Uji bolak-balik Claude (Fase 2)

```sh
node scripts/roundtrip/build-context.mjs narration.wav folder-context
node scripts/zip-package.mjs folder-context context.zip
```

## Temuan
| Temuan | Tindakan |
|---|---|
| Durasi SFX ditebak, `TIMING_AUDIO_SOURCE_SHORT` di kedua rasio | Aturan hitung dari `durationSamples` ditambahkan ke `PROMPT.md` |
| Library hanya punya latar portrait | Paket 16:9 memakai aset `new-`; prompt aset Fase 3 perlu meminta latar per rasio |
| Daftar atribut SVG tidak ikut di schema, padahal `PACKAGE_SPEC.md` menyebutnya | Belum selesai: `PROMPT.md` baru memuat daftar elemen |
| Claude tidak bisa mendengar audio | `PROMPT.md` mewajibkan pengukuran jeda; urutan frasa mengandalkan naskah |

## Batasan uji
Paket dibuat oleh sesi Claude yang sudah membaca repository, bukan sesi baru. Narasi memakai suara sintetis eSpeak NG. Validator lulus; impor dan render belum diuji.
