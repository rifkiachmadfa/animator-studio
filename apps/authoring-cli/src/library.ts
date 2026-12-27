/** The SFX library as a folder on disk, and the `sfx` commands. */
import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_WAV_BYTES } from '@cas/audio';
import {
  buildPackage, inspectSfx, parseSfxCatalog, searchSfx, suggestSfx, verifySfx, SfxError,
  type BuildInput, type SfxCatalog, type SfxFilter, type SfxStorage,
} from '@cas/authoring';
import type { HorrorSettings } from './project.js';

export const DEFAULT_LIBRARY = fileURLToPath(new URL('../../../production/sfx-library/', import.meta.url));

async function readAudio(path: string): Promise<Uint8Array> {
  if ((await stat(path)).size > MAX_WAV_BYTES) throw new Error(`${path} is larger than 120 MB`);
  return new Uint8Array(await readFile(path));
}

export async function openLibrary(folder: string): Promise<{ catalog: SfxCatalog; storage: SfxStorage }> {
  const root = await realpath(folder);
  const catalog = parseSfxCatalog(JSON.parse(await readFile(join(root, 'catalog.json'), 'utf8')));
  const storage: SfxStorage = {
    async read(file) {
      const path = await realpath(join(root, file));
      const rel = relative(root, path);
      if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) throw new Error(`"${file}" leaves the library folder`);
      return readAudio(path);
    },
  };
  return { catalog, storage };
}

/** Returns false for an unknown command. */
export async function sfxCommand(command: string | undefined, folder: string, filter: SfxFilter, file: string | undefined): Promise<boolean> {
  if (command === 'inspect' && file) {
    console.log(JSON.stringify(await inspectSfx(await readAudio(file)), null, 2));
    return true;
  }
  if (command !== 'list' && command !== 'check') return false;
  const { catalog, storage } = await openLibrary(folder);
  if (command === 'list') {
    const found = searchSfx(catalog.sounds, filter);
    for (const s of found) {
      console.log(`${s.assetId} v${s.version}  ${s.duration.toFixed(2)} s  ${s.category}  ${s.name}  [${s.tags.join(', ')}]  ${s.license.name}; ${s.source}`);
    }
    console.log(found.length === 0 ? 'No sounds match.' : `${found.length} sounds, library version ${catalog.libraryVersion}.`);
  }
  const problems = catalog.rejected.map((r) => `${r.assetId}${r.version === null ? '' : ` v${r.version}`}: ${r.code}: ${r.message}`);
  if (command === 'check') {
    for (const sound of catalog.sounds) {
      try {
        await verifySfx(sound, await storage.read(sound.file));
      } catch (e) {
        problems.push(`${sound.assetId} v${sound.version}: ${e instanceof SfxError ? `${e.code}: ` : ''}${e instanceof Error ? e.message : String(e)}`);
      }
    }
    console.log(`${catalog.sounds.length + catalog.rejected.length} entries checked, ${problems.length} rejected.`);
    if (problems.length > 0) process.exitCode = 1;
  }
  for (const problem of problems) console.error(problem);
  return true;
}

/**
 * Prints proposals over the project as it would be built. Nothing is written: to accept one,
 * copy its `sfx` entry into cas.project.json; to reject it, list its id in rejectedSuggestions.
 */
export async function suggest(input: BuildInput, horror: HorrorSettings, folder: string): Promise<void> {
  const { files } = await buildPackage(input);
  const { catalog, storage } = await openLibrary(folder);
  const usable = [];
  for (const sound of catalog.sounds) {
    try {
      await verifySfx(sound, await storage.read(sound.file));
      usable.push(sound);
    } catch (e) {
      console.error(`${sound.assetId} v${sound.version} is not used: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const result = await suggestSfx(files, {
    briefs: horror.briefs, sounds: usable, decidedIds: new Set(horror.rejected),
    ...(horror.seed === undefined ? {} : { seed: horror.seed }),
  });
  console.log(JSON.stringify({
    rulesVersion: result.rulesVersion,
    libraryVersion: catalog.libraryVersion,
    scenes: result.analyses.map((a) => ({
      sceneId: a.sceneId, intensity: a.intensitySet ? a.intensity : null, contexts: a.contexts.map((c) => c.kind),
      events: a.events.map((e) => ({ key: e.key, kind: e.kind, frame: e.frame, trigger: e.trigger })), notes: a.notes,
    })),
    suggestions: result.recommendations.map((r) => ({
      id: r.id, relevance: r.relevance, reasons: r.reasons,
      sfx: {
        id: r.id, sceneId: r.sceneId, sound: r.soundId, version: r.version, startFrame: r.startFrame,
        ...(r.untilSceneEnd ? {} : { durationFrames: r.durationFrames }),
        gainDb: r.gainDb, fadeInFrames: r.fadeInFrames, fadeOutFrames: r.fadeOutFrames, loop: r.loop,
      },
    })),
    skipped: result.skipped,
  }, null, 2));
}
