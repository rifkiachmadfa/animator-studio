/** Reads a project folder (ADR-006). Schema: schemas/project/1.0/cas-project.schema.json. */
import { lstat, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { MAX_WAV_BYTES } from '@cas/audio';
import { CONTEXT_KINDS, EVENT_KINDS, type BriefEvent, type BuildInput, type Provenance, type SceneBrief, type SfxPlacement, type VoiceOverInput } from '@cas/authoring';
import { DEFAULT_LIBRARY, openLibrary } from './library.js';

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

const SFX_NUMBERS = ['startFrame', 'durationFrames', 'trimStartFrames', 'gainDb', 'fadeInFrames', 'fadeOutFrames'] as const;

/** Each entry names a library sound and its version; the bytes come from the library. */
async function readSfx(value: unknown, libraryFolder: string): Promise<SfxPlacement[]> {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('sfx must be a list');
  if (value.length === 0) return [];
  const { catalog, storage } = await openLibrary(libraryFolder);
  return Promise.all(value.map(async (item, i) => {
    const where = `sfx[${i}]`;
    const entry = record(item, where, ['id', 'sceneId', 'sound', 'version', 'loop', ...SFX_NUMBERS]);
    const id = text(entry['id'], `${where}.id`);
    const sceneId = text(entry['sceneId'], `${where}.sceneId`);
    const assetId = text(entry['sound'], `${where}.sound`);
    const { version, loop, startFrame } = entry;
    if (!id || !sceneId || !assetId || typeof version !== 'number' || typeof startFrame !== 'number') {
      throw new Error(`${where} needs id, sceneId, sound, version and startFrame`);
    }
    if (loop !== undefined && typeof loop !== 'boolean') throw new Error(`${where}.loop must be true or false`);
    const numbers: Partial<Record<(typeof SFX_NUMBERS)[number], number>> = {};
    for (const key of SFX_NUMBERS) {
      const found = entry[key];
      if (found === undefined) continue;
      if (typeof found !== 'number') throw new Error(`${where}.${key} must be a number`);
      numbers[key] = found;
    }
    const sound = catalog.sounds.find((s) => s.assetId === assetId && s.version === version);
    if (!sound) {
      const why = catalog.rejected.find((r) => r.assetId === assetId);
      throw new Error(`${where}: no usable sound "${assetId}" version ${version} in the library${why ? ` (${why.code}: ${why.message})` : ''}`);
    }
    return { ...numbers, startFrame, id, sceneId, sound, bytes: await storage.read(sound.file), ...(loop === undefined ? {} : { loop }) };
  }));
}

function oneOf<T extends string>(value: unknown, list: readonly T[], where: string): T {
  if (!list.includes(value as T)) throw new Error(`${where} must be one of ${list.join(', ')}`);
  return value as T;
}

function list(value: unknown, where: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${where} must be a list`);
  return value;
}

function readBriefs(value: unknown): Record<string, SceneBrief> {
  const out: Record<string, SceneBrief> = {};
  for (const [sceneId, raw] of Object.entries(record(value ?? {}, 'briefs'))) {
    const where = `briefs.${sceneId}`;
    const entry = record(raw, where, ['intensity', 'description', 'contexts', 'events', 'ignore']);
    const intensity = entry['intensity'];
    if (intensity !== undefined && ![1, 2, 3, 4, 5].includes(intensity as number)) throw new Error(`${where}.intensity must be 1 to 5`);
    const description = text(entry['description'], `${where}.description`);
    const events = list(entry['events'], `${where}.events`).map((item, i): BriefEvent => {
      const at = `${where}.events[${i}]`;
      const event = record(item, at, ['id', 'kind', 'frame', 'durationFrames', 'trigger']);
      const id = text(event['id'], `${at}.id`);
      const { frame, durationFrames, trigger } = event;
      if (!id || !Number.isInteger(frame)) throw new Error(`${at} needs id and a whole frame`);
      if (durationFrames !== undefined && !Number.isInteger(durationFrames)) throw new Error(`${at}.durationFrames must be a whole number`);
      if (trigger !== undefined && typeof trigger !== 'boolean') throw new Error(`${at}.trigger must be true or false`);
      return {
        id, kind: oneOf(event['kind'], EVENT_KINDS, `${at}.kind`), frame: frame as number,
        ...(durationFrames === undefined ? {} : { durationFrames: durationFrames as number }), ...(trigger === undefined ? {} : { trigger }),
      };
    });
    out[sceneId] = {
      events,
      contexts: list(entry['contexts'], `${where}.contexts`).map((c) => oneOf(c, CONTEXT_KINDS, `${where}.contexts`)),
      ignore: list(entry['ignore'], `${where}.ignore`).map((k) => String(k)),
      ...(intensity === undefined ? {} : { intensity: intensity as NonNullable<SceneBrief['intensity']> }),
      ...(description === undefined ? {} : { description }),
    };
  }
  return out;
}

export interface HorrorSettings {
  briefs: Record<string, SceneBrief>;
  seed: string | undefined;
  rejected: string[];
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

export async function readProject(folder: string, libraryFolder = DEFAULT_LIBRARY): Promise<{ root: string; input: BuildInput; horror: HorrorSettings }> {
  const root = await realpath(folder);
  const projectFile = await inside(root, 'cas.project.json');
  if ((await stat(projectFile)).size > 1_048_576) throw new Error('cas.project.json is larger than 1 MB');
  const project = record(JSON.parse(await readFile(projectFile, 'utf8')), 'cas.project.json', ['schemaVersion', 'voiceOvers', 'audioSources', 'sfx', 'briefs', 'sfxSeed', 'rejectedSuggestions']);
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

  const sfx = await readSfx(project['sfx'], libraryFolder);
  const horror: HorrorSettings = {
    briefs: readBriefs(project['briefs']),
    seed: text(project['sfxSeed'], 'sfxSeed'),
    rejected: list(project['rejectedSuggestions'], 'rejectedSuggestions').map((id) => String(id)),
  };
  return { root, horror, input: { base: await readFolder(await inside(root, 'base')), voiceOvers, audioSources, sfx } };
}
