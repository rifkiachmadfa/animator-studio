import { afterEach, describe, expect, it, vi } from 'vitest';
import { ease, evaluate, loadPackage, PackageLoadError, type ElementState, type RenderState } from '../src/index.js';
import { makeFiles, type Documents } from './fixture.js';

const A = 'actor-scene-001';
const camera = { camera: true };
const element = { elementId: A };
const part = (partId: string) => ({ elementId: A, partId });

let serial = 0;
const id = () => `cue-${String(++serial).padStart(3, '0')}`;
const tween = (target: object, property: string, startFrame: number, durationFrames: number, to: number, easing = 'linear') =>
  ({ id: id(), type: 'tween', target, property, startFrame, durationFrames, to, easing });
const set = (target: object, property: string, startFrame: number, to: unknown) => ({ id: id(), type: 'set', target, property, startFrame, to });
const pose = (name: string, startFrame: number, durationFrames: number, target: object = element) =>
  ({ id: id(), type: 'pose', target, pose: name, startFrame, durationFrames, easing: 'linear' });
const expression = (name: string, startFrame: number) => ({ id: id(), type: 'expression', target: element, expression: name, startFrame });

/** scene-001 lasts 60 frames. */
const load = (cues: object[], edit?: (d: Documents) => void) =>
  loadPackage(makeFiles((d) => { d.scenes[0].cues = cues; edit?.(d); }));

async function at(cues: object[], edit?: (d: Documents) => void) {
  const pkg = await load(cues, edit);
  return (frame: number) => evaluate(pkg.scene('scene-001'), pkg.characters, frame);
}

const actor = (s: RenderState, elementId = A): Extract<ElementState, { type: 'character' }> => {
  const found = s.planes.flatMap((p) => p.elements).find((e) => e.id === elementId);
  if (found?.type !== 'character') throw new Error('not a character');
  return found;
};
const partOf = (s: RenderState, partId: string, elementId = A) => actor(s, elementId).parts.find((p) => p.id === partId)!;

const errorCodes = async (cues: object[]) => {
  const error = await load(cues).then(() => null, (e: unknown) => e);
  if (error === null) return [];
  expect(error).toBeInstanceOf(PackageLoadError);
  return (error as PackageLoadError).issues.map((i) => i.code);
};

afterEach(() => { vi.restoreAllMocks(); });

describe('easing (spec 10.5)', () => {
  it.each([
    ['linear', 0.25], ['quad-in', 0.0625], ['quad-out', 0.4375], ['quad-in-out', 0.125],
    ['cubic-in', 0.015625], ['cubic-out', 0.578125], ['cubic-in-out', 0.0625], ['sine-in-out', (1 - Math.SQRT1_2) / 2],
  ] as const)('%s', (name, quarter) => {
    expect(ease(name, 0)).toBeCloseTo(0, 12);
    expect(ease(name, 0.25)).toBeCloseTo(quarter, 12);
    expect(ease(name, 1)).toBeCloseTo(1, 12);
    let previous = 0;
    for (let i = 0; i <= 100; i++) {
      const v = ease(name, i / 100);
      expect(v).toBeGreaterThanOrEqual(previous - 1e-12);
      expect(v).toBeLessThanOrEqual(1 + 1e-12);
      previous = v;
    }
  });
});

describe('tween and set', () => {
  it('matches the example in spec 10.4', async () => {
    const state = await at([tween(camera, 'x', 10, 10, 100), tween(camera, 'x', 20, 10, 50)], (d) => { d.scenes[0].camera.x = 0; });
    expect([9, 10, 15, 20, 25, 30].map((f) => state(f).camera.x)).toEqual([0, 0, 50, 100, 75, 50]);
    expect(state(59).camera.x).toBe(50);
  });

  it('applies easing between the previous value and the target', async () => {
    const state = await at([tween(element, 'y', 0, 4, 1100, 'quad-in')]);
    expect(actor(state(1)).y).toBeCloseTo(1500 - 400 / 16, 9);
    expect(actor(state(4)).y).toBe(1100);
  });

  it('holds a set value and starts the next tween from it', async () => {
    const state = await at([set(element, 'x', 5, 100), tween(element, 'x', 6, 10, 200)]);
    expect([4, 5, 6, 11, 16].map((f) => actor(state(f)).x)).toEqual([300, 100, 100, 150, 200]);
  });

  it('shows a one-frame tween start, then its target', async () => {
    const state = await at([tween(camera, 'zoom', 3, 1, 2)]);
    expect([state(3).camera.zoom, state(4).camera.zoom]).toEqual([1, 2]);
  });

  it('never reaches the target of a tween ending at the scene end, and warns', async () => {
    const pkg = await load([tween(camera, 'x', 50, 10, 640)]);
    expect(pkg.warnings.map((w) => w.code)).toContain('TIMING_ENDPOINT_NOT_SHOWN');
    expect(evaluate(pkg.scene('scene-001'), pkg.characters, 59).camera.x).toBeCloseTo(630, 9);
  });

  it('drives plane, visibility and part channels with their defaults', async () => {
    const state = await at([
      tween({ planeId: 'stage' }, 'opacity', 0, 10, 0), tween({ planeId: 'stage' }, 'blur', 0, 10, 20),
      set(element, 'visible', 5, false), tween(part('head'), 'opacity', 0, 10, 0),
    ]);
    const s = state(5);
    expect([s.planes[0]!.opacity, s.planes[0]!.blur, actor(s).visible, partOf(s, 'head').opacity]).toEqual([0.5, 10, false, 0.5]);
    expect(actor(state(4)).visible).toBe(true);
    expect([actor(s).anchorX, actor(s).anchorY, actor(s).width, actor(s).height]).toEqual([0.5, 1, 200, 400]);
  });
});

describe('pose and expression', () => {
  it('tweens the pose domain (TEST_PLAN C2) and only that domain', async () => {
    const state = await at([pose('wave', 0, 10), tween(part('head'), 'rotation', 0, 10, 30)]);
    expect(partOf(state(5), 'arm').rotation).toBe(-60);
    expect(partOf(state(10), 'arm').rotation).toBe(-120);
    expect(partOf(state(10), 'head').rotation).toBe(30);
  });

  it('returns omitted domain values to rest', async () => {
    const state = await at([pose('neutral', 10, 10)], (d) => { d.scenes[0].planes[0].elements[0].pose = 'wave'; });
    expect([0, 15, 20].map((f) => partOf(state(f), 'arm').rotation)).toEqual([-120, -60, 0]);
  });

  it('changes and restores expression variants (C7), leaving other parts alone (C9)', async () => {
    const state = await at([set(part('hand'), 'variant', 0, 'fist'), expression('scared', 10), expression('calm', 20)]);
    const variants = (f: number) => ['mouth', 'eyes', 'hand'].map((p) => partOf(state(f), p).variant);
    expect(variants(9)).toEqual(['normal', 'normal', 'fist']);
    expect(variants(10)).toEqual(['open', 'wide', 'fist']);
    expect(variants(20)).toEqual(['normal', 'normal', 'fist']);
    expect(partOf(state(10), 'mouth').assetId).toBe('mouth-open');
  });

  it('uses default variants without cues (C6), in draw order (C5)', async () => {
    const parts = actor((await at([]))(0)).parts;
    expect(parts.map((p) => p.id)).toEqual(['arm', 'hand', 'torso', 'head', 'mouth', 'eyes']);
    expect(parts.map((p) => p.variant)).toEqual(['base', 'open', 'base', 'base', 'normal', 'normal']);
  });

  it('keeps two instances of one character independent (C4)', async () => {
    const state = await at([pose('wave', 0, 10)], (d) => {
      d.scenes[0].planes[0].elements.push({ id: 'other', type: 'character', characterId: 'test-mannequin', x: 800, y: 1500, scaleX: -1 });
    });
    expect(partOf(state(10), 'arm', 'other').rotation).toBe(0);
    expect(actor(state(10), 'other').scaleX).toBe(-1);
  });

  it('treats IDs that match Object.prototype members as ordinary names', async () => {
    const state = await at([pose('wave', 0, 10)], (d) => {
      d.character.parts.find((p: { id: string }) => p.id === 'hand').id = 'constructor';
    });
    expect(partOf(state(5), 'constructor')).toMatchObject({ x: 0, rotation: 0, variant: 'open' });
  });
});

describe('cue conflicts (spec 10.2)', () => {
  const conflict = ['TIMING_CUE_CONFLICT'];
  it.each<[string, () => object[], string[]]>([
    ['overlapping tweens', () => [tween(camera, 'x', 0, 10, 1), tween(camera, 'x', 9, 5, 2)], conflict],
    ['touching tweens', () => [tween(camera, 'x', 0, 10, 1), tween(camera, 'x', 10, 5, 2)], []],
    ['set inside a tween', () => [tween(element, 'x', 0, 10, 1), set(element, 'x', 5, 2)], conflict],
    ['two sets on one frame', () => [set(element, 'x', 5, 1), set(element, 'x', 5, 2)], conflict],
    ['different channels', () => [tween(camera, 'x', 0, 10, 1), tween(camera, 'y', 0, 10, 1)], []],
    ['C8 pose and expression', () => [pose('wave', 0, 10), expression('scared', 0)], []],
    ['C10 pose and head tween', () => [pose('wave', 0, 10), tween(part('head'), 'rotation', 0, 10, 5)], []],
    ['C11 pose and arm tween', () => [pose('wave', 0, 10), tween(part('arm'), 'rotation', 5, 10, 5)], conflict],
    ['C12 expression and set', () => [expression('scared', 3), set(part('mouth'), 'variant', 3, 'open')], conflict],
    ['C13 overlapping poses', () => [pose('wave', 0, 10), pose('neutral', 5, 10)], conflict],
    ['C13 touching poses', () => [pose('wave', 0, 10), pose('neutral', 10, 10)], []],
  ])('%s', async (_name, cues, expected) => {
    expect(await errorCodes(cues())).toEqual(expected);
  });

  it('reports the same conflict for any cue order (C14)', async () => {
    const cues = [pose('wave', 0, 10), pose('neutral', 5, 10)];
    const messages = async (list: object[]) =>
      load(list).then(() => [], (e: PackageLoadError) => e.issues.map((i) => i.message));
    expect(await messages([...cues].reverse())).toEqual(await messages(cues));
  });
});

describe('frames and determinism', () => {
  const cues = () => [
    tween(camera, 'zoom', 0, 40, 2, 'sine-in-out'), tween(element, 'x', 5, 20, 700, 'cubic-in-out'),
    pose('wave', 10, 10), expression('scared', 15), pose('neutral', 30, 10),
  ];
  const frames = Array.from({ length: 60 }, (_, f) => f);

  it('gives identical states forward, backward, shuffled and from a fresh load', async () => {
    const list = cues();
    const state = await at(list);
    const fresh = await at([...list].reverse());
    const forward = frames.map(state);
    expect([...frames].reverse().map(state).reverse()).toEqual(forward);
    for (const f of frames.map((i) => (i * 37) % 60)) {
      expect(state(f)).toEqual(forward[f]);
      expect(fresh(f)).toEqual(forward[f]);
    }
  });

  it('does not read a clock or random source', async () => {
    const state = await at(cues());
    const fail = () => { throw new Error('nondeterministic source'); };
    vi.spyOn(Date, 'now').mockImplementation(fail);
    vi.spyOn(performance, 'now').mockImplementation(fail);
    vi.spyOn(Math, 'random').mockImplementation(fail);
    expect(() => frames.forEach(state)).not.toThrow();
  });

  it('is unaffected when a caller mutates a returned state', async () => {
    const state = await at(cues());
    const first = state(12);
    const copy = structuredClone(first);
    first.camera.x = -1;
    actor(first).parts.length = 0;
    expect(state(12)).toEqual(copy);
  });

  it.each([-1, 60, 1.5, Number.NaN, Infinity])('rejects frame %s', async (frame) => {
    const state = await at([]);
    expect(() => state(frame)).toThrow(expect.objectContaining({ code: 'FRAME_OUT_OF_RANGE' }));
  });
});

describe('captions and fades', () => {
  it('lists captions only inside their half-open interval', async () => {
    const state = await at([], (d) => {
      const path = 'fonts/test.woff2';
      // Bytes are not a real font: media signatures are not checked yet.
      d.media[path] = 'x';
      d.assetIndex.assets.push({ id: 'font', type: 'font', path, bytes: 1, sha256: '2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881' });
      d.scenes[0].captions = [{ id: 'c1', startFrame: 10, durationFrames: 5, text: 'Halo', fontAssetId: 'font', fontSize: 48, color: '#ffffff', y: 1400 }];
    });
    expect([9, 10, 14, 15].map((f) => state(f).captions.length)).toEqual([0, 1, 1, 0]);
  });

  it('computes fade-in and fade-out alpha (spec section 4)', async () => {
    const state = await at([], (d) => { d.manifest.scenes[0].transitionOut = { type: 'fade', durationFrames: 4 }; });
    expect([0, 1, 4, 5, 55, 56, 59].map((f) => state(f).fadeAlpha)).toEqual([1, 0.8, expect.closeTo(0.2, 12), 0, 0, 0.25, 1]);
  });

  it('is black on the only frame of a one-frame fade', async () => {
    const state = await at([], (d) => { d.manifest.scenes[0].transitionIn = { type: 'fade', durationFrames: 1 }; });
    expect([state(0).fadeAlpha, state(1).fadeAlpha]).toEqual([1, 0]);
  });
});
