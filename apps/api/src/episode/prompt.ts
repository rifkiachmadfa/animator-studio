/** The scene task given to Claude. The rules come from the phase 2 roundtrip findings. */
import { SVG_ATTRIBUTES, SVG_ELEMENTS } from '../package/svg.js';
import type { Episode, Project } from '../library.js';
import { packageId, RATIOS, type OutputRatio } from './material.js';

const FPS = 30;
export const SAMPLES_PER_FRAME = 48_000 / FPS;

export function episodePrompt(project: Project, episode: Episode, versions: ReadonlyMap<OutputRatio, number>, narrationSamples: number): string {
  const ratios = [...versions.keys()];
  const frames = Math.ceil(narrationSamples / SAMPLES_PER_FRAME);
  return [
    `# Tugas: episode ${episode.number} “${episode.title}” dari series “${project.name}”`, '',
    'Buat **paket produksi CAS 1.0** berbentuk ZIP yang siap render.',
    ratios.length > 1 ? 'Buat dua paket dengan layout sendiri-sendiri (bukan crop).' : '', '',
    '| Rasio | stage dan render profile | packageId | packageVersion |', '|---|---|---|---|',
    ...ratios.map((r) => `| ${r} | ${RATIOS[r].width}x${RATIOS[r].height} | \`${packageId(project.name, episode.number, r)}\` | ${versions.get(r)} |`), '',
    `fps ${FPS}. \`language\` sesuai bahasa naskah. Judul paket: judul episode.`, '',
    'Baca dulu `SERIES_BIBLE.md`, `EPISODE_BRIEF.md`, `PACKAGE_SPEC.md`, `schemas/`, `library/library.json`, `sfx/catalog.json`, dan `example/`.', '',
    '# Aturan',
    '1. ZIP berisi `manifest.json` di akar, tanpa folder pembungkus. Jangan sertakan file context (`PROMPT.md`, brief, bible, `library/`, `schemas/`, `sfx/`, `example/`). Hanya JSON, SVG, PNG, WebP, WAV, WOFF2 (serta `README.md` dan `reports/`). Tanpa kode.',
    '2. Karakter dan aset di `library/` sudah disetujui: salin byte-nya apa adanya ke path yang sama tanpa awalan `library/`, dengan ID seperti di `library/library.json`. `character.json` juga disalin tanpa diubah, beserta semua part-nya.',
    '3. Aset baru hanya bila library tidak cukup. ID diawali `new-`. Daftarkan di `reports/new-assets.md`.',
    '4. SFX hanya dari `sfx/`: salin tanpa diubah ke `audio/<assetId>-v<N>.wav`, ID aset = `assetId` katalog, isi `license` dengan nama lisensinya.',
    '5. Narasi: salin `audio/narration.wav` tanpa diubah, ID aset `narration`, bus `narration`, sebagai cue di `manifest.audio` mulai frame 0.',
    `   Narasi ${narrationSamples} sample: \`durationFrames\` cue tepat ${frames}, dan jumlah \`durationFrames\` semua scene minimal ${frames}.`,
    '6. Font caption hanya dari `fonts/`: salin apa adanya, dengan ID dan path seperti di `fonts/fonts.json`.',
    '7. Setiap file media di ZIP harus ada di `assets.json` dengan `sha256` dan `bytes` yang **dihitung dari file**, bukan ditulis dari ingatan.', '',
    '# Timing (wajib diukur, jangan ditebak)',
    'Anda tidak bisa mendengar audio. Analisis `audio/narration.wav` dengan kode: cari jeda diam (di bawah -40 dBFS minimal 0,4 detik). Cocokkan potongan suara dengan baris naskah secara berurutan. Bila jumlahnya tidak sama, sesuaikan ambang lalu periksa lagi; jangan membagi rata.',
    `- frame = sample / ${SAMPLES_PER_FRAME}.`,
    '- Caption mulai pada awal suara frasanya dan berakhir sekitar 6 frame setelah suaranya selesai, tanpa menimpa caption berikutnya.',
    '- Pergantian scene ditaruh di tengah jeda, tidak di tengah kalimat.', '',
    '# Hal yang sering salah',
    `- Caption tidak dibungkus otomatis. Pecah dengan \`\\n\`; maksimal karakter per baris: ${ratios.map((r) => `${RATIOS[r].line} (${r})`).join(', ')}.`,
    '- `y` caption antara 10% dan 80% tinggi stage. Pakai hanya huruf yang ada di font: jangan emoji atau simbol khusus.',
    '- Caption memakai frame lokal scene dan harus selesai di dalam scene.',
    '- Dua cue pada target dan properti yang sama tidak boleh tumpang tindih. `pose` dan `expression` juga menulis ke part karakter.',
    '- Audio tanpa `loop` tidak boleh lebih panjang dari sumbernya: `durationFrames` maksimal ceil(`durationSamples` / 1600) dari `sfx/catalog.json`.',
    '- SVG: tanpa `style`, `<text>`, `<image>`, atau `on*`.',
    `  Elemen yang boleh: ${[...SVG_ELEMENTS].join(' ')}.`,
    `  Atribut yang boleh: ${[...SVG_ATTRIBUTES].join(' ')}.`, '',
    '# Periksa sebelum menyerahkan',
    'Jalankan pemeriksaan dengan kode: semua JSON lolos schema, hash dan ukuran cocok, semua rujukan ada, caption dan cue berada di dalam scene. Serahkan satu ZIP per rasio dan ringkasan singkat timing per frasa.', '',
  ].join('\n');
}
