import type { Asset, AssetType, Issue } from '@cas/contracts';
import { RuntimeError } from './errors.js';

export interface ResolvedAsset {
  readonly id: string;
  readonly type: AssetType;
  readonly path: string;
  readonly mimeType: string;
  /** A private copy: changing it does not affect the package. */
  readonly bytes: Uint8Array<ArrayBuffer>;
}

export interface AssetResolver {
  readonly ids: readonly string[];
  has(id: string): boolean;
  /** Throws RuntimeError if the asset is unknown or not of an expected type. */
  resolve(id: string, ...expected: AssetType[]): ResolvedAsset;
}

function mimeType(asset: Asset): string {
  switch (asset.type) {
    case 'svg': return 'image/svg+xml';
    case 'image': return asset.path.endsWith('.webp') ? 'image/webp' : 'image/png';
    case 'audio': return 'audio/wav';
    case 'font': return 'font/woff2';
  }
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Copies each listed file and checks its declared size and hash. */
export async function createAssetResolver(
  assets: readonly Asset[],
  files: ReadonlyMap<string, Uint8Array>,
  indexFile: string,
): Promise<{ resolver: AssetResolver; errors: Issue[] }> {
  const errors: Issue[] = [];
  const store = new Map<string, { asset: Asset; bytes: Uint8Array<ArrayBuffer> }>();
  for (const [i, asset] of assets.entries()) {
    const fail = (code: string, field: string, message: string) =>
      errors.push({ code, severity: 'error', file: indexFile, pointer: `/assets/${i}/${field}`, message });
    const source = files.get(asset.path);
    if (!source) {
      fail('REF_FILE_MISSING', 'path', `Missing file "${asset.path}"`);
      continue;
    }
    const bytes = new Uint8Array(source);
    if (bytes.byteLength !== asset.bytes) fail('ASSET_SIZE_MISMATCH', 'bytes', `Declared ${asset.bytes} bytes, file has ${bytes.byteLength}`);
    else if ((await sha256(bytes)) !== asset.sha256) fail('ASSET_HASH_MISMATCH', 'sha256', 'File content does not match the declared hash');
    else store.set(asset.id, { asset, bytes });
  }

  const resolver: AssetResolver = Object.freeze({
    ids: Object.freeze([...store.keys()]),
    has: (id: string) => store.has(id),
    resolve(id: string, ...expected: AssetType[]): ResolvedAsset {
      const entry = store.get(id);
      if (!entry) throw new RuntimeError('ASSET_NOT_FOUND', `Unknown asset "${id}"`);
      const { asset, bytes } = entry;
      if (expected.length > 0 && !expected.includes(asset.type)) {
        throw new RuntimeError('ASSET_TYPE', `Asset "${id}" is ${asset.type}, expected ${expected.join(' or ')}`);
      }
      return Object.freeze({ id, type: asset.type, path: asset.path, mimeType: mimeType(asset), bytes: new Uint8Array(bytes) });
    },
  });
  return { resolver, errors };
}
