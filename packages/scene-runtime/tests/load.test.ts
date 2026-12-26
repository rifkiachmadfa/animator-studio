import { describe, expect, it } from 'vitest';
import { loadPackage, PackageLoadError, RuntimeError } from '../src/index.js';
import { makeDocuments, makeFiles, type Documents } from './fixture.js';

async function codes(files: Map<string, Uint8Array>): Promise<string[]> {
  const error = await loadPackage(files).then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(PackageLoadError);
  return (error as PackageLoadError).issues.map((i) => i.code);
}
const invalid = (edit: (d: Documents) => void) => codes(makeFiles(edit));
const cue = (d: Documents, value: object) => d.scenes[0].cues.push({ id: 'extra', startFrame: 0, ...value });

describe('loading a valid package', () => {
  it('builds the runtime model', async () => {
    const pkg = await loadPackage(makeFiles());
    expect(pkg.fps).toBe(30);
    expect(pkg.totalFrames).toBe(90);
    expect(pkg.scenes.map((s) => [s.id, s.startFrame, s.durationFrames])).toEqual([['scene-001', 0, 60], ['scene-002', 60, 30]]);
    expect(pkg.scene('scene-001').transitionIn).toEqual({ type: 'fade', durationFrames: 5 });
    expect(pkg.scene('scene-002').transitionIn).toEqual({ type: 'cut' });
    expect(pkg.scene('scene-001').elements.get('actor-scene-001')?.element.type).toBe('character');
    expect(pkg.warnings).toEqual([]);
  });

  it('orders character parts for painting (TEST_PLAN C5) and for transforms', async () => {
    const character = (await loadPackage(makeFiles())).character('test-mannequin');
    expect(character.drawOrder.map((p) => p.id)).toEqual(['arm', 'hand', 'torso', 'head', 'mouth', 'eyes']);
    const order = character.hierarchyOrder.map((p) => p.id);
    expect(order).toHaveLength(6);
    for (const part of character.hierarchyOrder) {
      if (part.parentId) expect(order.indexOf(part.parentId)).toBeLessThan(order.indexOf(part.id));
    }
  });

  it('is immutable and independent from the caller buffers', async () => {
    const files = makeFiles();
    const pending = loadPackage(files);
    files.get('characters/test-mannequin/parts/torso-base.svg')!.fill(0);
    files.clear();
    const pkg = await pending;
    expect(new TextDecoder().decode(pkg.assets.resolve('torso-base').bytes)).toContain('<svg');
    expect(Object.isFrozen(pkg.scenes[0]!.data.camera)).toBe(true);
  });

  it('reports unused assets as warnings', async () => {
    const pkg = await loadPackage(makeFiles((d) => { d.scenes.forEach((s) => { s.planes[0].elements = []; s.cues = []; }); }));
    expect(pkg.warnings.map((w) => w.code)).toContain('REF_UNUSED_CHARACTER');
  });

  it('throws typed errors for unknown ids', async () => {
    const pkg = await loadPackage(makeFiles());
    expect(() => pkg.scene('nope')).toThrow(RuntimeError);
    expect(() => pkg.character('constructor')).toThrow(/Unknown character/);
  });
});

describe('asset resolution', () => {
  it('returns type, MIME type and a private copy of the bytes', async () => {
    const pkg = await loadPackage(makeFiles());
    expect(pkg.assets.ids).toHaveLength(makeDocuments().assetIndex.assets.length);
    const first = pkg.assets.resolve('head-base', 'svg', 'image');
    expect([first.type, first.mimeType]).toEqual(['svg', 'image/svg+xml']);
    first.bytes.fill(0);
    expect(pkg.assets.resolve('head-base').bytes[0]).toBe('<'.charCodeAt(0));
  });

  it('rejects unknown ids and wrong types', async () => {
    const { assets } = await loadPackage(makeFiles());
    expect(assets.has('toString')).toBe(false);
    expect(() => assets.resolve('missing')).toThrow(expect.objectContaining({ code: 'ASSET_NOT_FOUND' }));
    expect(() => assets.resolve('head-base', 'audio')).toThrow(expect.objectContaining({ code: 'ASSET_TYPE' }));
  });

  it('rejects size and hash mismatches and missing files', async () => {
    expect(await invalid((d) => { d.assetIndex.assets[0].bytes += 1; })).toContain('ASSET_SIZE_MISMATCH');
    expect(await invalid((d) => { d.assetIndex.assets[0].sha256 = '0'.repeat(64); })).toContain('ASSET_HASH_MISMATCH');
    expect(await invalid((d) => { delete d.media[d.assetIndex.assets[0].path]; })).toContain('REF_FILE_MISSING');
  });
});

describe('rejected packages', () => {
  it.each<[string, (d: Documents) => void]>([
    ['VERSION_UNSUPPORTED', (d) => { d.manifest.schemaVersion = '1.1.0'; }],
    ['SCHEMA_INVALID', (d) => { d.manifest.extra = true; }],
    ['SCHEMA_INVALID', (d) => { d.scenes[0].backgroundColor = '#00000080'; }],
    ['SCHEMA_INVALID', (d) => { cue(d, { type: 'set', target: { camera: true }, property: 'rotation', to: 1 }); }],
    ['REF_UNREFERENCED_FILE', (d) => { d.manifest.scenes.pop(); }],
    ['ASSET_UNLISTED', (d) => { d.media['props/extra.svg'] = '<svg/>'; }],
    ['REF_ID_MISMATCH', (d) => { d.scenes[0].id = 'other'; }],
    ['REF_PART_CYCLE', (d) => { d.character.parts[0].parentId = 'head'; }],
    ['REF_PART_ROOT', (d) => { d.character.parts[1].parentId = null; }],
    ['REF_DRAW_ORDER', (d) => { d.character.parts[1].drawOrder = 10; }],
    ['REF_POSE_MISSING', (d) => { d.scenes[0].cues[0].pose = 'constructor'; }],
    ['REF_VARIANT_MISSING', (d) => { cue(d, { type: 'set', target: { elementId: 'actor-scene-001', partId: 'hand' }, property: 'variant', to: 'nope' }); }],
    ['REF_ELEMENT_MISSING', (d) => { cue(d, { type: 'set', target: { elementId: 'ghost' }, property: 'x', to: 0 }); }],
    ['TIMING_OUT_OF_RANGE', (d) => { d.scenes[0].cues[0].durationFrames = 61; }],
    ['TIMING_TRANSITION', (d) => { d.manifest.scenes[0].transitionIn.durationFrames = 61; }],
    ['TIMING_FPS_MISMATCH', (d) => { d.profile.fps = 24; }],
    ['SCHEMA_PROFILE_ASPECT', (d) => { d.profile.width = 1000; }],
  ])('%s', async (code, edit) => {
    expect(await invalid(edit)).toContain(code);
  });

  it('rejects strict-JSON violations and unsafe paths', async () => {
    const enc = new TextEncoder();
    const raw = async (text: string) => codes(makeFiles().set('manifest.json', enc.encode(text)));
    expect(await raw('{"a":1,"a":2}')).toEqual(['SCHEMA_JSON_DUPLICATE_KEY']);
    expect(await raw('\ufeff{}')).toEqual(['SCHEMA_JSON_BOM']);
    expect(await raw('{"a":1e999}')).toEqual(['SCHEMA_JSON_NUMBER']);
    expect(await raw('['.repeat(33) + ']'.repeat(33))).toEqual(['LIMIT_JSON_DEPTH']);
    expect(await raw('{')).toEqual(['SCHEMA_JSON_PARSE']);
    expect(await codes(makeFiles().set('../evil.svg', enc.encode('<svg/>')))).toContain('PATH_INVALID');
    expect(await codes(new Map())).toEqual(['REF_FILE_MISSING']);
  });
});
