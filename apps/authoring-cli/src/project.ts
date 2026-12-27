/** Reads a project folder (ADR-006). Schema: schemas/project/1.0/cas-project.schema.json. */
import { lstat, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { MAX_WAV_BYTES } from '@cas/audio';
import type { BuildInput, Provenance, VoiceOverInput } from '@cas/authoring';

function record(value: unknown, where: string, keys?: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${where} must be an object`);
  const unknown = keys && Object.keys(value).find((k) => !keys.includes(k));
  if (unknown) throw new Error(`${where} has unknown field "${unknown}"`);
  return value as Record<string, unknown>;
}

function text(value: unknown, where: string): string | undefined {
  if (value === undefined || typeof value === 'string') return value;
  throw new Error(`${where} must be a string`);
}

function provenance(entry: Record<string, unknown>, where: string): Provenance {
  const source = text(entry['source'], `${where}.source`);
  const license = text(entry['license'], `${where}.license`);
  return { ...(source === undefined ? {} : { source }), ...(license === undefined ? {} : { license }) };
}

/** Resolves a project-relative path, refusing anything that ends up outside the project. */
async function inside(root: string, path: string): Promise<string> {
  const target = await realpath(resolve(root, path));
  const rel = relative(root, target);
  if (isAbsolute(path) || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`Path "${path}" leaves the project folder`);
  return target;
}

async function readFolder(root: string): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  let total = 0;
  async function walk(folder: string, prefix: string, depth: number): Promise<void> {
    if (depth > 6) throw new Error('base/ is nested too deeply');
    for (const name of (await readdir(folder)).sort()) {
      const full = join(folder, name);
      const info = await lstat(full);
      if (info.isDirectory()) await walk(full, `${prefix}${name}/`, depth + 1);
      else if (!info.isFile()) throw new Error(`base/${prefix}${name} is not a regular file`);
      else {
        total += info.size;
        if (info.size > MAX_WAV_BYTES || total > 400 * 1_048_576 || files.size >= 500) throw new Error('base/ exceeds the package limits');
        files.set(`${prefix}${name}`, new Uint8Array(await readFile(full)));
      }
    }
  }
  await walk(root, '', 1);
  return files;
}

export async function readProject(folder: string): Promise<{ root: string; input: BuildInput }> {
  const root = await realpath(folder);
  const projectFile = await inside(root, 'cas.project.json');
  if ((await stat(projectFile)).size > 1_048_576) throw new Error('cas.project.json is larger than 1 MB');
  const project = record(JSON.parse(await readFile(projectFile, 'utf8')), 'cas.project.json', ['schemaVersion', 'voiceOvers', 'audioSources']);
  if (project['schemaVersion'] !== '1.0.0') throw new Error('cas.project.json schemaVersion must be "1.0.0"');

  const voiceOvers = new Map<string, VoiceOverInput>();
  for (const [sceneId, value] of Object.entries(record(project['voiceOvers'] ?? {}, 'voiceOvers'))) {
    const where = `voiceOvers.${sceneId}`;
    const entry = record(value, where, ['file', 'startFrame', 'source', 'license']);
    const file = text(entry['file'], `${where}.file`);
    if (!file) throw new Error(`${where}.file is required`);
    const startFrame = entry['startFrame'];
    if (startFrame !== undefined && typeof startFrame !== 'number') throw new Error(`${where}.startFrame must be a number`);
    const path = await inside(root, file);
    if ((await stat(path)).size > MAX_WAV_BYTES) throw new Error(`${file} is larger than 120 MB`);
    voiceOvers.set(sceneId, { bytes: new Uint8Array(await readFile(path)), ...provenance(entry, where), ...(startFrame === undefined ? {} : { startFrame }) });
  }

  const audioSources: Record<string, Provenance> = {};
  for (const [assetId, value] of Object.entries(record(project['audioSources'] ?? {}, 'audioSources'))) {
    const where = `audioSources.${assetId}`;
    audioSources[assetId] = provenance(record(value, where, ['source', 'license']), where);
  }

  return { root, input: { base: await readFolder(await inside(root, 'base')), voiceOvers, audioSources } };
}
