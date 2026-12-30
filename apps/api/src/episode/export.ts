/**
 * The episode context ZIP. No timestamps and no local paths: the same stored
 * episode, library and packages give the same bytes.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wavSamples } from '@cas/contracts';
import type { CanonicalLibrary } from '../canonical.js';
import type { Design } from '../art/design.js';
import { bibleLines } from '../art/prompt.js';
import type { Proposals } from '../art/proposals.js';
import { writeZip } from '../art/zip-write.js';
import type { Db } from '../db/database.js';
import { ApiError } from '../errors.js';
import type { Library } from '../library.js';
import { captionFonts, episodeMaterial, listFiles, packageId, repositoryRoot, sha256, type OutputRatio } from './material.js';
import { episodePrompt } from './prompt.js';

const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const markdown = (lines: string[]) => Buffer.from(`${lines.join('\n').trimEnd()}\n`);

export interface EpisodeExport { build(episodeId: string): Promise<{ zip: Buffer; prompt: string; name: string }> }

export function createEpisodeExport(db: Db, shared: CanonicalLibrary, library: Library, design: Design, proposals: Proposals): EpisodeExport {
  return {
    async build(episodeId) {
      const episode = library.getEpisode(episodeId);
      const project = library.getProject(episode.projectId);
      const missing = [...(episode.script.trim() ? [] : ['naskah']), ...(episode.hasAudio ? [] : ['audio'])];
      if (missing.length > 0) throw new ApiError(422, 'EPISODE_INCOMPLETE', `Lengkapi dulu: ${missing.join(' dan ')}.`);

      const narration = await library.readEpisodeAudio(episodeId);
      const ratios: OutputRatio[] = project.ratio === 'both' ? ['9:16', '16:9'] : [project.ratio];
      const nextVersion = db.prepare('SELECT COALESCE(MAX(package_version), 0) + 1 FROM packages WHERE episode_id = ? AND package_id = ?').pluck();
      const versions = new Map(ratios.map((r) => [r, nextVersion.get(episodeId, packageId(project.name, episode.number, r)) as number]));
      const prompt = episodePrompt(project, episode, versions, wavSamples(narration));

      const files = new Map<string, Buffer>();
      files.set('PROMPT.md', Buffer.from(prompt));
      files.set('SERIES_BIBLE.md', markdown([`# Series bible: ${project.name}`, '', project.description, '', ...bibleLines(design.document('series', project.id).content)]));
      files.set('EPISODE_BRIEF.md', markdown([
        `# Episode ${episode.number}: ${episode.title}`, '',
        '## Naskah (narasi di `audio/narration.wav`, satu baris = satu frasa)', '', episode.script.trim(), '',
        '## Catatan visual', '', episode.visualNotes.trim() || '(tidak ada)',
      ]));
      files.set('audio/narration.wav', narration);

      const items = new Map<string, Record<string, unknown>>();
      async function add(id: string, path: string, hash: string, extra: Record<string, unknown>): Promise<void> {
        const previous = items.get(id);
        if (previous) {
          if (previous['sha256'] === hash) return;
          throw new ApiError(422, 'LIBRARY_ID_CONFLICT', `Dua aset berbeda memakai ID "${id}". Ganti salah satunya di library.`);
        }
        const { data } = await shared.readAsset(hash);
        if (sha256(data) !== hash) throw new ApiError(500, 'ASSET_CORRUPT', `Library file ${hash} does not match its hash`);
        files.set(`library/${path}`, data);
        items.set(id, { id, path, bytes: data.length, sha256: hash, ...extra });
      }
      const libraryFile = db.prepare('SELECT type, extension, license FROM library_assets WHERE sha256 = ?');
      const describeFile = (hash: string) => libraryFile.get(hash) as { type: string; extension: string; license: string | null };

      const material = await episodeMaterial(db, design, proposals, project.id, episodeId);
      const characters = [];
      for (const { record, version } of material.characters) {
        const folder = `characters/${record.characterKey}`;
        for (const [localId, hash] of Object.entries(version.assets).sort(([a], [b]) => (a < b ? -1 : 1))) {
          const file = describeFile(hash);
          await add(localId, `${folder}/parts/${localId}.${file.extension}`, hash,
            { type: file.type, ...(file.license ? { license: file.license } : {}) });
        }
        const definition = json(version.definition);
        files.set(`library/${folder}/character.json`, definition);
        characters.push({
          id: record.characterKey, name: record.name, version: version.version, path: `${folder}/character.json`,
          bytes: definition.length, sha256: sha256(definition),
        });
      }
      for (const asset of material.assets) {
        const version = asset.versions.at(-1)!;
        const folder = asset.kind === 'background' || asset.kind === 'location' ? 'backgrounds' : 'props';
        await add(asset.key, `${folder}/${asset.key}.${version.extension}`, version.sha256,
          { type: version.type, name: asset.name, version: version.version, ...(version.license ? { license: version.license } : {}) });
      }
      files.set('library/library.json', json({ characters, assets: [...items.values()] }));

      const root = repositoryRoot();
      const copy = (from: string, to: string) => files.set(to, readFileSync(join(root, from)));
      const copyFolder = (from: string, to: string) => listFiles(join(root, from)).forEach((f) => copy(`${from}/${f}`, `${to}/${f}`));
      const fonts = captionFonts(root);
      for (const font of fonts) copy(`cas-first-horror/${font.path}`, font.path);
      files.set('fonts/fonts.json', json(fonts));
      copy('production/sfx-library/catalog.json', 'sfx/catalog.json');
      copyFolder('production/sfx-library/files', 'sfx/files');
      copyFolder('cas-first-horror', 'example');
      copyFolder('schemas/v1', 'schemas/v1');
      copy('docs/PACKAGE_SPEC.md', 'PACKAGE_SPEC.md');

      return { zip: writeZip(files), prompt, name: `context-${packageId(project.name, episode.number, ratios[0]!).replace(/-(9x16|16x9)$/, '')}.zip` };
    },
  };
}
