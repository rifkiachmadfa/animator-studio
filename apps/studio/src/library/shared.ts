/** Types and helpers of the shared library (/v1/library). */
import type { CharacterDef } from './data.js';

export interface SharedAsset {
  sha256: string; name: string; type: 'svg' | 'image' | 'audio' | 'font'; extension: string; bytes: number;
  license: string | null; category: string; tags: string[];
}
export interface Version { version: number; definition: CharacterDef; assets: Record<string, string>; note: string; createdAt: string }
interface Identity { id: string; characterKey: string; name: string; description: string; tags: string[]; references: string[] }
export interface CharacterSummary extends Identity { latest: Version }
export interface CharacterRecord extends Identity {
  versions: Version[];
  episodes: { episodeId: string; number: number; title: string; projectName: string; version: number }[];
}

export const contentUrl = (sha256: string) => `/v1/library/assets/${sha256}/content`;
export const urlsOf = (assets: Record<string, string>) => Object.fromEntries(Object.entries(assets).map(([id, sha]) => [id, contentUrl(sha)]));
export const splitTags = (text: string) => text.split(',').map((t) => t.trim()).filter(Boolean);
export const matches = (query: string, ...texts: string[]) => texts.join(' ').toLowerCase().includes(query.trim().toLowerCase());
