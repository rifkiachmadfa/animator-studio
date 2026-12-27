/** Types and helpers of Art Direction (/v1/art). */
import { useEffect, useState } from 'react';
import type { CharacterDef } from '../library/data.js';
import { request } from '../production/api.js';

export interface ArtContent {
  sections: Record<string, string>; palette: string[]; requiredViews: string[]; requiredParts: string[];
  allowedKinds: string[]; locked: string[]; width: number | null; height: number | null; approvedVersion: number | null;
}
export interface ArtDocument { version: number; content: ArtContent }
export interface Reference { id: string; subjectVersion: number; sha256: string; purpose: string; note: string }
export interface DesignAsset {
  key: string; name: string; kind: string; description: string;
  versions: { version: number; sha256: string; license: string | null; note: string }[];
}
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

export const ASSET_KINDS = ['prop', 'background', 'location', 'vehicle', 'environment', 'decoration', 'effect', 'other'];
export const PURPOSES = [
  'front', 'side', 'back', 'three-quarter', 'expression-sheet', 'pose-sheet', 'silhouette',
  'color', 'material', 'composition', 'lighting', 'style', 'general',
];

export type Sections = [key: string, label: string][];
export const STUDIO_SECTIONS: Sections = [
  ['styles', 'Supported visual styles'], ['rendering', 'Illustration and rendering'], ['svg', 'SVG technical standards'],
  ['anatomy', 'Character anatomy'], ['proportions', 'Default proportions'], ['lineArt', 'Line art'], ['layering', 'Layering'],
  ['rigging', 'Animation and rigging'], ['dimensions', 'Dimensions and viewBox'], ['color', 'Color management'],
  ['composition', 'Backgrounds and composition'], ['naming', 'Naming'], ['validation', 'Asset validation'],
];
export const SERIES_SECTIONS: Sections = [
  ['identity', 'Series identity'], ['artDirection', 'Art direction'], ['visualStyle', 'Visual style'], ['lineArt', 'Line art'],
  ['proportions', 'Character proportions'], ['faces', 'Facial design'], ['backgrounds', 'Background style'], ['lighting', 'Lighting'],
  ['composition', 'Composition'], ['atmosphere', 'Atmosphere'], ['animation', 'Animation principles'], ['dos', 'Do'], ['donts', 'Do not'],
  ['instructions', 'Additional instructions'],
];
export const CHARACTER_SECTIONS: Sections = [
  ['identity', 'Identity'], ['specification', 'Design specification'], ['proportions', 'Proportions'],
  ['permanentTraits', 'Permanent traits'], ['variableTraits', 'Variable traits'], ['costumes', 'Costume variants'], ['rig', 'Rig structure'],
];
export const CATEGORY_SECTIONS: Sections = [['visual', 'Visual requirements'], ['technical', 'Technical requirements']];

export interface ArtStatus { characters: Record<string, number>; assets: Record<string, string> }

export function useArtStatus(): ArtStatus | undefined {
  const [status, setStatus] = useState<ArtStatus>();
  useEffect(() => {
    let stale = false;
    // Only a badge: the page works without it.
    request<ArtStatus>('/art/status').then((s) => !stale && setStatus(s), () => {});
    return () => void (stale = true);
  }, []);
  return status;
}
