/** The task given to Claude for a project's characters, or its backgrounds and props. */
import type { Project } from '../library.js';
import { SVG_ATTRIBUTES, SVG_ELEMENTS } from '../package/svg.js';
import type { ArtContent } from './design.js';

export const PROMPT_TARGETS = ['characters', 'world'] as const;
export type PromptTarget = (typeof PROMPT_TARGETS)[number];

/** Section keys written by the project form (apps/studio/src/project/bible.ts). */
const QUESTIONS: [key: string, label: string][] = [
  ['genre', 'Genre dan nuansa'], ['story', 'Cerita'], ['audience', 'Penonton dan bahasa'], ['visualStyle', 'Gaya visual'],
  ['mainCharacters', 'Tokoh utama'], ['locations', 'Lokasi yang sering muncul'], ['donts', 'Tidak boleh ada'],
];

const SIZES = { '9:16': '1440x2560', '16:9': '2560x1440' } as const;

export function assetPrompt(project: Project, bible: ArtContent, target: PromptTarget): string {
  const ratios = project.ratio === 'both' ? (['9:16', '16:9'] as const) : [project.ratio];
  const answers = QUESTIONS.map(([key, label]) => `- ${label}: ${bible.sections[key]?.trim() || '(belum diisi)'}`);
  const task = target === 'characters'
    ? [
      'Buat karakter tokoh utama sebagai item `new-character`.',
      '- Rig bertingkat: badan sebagai akar; kepala, mata, alis, mulut, lengan, lengan bawah, dan kaki sebagai part terpisah.',
      '- Expressions minimal: calm, wary, scared, happy. Poses minimal: neutral, step_left, step_right, alert.',
      '- Semua varian satu part memakai viewBox yang sama, mulai dari 0 0.',
    ]
    : [
      'Buat background dan props untuk lokasi yang sering muncul sebagai item `new-asset` (`assetKind` `background` atau `prop`).',
      ...ratios.map((r) => `- Background rasio ${r}: ukuran ${SIZES[r]}, id diakhiri \`-${r.replace(':', 'x')}\`.`),
      '- Props dipisah dari background supaya bisa digerakkan.',
    ];
  return [
    `# Tugas: aset untuk series "${project.name}"`, '',
    `Rasio proyek: ${ratios.join(' dan ')}.`, '',
    '## Series bible', ...answers, `- Warna utama: ${bible.palette.join(', ') || '(belum diisi)'}`, '',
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
