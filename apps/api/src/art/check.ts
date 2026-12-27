/** Style information for one library version, shown while choosing it (ADR-011). Read only. */
import type { CanonicalLibrary } from '../canonical.js';
import { mergeGuides, type ArtContent, type Design } from './design.js';
import { checkStyle, type Picture } from './style.js';

const GUIDE_SECTIONS = ['visualStyle', 'proportions', 'lineArt', 'backgrounds', 'lighting', 'composition', 'dos', 'donts', 'color'];

export function createStyleCheck(design: Design, shared: CanonicalLibrary) {
  return async function check(projectId: string, subject: { characterId?: string; assetKey?: string; version: number }) {
    const guide = mergeGuides(design.document('studio', '').content, design.document('series', projectId).content);
    let standard: ArtContent;
    let hashes: string[];
    let definition: Record<string, unknown> | undefined;
    let assetKind: string | undefined;
    const references = subject.characterId
      ? design.listReferences('character', subject.characterId)
      : design.listReferences('asset', subject.assetKey!);
    if (subject.characterId) {
      const character = design.character(subject.characterId);
      const found = character.versions.find((v) => v.version === subject.version);
      standard = design.document('character', subject.characterId).content;
      definition = found?.definition;
      hashes = Object.values(found?.assets ?? {});
    } else {
      const asset = design.designAsset(subject.assetKey!);
      assetKind = asset.kind;
      standard = design.document('asset-category', asset.kind).content;
      hashes = asset.versions.filter((v) => v.version === subject.version).map((v) => v.sha256);
    }
    const pictures: Picture[] = [];
    for (const sha256 of hashes) pictures.push(await shared.readAsset(sha256));
    const guidance = [
      ...GUIDE_SECTIONS.map((name) => [name, guide.sections[name]] as const),
      ...Object.entries(standard.sections),
    ].flatMap(([name, text]) => (text?.trim() ? [{ name, text }] : []));
    return {
      checks: checkStyle({
        guide, standard, pictures, ...(definition ? { definition } : {}), ...(assetKind ? { assetKind } : {}),
        referencePurposes: new Set(references.filter((r) => r.subjectVersion === 0 || r.subjectVersion === subject.version).map((r) => r.purpose)),
      }),
      guidance,
      references: references.map((r) => ({ sha256: r.sha256, purpose: r.purpose })),
    };
  };
}
