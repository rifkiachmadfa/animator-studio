/** The SFX library as a folder on disk, and the `sfx` commands. */
import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_WAV_BYTES } from '@cas/audio';
import { inspectSfx, parseSfxCatalog, searchSfx, verifySfx, SfxError, type SfxCatalog, type SfxFilter, type SfxStorage } from '@cas/authoring';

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
