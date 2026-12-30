/** The series bible questions; answers are stored in the project's `series` document. */
import type { ArtContent, ArtDocument } from '../art/shared.js';
import { request, send } from '../production/api.js';

export const QUESTIONS: [key: string, label: string, hint: string][] = [
  ['genre', 'Genre dan nuansanya apa?', 'Misalnya: komedi hangat'],
  ['story', 'Ceritanya tentang apa?', 'Satu paragraf'],
  ['audience', 'Untuk siapa, dan dalam bahasa apa?', 'Misalnya: remaja, bahasa Indonesia'],
  ['visualStyle', 'Gaya visualnya seperti apa?', 'Pilih gambar, boleh ditambah keterangan'],
  ['mainCharacters', 'Siapa tokoh utamanya?', 'Nama dan ciri singkat'],
  ['locations', 'Lokasi apa yang sering muncul?', 'Misalnya: warung, kamar kos'],
  ['donts', 'Apa yang tidak boleh ada?', 'Misalnya: darah'],
];

export const HORROR_PRESET: Record<string, string> = {
  genre: 'Horor, pelan dan menekan',
  visualStyle: 'Siluet tegas, gradasi gelap, cahaya terbatas',
  donts: 'Darah berlebihan, kekerasan terhadap anak, jumpscare memekakkan',
};

export const DEFAULT_PALETTE = ['#1b1420', '#2f5d62', '#ffcf8a'];

const path = (projectId: string) => `/art/documents/series?subject=${projectId}`;
export const loadBible = (projectId: string) => request<ArtDocument>(path(projectId));

/** Keeps the other fields of the document as they are. */
export function saveBible(projectId: string, current: ArtDocument, sections: Record<string, string>, palette: string[]) {
  const content: ArtContent = { ...current.content, sections: { ...current.content.sections, ...sections }, palette };
  return send<ArtDocument>('PUT', path(projectId), { baseVersion: current.version, content });
}
