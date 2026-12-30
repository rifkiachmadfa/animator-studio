import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSfxCatalog, searchSfx, SfxError, verifySfx } from '../src/index.js';

const LIBRARY = new URL('../../../production/sfx-library/', import.meta.url);
const data = JSON.parse(readFileSync(new URL('catalog.json', LIBRARY), 'utf8')) as { assets: { versions: Record<string, unknown>[] }[] };
const catalog = parseSfxCatalog(data);
const bytesOf = (file: string) => new Uint8Array(readFileSync(new URL(file, LIBRARY)));
const code = (expected: string) => expect.objectContaining({ code: expected });

/** The catalog with its first version changed. */
function withFirst(change: (version: Record<string, unknown>) => void) {
  const copy = structuredClone(data);
  change(copy.assets[0]!.versions[0]!);
  return parseSfxCatalog(copy);
}

describe('repository SFX catalog', () => {
  it('has no rejected entry', () => {
    expect(catalog.rejected).toEqual([]);
    expect(catalog.sounds.length).toBeGreaterThan(0);
  });

  it('describes every file exactly', async () => {
    for (const sound of catalog.sounds) await verifySfx(sound, bytesOf(sound.file));
  });

  it('refuses changed bytes', async () => {
    const sound = catalog.sounds[0]!;
    const bytes = bytesOf(sound.file);
    await expect(verifySfx(sound, bytes.subarray(1))).rejects.toEqual(code('SFX_SIZE_MISMATCH'));
    bytes[bytes.length - 1]! ^= 1;
    await expect(verifySfx(sound, bytes)).rejects.toEqual(code('SFX_HASH_MISMATCH'));
  });

  it('leaves out entries without an allowed license', () => {
    expect(withFirst((v) => { delete v['license']; }).rejected).toEqual([code('SFX_LICENSE_MISSING')]);
    expect(withFirst((v) => { (v['license'] as Record<string, unknown>)['commercialUse'] = false; }).rejected)
      .toEqual([code('SFX_LICENSE_NOT_ALLOWED')]);
  });

  it('refuses a broken catalog and unsafe file paths', () => {
    expect(() => parseSfxCatalog({})).toThrow(SfxError);
    expect(withFirst((v) => { v['file'] = '../outside.wav'; }).rejected).toEqual([code('SFX_METADATA_INVALID')]);
  });

  it('searches by name, category and tag', () => {
    const [first] = searchSfx(catalog.sounds);
    expect(searchSfx(catalog.sounds, { query: first!.name.toUpperCase() })).toContainEqual(first);
    expect(searchSfx(catalog.sounds, { query: 'no such sound' })).toEqual([]);
  });
});
