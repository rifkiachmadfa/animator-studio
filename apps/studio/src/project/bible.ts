/** The series bible questions; answers are stored in the project's `series` document. */
import type { ArtContent, ArtDocument } from './types.js';
import { request, send } from '../production/api.js';

export const HORROR_PRESET: Record<string, string> = {
  genre: 'Horor',
  mood: 'Pelan dan menekan',
  lighting: 'Gradasi gelap, cahaya terbatas',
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
