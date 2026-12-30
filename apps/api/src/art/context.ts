/**
 * The Claude Context Pack (docs/API_CONTRACT.md). It holds no timestamps and no local
 * paths: the same stored versions give the same bytes.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CanonicalLibrary } from '../canonical.js';
import type { Db } from '../db/database.js';
import { projectKeys } from '../episode/material.js';
import { ApiError } from '../errors.js';
import type { Library } from '../library.js';
import { MAX_ENTRIES, MAX_EXPANDED_BYTES, MAX_ZIP_BYTES, maxFileBytes } from '../package/limits.js';
import { SVG_ATTRIBUTES, SVG_ELEMENTS } from '../package/svg.js';
import { findRepositoryRoot } from '../paths.js';
import { ASSET_KINDS, type ArtContent, type Design, type Reference } from './design.js';
import { exampleCharacter, IDENTITY } from './identity.js';
import type { Proposals } from './proposals.js';
import { writeZip } from './zip-write.js';

const ROOT = 'claude-context';
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const markdown = (lines: string[]) => Buffer.from(`${lines.join('\n').trimEnd()}\n`);
/** Old drawing rules that would contradict the character identity. */
const DRAWING_SECTIONS = new Set(['anatomy', 'proportions', 'lineArt', 'lineShading', 'rendering', 'styles', 'visualStyle', 'rigging', 'dimensions']);

function withoutDrawingRules(content: ArtContent): ArtContent {
  const sections = Object.fromEntries(Object.entries(content.sections).filter(([name]) => !DRAWING_SECTIONS.has(name)));
  return { ...content, sections, requiredViews: [], requiredParts: [], width: null, height: null };
}

const title = (name: string) => name.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function describe(content: ArtContent, locked: readonly string[] = []): string[] {
  const lines: string[] = [];
  for (const name of Object.keys(content.sections).sort()) {
    const text = content.sections[name]!.trim();
    if (text) lines.push(`## ${title(name)}${locked.includes(name) ? ' (mandatory)' : ''}`, '', text, '');
  }
  const rule = (name: keyof ArtContent, value: string) => {
    if (value) lines.push(`- ${title(name)}${locked.includes(name) ? ' (mandatory)' : ''}: ${value}`);
  };
  rule('palette', content.palette.join(', '));
  rule('requiredViews', content.requiredViews.join(', '));
  rule('requiredParts', content.requiredParts.join(', '));
  rule('allowedKinds', content.allowedKinds.join(', '));
  rule('width', content.width === null ? '' : String(content.width));
  rule('height', content.height === null ? '' : String(content.height));
  return lines;
}

export type ContextPack = ReturnType<typeof createContextPack>;

export function createContextPack(db: Db, shared: CanonicalLibrary, library: Library, design: Design, proposals: Proposals) {
  /** Schemas and format documents come from the repository CAS runs from. */
  function contract(files: Map<string, Buffer>): void {
    const root = findRepositoryRoot(dirname(fileURLToPath(import.meta.url)));
    if (!root) throw new ApiError(500, 'CONTRACT_UNAVAILABLE', 'The package contract files were not found');
    const schemas = join(root, 'schemas', 'v1', '1.0');
    for (const name of readdirSync(schemas).sort()) files.set(`package-contract/schemas/${name}`, readFileSync(join(schemas, name)));
    files.set('package-contract/PACKAGE_SPEC.md', readFileSync(join(root, 'docs', 'PACKAGE_SPEC.md')));
    files.set('package-contract/PROPOSAL_FORMAT.md', readFileSync(join(root, 'docs', 'ASSET_PROPOSALS.md')));
  }

  return {
    async build(projectId: string, episodeId?: string, prompt?: string, forCharacters = false): Promise<Buffer> {
      // Ownership first: everything else mutable is read without awaiting; asset bytes never change.
      const mine = await projectKeys(proposals, projectId);
      const project = library.getProject(projectId);
      const episode = episodeId ? project.episodes.find((e) => e.id === episodeId) : undefined;
      if (episodeId && !episode) throw new ApiError(404, 'NOT_FOUND', 'Episode not found in this project');

      const studio = design.document('studio', '');
      const series = design.document('series', projectId);
      const pins = new Map((episodeId
        ? db.prepare('SELECT character_id AS id, version FROM episode_characters WHERE episode_id = ?').all(episodeId) as { id: string; version: number }[]
        : []).map((p) => [p.id, p.version]));
      const characters = (db.prepare('SELECT id FROM library_characters ORDER BY character_key').pluck().all() as string[])
        .map((id) => design.character(id))
        .filter((c) => pins.has(c.id) || mine.has(c.characterKey))
        .map((record) => {
        const id = record.id;
        const standard = design.document('character', id);
        const approved = standard.content.approvedVersion;
        const chosen = pins.get(id) ?? approved ?? record.versions.at(-1)!.version;
        return {
          record, standard, pinned: pins.has(id), approved: chosen === approved,
          version: record.versions.find((v) => v.version === chosen)!,
          references: design.listReferences('character', id),
        };
      });
      const designAssets = design.listDesignAssets().filter((a) => mine.has(a.key)).map((record) => ({ record, references: design.listReferences('asset', record.key) }));
      const categories = ASSET_KINDS.map((kind) => design.document('asset-category', kind)).filter((d) => d.version > 0);
      const studioReferences = design.listReferences('studio', '');
      const seriesReferences = design.listReferences('series', projectId);
      const loose = shared.listAssets() as { sha256: string; name: string; type: string; extension: string; bytes: number; license: string | null; category: unknown; tags: unknown }[];

      const files = new Map<string, Buffer>();
      async function copy(path: string, sha256: string): Promise<string> {
        const { data } = await shared.readAsset(sha256);
        if (sha(data) !== sha256) throw new ApiError(500, 'ASSET_CORRUPT', `Library file ${sha256} does not match its hash`);
        files.set(path, data);
        return path;
      }
      async function references(folder: string, list: Reference[]) {
        const out = [];
        for (const r of list) {
          const file = await copy(`references/${folder}/${r.purpose}-${r.sha256.slice(0, 12)}.${r.extension}`, r.sha256);
          out.push({ id: r.id, purpose: r.purpose, note: r.note, sha256: r.sha256, file, ...(r.subjectVersion ? { version: r.subjectVersion } : {}) });
        }
        return out;
      }

      const styleReferences = forCharacters ? [] : [...await references('style/studio', studioReferences), ...await references('style/series', seriesReferences)];

      const characterRegistry = [];
      const characterGuide = ['# Characters', '', 'These characters exist. Reuse their ids. Do not redraw them; propose a change instead.', ''];
      // A new character is drawn from the identity, so old art and references are not sent.
      if (forCharacters) {
        for (const { record, version } of characters) {
          characterRegistry.push({ characterId: record.characterKey, name: record.name, version: version.version });
          characterGuide.push(`- ${record.name} (\`${record.characterKey}\`), version ${version.version}`);
        }
      }
      for (const c of forCharacters ? [] : characters) {
        const { record, version } = c;
        const folder = `references/characters/${record.characterKey}`;
        const art: Record<string, { sha256: string; file: string }> = {};
        for (const [localId, sha256] of Object.entries(version.assets).sort()) {
          art[localId] = { sha256, file: await copy(`${folder}/art/${localId}.svg`, sha256) };
        }
        files.set(`${folder}/definition.json`, json(version.definition));
        // Pictures attached before ADR-009 have no purpose recorded.
        const listed = c.references.filter((r) => r.subjectVersion === 0 || r.subjectVersion === version.version);
        const refs = await references(folder, listed);
        for (const sha256 of [...record.references].sort()) {
          if (listed.some((r) => r.sha256 === sha256)) continue;
          const extension = (loose.find((a) => a.sha256 === sha256))!.extension;
          const file = await copy(`${folder}/general-${sha256.slice(0, 12)}.${extension}`, sha256);
          refs.push({ id: `legacy-${sha256.slice(0, 12)}`, purpose: 'general', note: '', sha256, file });
        }
        characterRegistry.push({
          characterId: record.characterKey, name: record.name, version: version.version, approved: c.approved, pinnedByEpisode: c.pinned,
          standardVersion: c.standard.version, definition: `${folder}/definition.json`, art, references: refs,
        });
        characterGuide.push(`## ${record.name} (\`${record.characterKey}\`), version ${version.version}${c.approved ? ', approved design' : ', not marked approved'}`, '',
          record.description, '', ...describe(c.standard.content).map((l) => l.replace(/^## /, '### ')), '',
          ...refs.map((r) => `- Reference (${r.purpose}): ${r.file}${r.note ? ` — ${r.note}` : ''}`), '');
      }

      const assetRegistry = [];
      const assetGuide = ['# Assets', '', 'These assets exist. Refer to them by id and version. Do not recreate them.', ''];
      for (const d of categories) assetGuide.push(`## Standard: ${d.subject}`, '', ...describe(d.content).map((l) => l.replace(/^## /, '### ')), '');
      for (const { record, references: list } of designAssets) {
        const version = record.versions.at(-1)!;
        const folder = record.kind === 'prop' ? 'props' : record.kind === 'location' || record.kind === 'background' ? 'locations' : 'other';
        const base = `references/${folder}/${record.key}`;
        const file = await copy(`${base}/v${version.version}.${version.extension}`, version.sha256);
        const refs = await references(base.slice('references/'.length), list.filter((r) => r.subjectVersion === 0 || r.subjectVersion === version.version));
        assetRegistry.push({
          assetId: record.key, name: record.name, category: record.kind, version: version.version, sha256: version.sha256,
          type: version.type, bytes: version.bytes, license: version.license, file, references: refs,
        });
        assetGuide.push(`- \`${record.key}\` v${version.version} (${record.kind}): ${record.name}. ${record.description}`.trim());
      }
      const known = new Set(designAssets.flatMap((a) => a.record.versions.map((v) => v.sha256)));
      const unregistered = loose.filter((a) => !known.has(a.sha256))
        .map((a) => ({ sha256: a.sha256, name: a.name, type: a.type, bytes: a.bytes, license: a.license }))
        .sort((a, b) => (a.sha256 < b.sha256 ? -1 : 1));

      if (!forCharacters) files.set('STUDIO_STYLE_GUIDE.md', markdown([`# Studio style guide, version ${studio.version}`, '', ...describe(studio.content, studio.content.locked)]));
      files.set('SERIES_BIBLE.md', markdown([`# Series bible: ${project.name}, version ${series.version}`, '', project.description, '',
        'Effective rules (studio defaults with this series applied):', '', ...describe(forCharacters ? withoutDrawingRules(design.effectiveGuide(projectId)) : design.effectiveGuide(projectId), studio.content.locked), '',
        ...styleReferences.map((r) => `- Reference (${r.purpose}): ${r.file}${r.note ? ` — ${r.note}` : ''}`)]));
      files.set('CHARACTER_GUIDE.md', markdown(characterGuide));
      if (forCharacters) {
        const example = exampleCharacter();
        files.set('CHARACTER_IDENTITY.md', Buffer.from(IDENTITY));
        files.set('example-character/definition.json', json(example.definition));
        for (const [name, svg] of example.art) files.set(`example-character/art/${name}.svg`, Buffer.from(svg));
      }
      if (!forCharacters) files.set('ASSET_GUIDE.md', markdown(assetGuide));
      files.set('ASSET_REGISTRY.json', json({ characters: characterRegistry, assets: assetRegistry, unregisteredFiles: unregistered }));
      files.set('EPISODE_CONTEXT.md', markdown(episode
        ? [`# Episode ${episode.number}: ${episode.title}`, '', episode.description, '', '## Pinned characters', '',
          ...characters.filter((c) => c.pinned).map((c) => `- ${c.record.characterKey} version ${c.version.version}`)]
        : ['# No episode selected']));
      contract(files);
      if (prompt) files.set('PROMPT.md', Buffer.from(prompt));
      files.set('package-contract/package-spec.json', json({
        packageSchemaVersion: '1.0.0',
        limits: { zipBytes: MAX_ZIP_BYTES, expandedBytes: MAX_EXPANDED_BYTES, entries: MAX_ENTRIES, svgBytes: maxFileBytes('a.svg'), jsonBytes: maxFileBytes('a.json') },
        svg: { elements: [...SVG_ELEMENTS].sort(), attributes: [...SVG_ATTRIBUTES].sort() },
        note: 'Episode packages must be self-contained.',
      }));

      files.set('CONTEXT_MANIFEST.json', json({
        contextVersion: '1.0',
        series: { id: project.id, name: project.name },
        episode: episode ? { id: episode.id, number: episode.number, title: episode.title } : null,
        documents: [studio, series, ...characters.map((c) => c.standard), ...categories]
          .map((d) => ({ kind: d.kind, subject: d.subject, version: d.version })),
        characters: characterRegistry.map((c) => ({ characterId: c.characterId, version: c.version })),
        assets: assetRegistry.map((a) => ({ assetId: a.assetId, version: a.version, sha256: a.sha256 })),
        files: [...files.keys()].sort().map((path) => ({ path, bytes: files.get(path)!.length, sha256: sha(files.get(path)!) })),
      }));
      return writeZip(new Map([...files].map(([path, data]) => [`${ROOT}/${path}`, data])));
    },
  };
}
