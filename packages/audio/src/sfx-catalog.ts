/**
 * The CAS SFX catalog: metadata only. Audio bytes come from an SfxStorage, so the same
 * code works with any place the files are kept. Nothing here writes
 * to a catalog, so audio from an imported package can never enter it by itself.
 */
import { MAX_WAV_BYTES, parseWav, SAMPLE_RATE, WavError, type WavSource } from './wav.js';

// This package builds without DOM or Node types; both runtimes provide Web Crypto.
const { crypto } = globalThis as unknown as { crypto: { subtle: { digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer> } } };

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export type SfxRole = 'ambient' | 'spot' | 'loop' | 'stinger';
export type LicenseId = 'cas-original' | 'cc0-1.0' | 'cc-by-4.0' | 'custom';

export interface SfxLicense {
  id: LicenseId;
  name: string;
  commercialUse: boolean;
  redistribution: boolean;
  attributionRequired: boolean;
  /** Where the right to use the file is recorded. */
  proof: string;
  url?: string;
}

export interface SfxAudioFormat {
  container: 'wav';
  encoding: 'pcm';
  sampleRate: 48_000;
  bitDepth: 16 | 24;
  channels: 1 | 2;
}

/** One version of one sound, flattened: what a user picks and what a build copies. */
export interface SfxSound {
  /** Stable: never changes with the name, the description or the file. */
  assetId: string;
  /** New bytes get a new version. */
  version: number;
  name: string;
  description: string;
  category: string;
  tags: readonly string[];
  role: SfxRole;
  /** Storage key, relative to the library root. */
  file: string;
  sha256: string;
  bytes: number;
  audioFormat: SfxAudioFormat;
  durationSamples: number;
  /** Seconds. */
  duration: number;
  /** Null for a silent file. */
  peakDbfs: number | null;
  source: string;
  license: SfxLicense;
  attribution: string;
}

export interface SfxStorage {
  read(file: string): Promise<Uint8Array>;
}

export type SfxErrorCode =
  | 'SFX_CATALOG_INVALID'
  | 'SFX_METADATA_INVALID'
  | 'SFX_LICENSE_MISSING'
  | 'SFX_LICENSE_NOT_ALLOWED'
  | 'SFX_HASH_MISMATCH'
  | 'SFX_SIZE_MISMATCH'
  | 'SFX_FORMAT_MISMATCH'
  | WavError['code'];

export class SfxError extends Error {
  override readonly name = 'SfxError';
  constructor(readonly code: SfxErrorCode, message: string) {
    super(message);
  }
}

export interface SfxRejection {
  assetId: string;
  version: number | null;
  code: SfxErrorCode;
  message: string;
}

export interface SfxCatalog {
  libraryVersion: number;
  categories: readonly { id: string; name: string }[];
  /** Every version with complete metadata and an allowed license. Bytes are not yet checked. */
  sounds: readonly SfxSound[];
  rejected: readonly SfxRejection[];
}

const ID = /^[a-z][a-z0-9_-]{0,63}$/;
const ASSET_ID = /^[a-z][a-z0-9_-]{0,55}$/;
const FILE = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/;
const ROLES: readonly SfxRole[] = ['ambient', 'spot', 'loop', 'stinger'];
/** Licenses whose terms are fixed. `custom` must state its own and cite proof. */
const KNOWN: Record<Exclude<LicenseId, 'custom'>, { attributionRequired: boolean }> = {
  'cas-original': { attributionRequired: false },
  'cc0-1.0': { attributionRequired: false },
  'cc-by-4.0': { attributionRequired: true },
};

type Json = Record<string, unknown>;

function object(value: unknown, where: string, keys: readonly string[], code: SfxErrorCode): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new SfxError(code, `${where} must be an object`);
  const extra = Object.keys(value).find((k) => !keys.includes(k));
  if (extra) throw new SfxError(code, `${where} has unknown field "${extra}"`);
  return value as Json;
}

function need<T>(value: unknown, ok: (v: unknown) => boolean, message: string, code: SfxErrorCode = 'SFX_METADATA_INVALID'): T {
  if (!ok(value)) throw new SfxError(code, message);
  return value as T;
}

const filled = (v: unknown) => typeof v === 'string' && v.trim() !== '';
const whole = (v: unknown) => Number.isInteger(v) && (v as number) >= 1;
const matches = (pattern: RegExp) => (v: unknown) => typeof v === 'string' && pattern.test(v);

function license(value: unknown, visibility: string): SfxLicense {
  if (value === undefined) throw new SfxError('SFX_LICENSE_MISSING', 'No license information');
  const l = object(value, 'license', ['id', 'name', 'commercialUse', 'redistribution', 'attributionRequired', 'proof', 'url'], 'SFX_LICENSE_MISSING');
  for (const key of ['id', 'name', 'proof']) need(l[key], filled, `license.${key} is missing`, 'SFX_LICENSE_MISSING');
  for (const key of ['commercialUse', 'redistribution', 'attributionRequired']) {
    need(l[key], (v) => typeof v === 'boolean', `license.${key} must be stated`, 'SFX_LICENSE_MISSING');
  }
  const id = l['id'] as LicenseId;
  if (id !== 'custom' && !Object.hasOwn(KNOWN, id)) throw new SfxError('SFX_LICENSE_NOT_ALLOWED', `License "${id}" is not on the allowed list`);
  if (id !== 'custom' && l['attributionRequired'] !== KNOWN[id].attributionRequired) {
    throw new SfxError('SFX_LICENSE_NOT_ALLOWED', `attributionRequired does not match the terms of ${id}`);
  }
  if (l['commercialUse'] !== true) throw new SfxError('SFX_LICENSE_NOT_ALLOWED', 'The license does not allow commercial use');
  if (visibility === 'public' && l['redistribution'] !== true) {
    throw new SfxError('SFX_LICENSE_NOT_ALLOWED', 'The license does not allow redistributing the file; keep it in a private library');
  }
  // Both end up in one assets.json license string, which is limited to 500 characters.
  if ((l['name'] as string).length > 300 || (l['url'] !== undefined && (typeof l['url'] !== 'string' || l['url'].length > 190))) {
    throw new SfxError('SFX_METADATA_INVALID', 'license.name or license.url is too long');
  }
  return l as unknown as SfxLicense;
}

const ASSET_KEYS = ['assetId', 'name', 'description', 'category', 'tags', 'role', 'versions'];
const VERSION_KEYS = ['version', 'file', 'sha256', 'bytes', 'audioFormat', 'durationSamples', 'duration', 'peakDbfs', 'source', 'license', 'attribution'];

/**
 * A broken catalog throws; a broken entry is left out and listed in `rejected`.
 */
export function parseSfxCatalog(data: unknown): SfxCatalog {
  const bad = (message: string) => new SfxError('SFX_CATALOG_INVALID', message);
  const root = object(data, 'catalog', ['schemaVersion', 'libraryVersion', 'visibility', 'categories', 'assets'], 'SFX_CATALOG_INVALID');
  if (root['schemaVersion'] !== '1.0.0') throw bad('Unsupported catalog schemaVersion');
  const libraryVersion = need<number>(root['libraryVersion'], whole, 'libraryVersion must be 1 or more', 'SFX_CATALOG_INVALID');
  const visibility = need<string>(root['visibility'], (v) => v === 'public' || v === 'private', 'visibility must be public or private', 'SFX_CATALOG_INVALID');
  const { categories, assets } = root;
  if (!Array.isArray(categories) || !Array.isArray(assets)) throw bad('categories and assets must be arrays');
  const known = categories.map((c, i) => {
    const entry = object(c, `categories[${i}]`, ['id', 'name'], 'SFX_CATALOG_INVALID');
    return {
      id: need<string>(entry['id'], matches(ID), `categories[${i}].id is invalid`, 'SFX_CATALOG_INVALID'),
      name: need<string>(entry['name'], filled, `categories[${i}].name is missing`, 'SFX_CATALOG_INVALID'),
    };
  });

  const sounds: SfxSound[] = [];
  const rejected: SfxRejection[] = [];
  const ids = new Set<string>();
  const published = new Map<string, string>();
  assets.forEach((raw, i) => {
    const assetId = (raw as Json | null)?.['assetId'];
    // Identity problems make every reference ambiguous, so they fail the whole catalog.
    if (typeof assetId !== 'string' || !ASSET_ID.test(assetId)) throw bad(`assets[${i}].assetId is invalid`);
    if (ids.has(assetId)) throw bad(`Duplicate assetId "${assetId}"`);
    ids.add(assetId);
    const reject = (version: number | null, error: unknown) => {
      if (!(error instanceof SfxError)) throw error;
      rejected.push({ assetId, version, code: error.code, message: error.message });
    };
    try {
      const a = object(raw, assetId, ASSET_KEYS, 'SFX_METADATA_INVALID');
      const common = {
        assetId,
        name: need<string>(a['name'], filled, 'name is missing'),
        description: need<string>(a['description'], filled, 'description is missing'),
        category: need<string>(a['category'], (v) => known.some((c) => c.id === v), 'category is not listed in categories'),
        tags: need<string[]>(a['tags'], (v) => Array.isArray(v) && v.every(matches(ID)), 'tags must be a list of ids'),
        role: need<SfxRole>(a['role'], (v) => ROLES.includes(v as SfxRole), 'role must be ambient, spot, loop or stinger'),
      };
      const versions = need<unknown[]>(a['versions'], (v) => Array.isArray(v) && v.length > 0, 'versions is empty');
      const numbers = new Set<number>();
      for (const rawVersion of versions) {
        const number = (rawVersion as Json | null)?.['version'];
        if (!whole(number) || numbers.has(number as number)) throw bad(`${assetId}: version numbers must be unique whole numbers`);
        numbers.add(number as number);
        try {
          const v = object(rawVersion, `${assetId} v${number as number}`, VERSION_KEYS, 'SFX_METADATA_INVALID');
          const f = object(v['audioFormat'], 'audioFormat', ['container', 'encoding', 'sampleRate', 'bitDepth', 'channels'], 'SFX_METADATA_INVALID');
          need(f, () => f['container'] === 'wav' && f['encoding'] === 'pcm' && f['sampleRate'] === SAMPLE_RATE
            && (f['bitDepth'] === 16 || f['bitDepth'] === 24) && (f['channels'] === 1 || f['channels'] === 2), 'audioFormat is not allowed by Package 1.0');
          const terms = license(v['license'], visibility);
          const sound: SfxSound = {
            ...common,
            version: number as number,
            file: need<string>(v['file'], matches(FILE), 'file is not a safe relative path'),
            sha256: need<string>(v['sha256'], matches(/^[0-9a-f]{64}$/), 'sha256 is missing'),
            bytes: need<number>(v['bytes'], (n) => whole(n) && (n as number) <= MAX_WAV_BYTES, 'bytes is missing or over 120 MB'),
            audioFormat: f as unknown as SfxAudioFormat,
            durationSamples: need<number>(v['durationSamples'], whole, 'durationSamples is missing'),
            duration: need<number>(v['duration'], (n) => typeof n === 'number' && n > 0, 'duration is missing'),
            peakDbfs: need<number | null>(v['peakDbfs'], (n) => n === null || (typeof n === 'number' && n <= 0), 'peakDbfs is missing'),
            source: need<string>(v['source'], filled, 'source is missing'),
            license: terms,
            attribution: need<string>(v['attribution'], (s) => typeof s === 'string' && (!terms.attributionRequired || s.trim() !== ''), 'attribution is required by the license'),
          };
          const key = `${assetId}/${sound.file}`;
          if (published.has(key)) throw bad(`${assetId}: two versions share one file`);
          published.set(key, sound.sha256);
          sounds.push(sound);
        } catch (error) {
          if (error instanceof SfxError && error.code === 'SFX_CATALOG_INVALID') throw error;
          reject(number as number, error);
        }
      }
    } catch (error) {
      if (error instanceof SfxError && error.code === 'SFX_CATALOG_INVALID') throw error;
      reject(null, error);
    }
  });
  return { libraryVersion, categories: known, sounds, rejected };
}

/** Peak of the whole file in dBFS, two decimals; null if every sample is zero. */
function peakOf(source: WavSource): number | null {
  const left = new Float64Array(SAMPLE_RATE);
  const right = new Float64Array(SAMPLE_RATE);
  let peak = 0;
  for (let at = 0; at < source.length; at += SAMPLE_RATE) {
    const count = Math.min(SAMPLE_RATE, source.length - at);
    source.read(at, count, left, right, 0);
    for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
  }
  return peak === 0 ? null : Math.round(2000 * Math.log10(peak)) / 100;
}

export interface SfxFacts {
  sha256: string;
  bytes: number;
  audioFormat: SfxAudioFormat;
  durationSamples: number;
  duration: number;
  peakDbfs: number | null;
}

/** Everything a catalog entry states about a file, measured from its bytes. Nothing is converted. */
export async function inspectSfx(bytes: Uint8Array): Promise<SfxFacts> {
  let source: WavSource;
  try {
    source = parseWav(bytes);
  } catch (e) {
    if (!(e instanceof WavError)) throw e;
    throw new SfxError(e.code, e.message);
  }
  if (source.length === 0) throw new SfxError('ASSET_WAV_INVALID', 'The file has no audio samples');
  return {
    sha256: await sha256(bytes),
    bytes: bytes.byteLength,
    audioFormat: { container: 'wav', encoding: 'pcm', sampleRate: SAMPLE_RATE, bitDepth: source.bitsPerSample, channels: source.channels },
    durationSamples: source.length,
    duration: source.length / SAMPLE_RATE,
    peakDbfs: peakOf(source),
  };
}

/** Throws SfxError unless the bytes are exactly the file the entry describes. */
export async function verifySfx(sound: SfxSound, bytes: Uint8Array): Promise<void> {
  if (bytes.byteLength !== sound.bytes) throw new SfxError('SFX_SIZE_MISMATCH', `Declared ${sound.bytes} bytes, file has ${bytes.byteLength}`);
  const found = await inspectSfx(bytes);
  if (found.sha256 !== sound.sha256) throw new SfxError('SFX_HASH_MISMATCH', 'File content does not match the catalog hash');
  const { bitDepth, channels } = sound.audioFormat;
  if (found.audioFormat.bitDepth !== bitDepth || found.audioFormat.channels !== channels || found.durationSamples !== sound.durationSamples
    || Math.abs(found.duration - sound.duration) > 0.001 || found.peakDbfs !== sound.peakDbfs) {
    throw new SfxError('SFX_FORMAT_MISMATCH', 'Format, duration or peak differs from the catalog');
  }
}

export interface SfxFilter {
  /** Matches name, category and tags, ignoring case. */
  query?: string;
  category?: string;
  /** All of these. */
  tags?: readonly string[];
}

/** Newest version of each sound that passes the filter, ordered by name. */
export function searchSfx(sounds: readonly SfxSound[], { query = '', category = '', tags = [] }: SfxFilter = {}): SfxSound[] {
  const latest = new Map<string, SfxSound>();
  for (const s of sounds) if ((latest.get(s.assetId)?.version ?? 0) < s.version) latest.set(s.assetId, s);
  const needle = query.trim().toLowerCase();
  return [...latest.values()]
    .filter((s) => (!category || s.category === category)
      && tags.every((t) => s.tags.includes(t))
      && (!needle || [s.name, s.category, ...s.tags].some((text) => text.toLowerCase().includes(needle))))
    .sort((a, b) => a.name.localeCompare(b.name, 'en') || (a.assetId < b.assetId ? -1 : 1));
}
