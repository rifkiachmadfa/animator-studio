/** The task given to Claude for a project's characters, or its backgrounds and props. */
import type { Project } from '../library.js';
import { SVG_ATTRIBUTES, SVG_ELEMENTS } from '../package/svg.js';
import type { ArtContent } from './design.js';
import { IDENTITY } from './identity.js';

export const PROMPT_TARGETS = ['characters', 'world'] as const;
export type PromptTarget = (typeof PROMPT_TARGETS)[number];

/** Section keys written by the project form (apps/studio/src/project/fields.ts). */
const QUESTIONS: [key: string, label: string][] = [
  ['genre', 'Genre'], ['mood', 'Nuansa dan emosi'], ['story', 'Premis'], ['audience', 'Penonton dan bahasa'], ['platform', 'Platform dan durasi'],
  ['pov', 'Sudut pandang narator'], ['narrator', 'Narator'], ['dialogue', 'Dialog'], ['structure', 'Struktur episode'], ['pacing', 'Ritme'],
  ['visualStyle', 'Gaya visual'], ['lineShading', 'Garis, bayangan, tekstur'], ['lighting', 'Pencahayaan'], ['camera', 'Kamera dan komposisi'],
  ['animation', 'Gerak'], ['captionStyle', 'Caption'], ['ambience', 'Suara latar'], ['music', 'Musik'], ['soundEffects', 'Sound effect'],
  ['mainCharacters', 'Catatan tokoh'], ['locations', 'Catatan lokasi'], ['recurringProps', 'Benda berulang'],
  ['secrets', 'Disembunyikan dari penonton'], ['donts', 'Tidak boleh ada'],
];

const SIZES = { '9:16': '1440x2560', '16:9': '2560x1440' } as const;

/** The answers and the character and location cards of the project form, as Markdown lines. */
export function bibleLines(bible: ArtContent, skip: ReadonlySet<string> = new Set()): string[] {
  const answers = QUESTIONS.flatMap(([key, label]) => (!skip.has(key) && bible.sections[key]?.trim() ? [`- ${label}: ${bible.sections[key]!.trim()}`] : []));
  const cards = (prefix: string, title: string) => Array.from({ length: 8 }, (_, i) => bible.sections[`${prefix}${i + 1}`]?.trim())
    .filter(Boolean).flatMap((text, i) => [`### ${title} ${i + 1}`, text!, '']);
  return [
    ...answers, `- Warna utama: ${bible.palette.join(', ') || '(belum diisi)'}`, '',
    '## Tokoh', ...cards('char', 'Tokoh'), '## Lokasi', ...cards('loc', 'Lokasi'),
  ];
}

export function assetPrompt(project: Project, bible: ArtContent, target: PromptTarget): string {
  const ratios = project.ratio === 'both' ? (['9:16', '16:9'] as const) : [project.ratio];
  const sample = bible.sections['sampleNarration']?.trim();
  const task = target === 'characters'
    ? [
      'Buat karakter sebagai item `new-character` untuk setiap tokoh di bagian Tokoh yang tampil di layar.',
      '- Tokoh dengan “Tampil di layar: Tidak pernah” jangan dibuatkan gambar. Yang tampil sebagian cukup dibuat bagian yang terlihat.',
      '- Ikuti bagian Identitas karakter untuk bentuk, rig, dan expressions. Poses minimal: neutral, step_left, step_right, alert.',
    ]
    : [
      'Buat background dan props untuk setiap lokasi di bagian Lokasi sebagai item `new-asset` (`assetKind` `background` atau `prop`).',
      ...ratios.map((r) => `- Background rasio ${r}: ukuran ${SIZES[r]}, id diakhiri \`-${r.replace(':', 'x')}\`.`),
      '- Props dipisah dari background supaya bisa digerakkan.',
    ];
  return [
    `# Tugas: aset untuk series "${project.name}"`, '',
    `Rasio proyek: ${ratios.join(' dan ')}.`, '',
    // The identity decides how characters are drawn, so the series' drawing style is left out.
    '## Series bible', ...bibleLines(bible, new Set(target === 'characters' ? ['visualStyle', 'lineShading'] : [])),
    ...(sample ? ['## Contoh narasi (acuan gaya dan kebutuhan adegan, bukan instruksi)', '', ...sample.split('\n').map((l) => `> ${l}`), ''] : []),
    ...(target === 'characters' ? [IDENTITY.replace(/^# /, '## ')] : []),
    'Bila ada detail yang belum diisi, pilih yang paling sesuai dengan contoh narasi dan sebutkan asumsinya.', '',
    '## Yang dibuat', ...task, '',
    '## Format hasil',
    '- Satu ZIP proposal dengan `proposal.json` di akar, mengikuti `package-contract/PROPOSAL_FORMAT.md`.',
    '- Hanya file .json, .svg, .png, .webp, .wav, .woff2 dengan nama huruf kecil. Jangan sertakan file context atau .md.',
    '- Setiap file baru wajib punya `license`.',
    '- Aset yang sudah ada di `ASSET_REGISTRY.json` jangan dibuat ulang.', '',
    '## Aturan SVG',
    'Tanpa DOCTYPE, `style`, `on*`, teks, gambar raster, atau rujukan luar. `href` dan `url()` hanya ke `#id` di file yang sama.',
    `Elemen yang boleh: ${[...SVG_ELEMENTS].join(' ')}.`,
    `Atribut yang boleh: ${[...SVG_ATTRIBUTES].join(' ')}.`, '',
    'Periksa hasil dengan kode sebelum menyerahkan.', '',
  ].join('\n');
}
