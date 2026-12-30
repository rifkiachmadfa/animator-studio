/** Types of the series bible and of proposals (/v1/art). */
import type { CharacterDef } from '../library/data.js';

export interface ArtContent {
  sections: Record<string, string>; palette: string[]; requiredViews: string[]; requiredParts: string[];
  allowedKinds: string[]; locked: string[]; width: number | null; height: number | null; approvedVersion: number | null;
}
export interface ArtDocument { version: number; content: ArtContent }
export interface ProposalSummary { id: string; title: string; createdAt: string; items: number; pending: number; invalid: number }
interface Picture { label: string; url: string }
export interface ProposalItem {
  ordinal: number; classification: string; data: Record<string, unknown>; status: string; comment: string;
  diagnostics: { level: 'error' | 'warning'; code: string; message: string }[];
  preview: {
    proposed: { files: Picture[]; definition?: CharacterDef; assetUrls: Record<string, string> };
    current?: { version: number; files: Picture[]; definition?: CharacterDef; assetUrls?: Record<string, string> };
    references: Picture[];
    style: { check: string; status: 'pass' | 'warn' | 'info'; message: string }[];
  };
}
export interface Proposal { id: string; projectId: string; title: string; items: ProposalItem[] }
