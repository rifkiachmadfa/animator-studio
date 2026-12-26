import { describe, expect, it } from 'vitest';
import { apply, cameraMatrix, evaluate, loadPackage, partTransforms, type ElementState } from '../src/index.js';
import { cssPaint } from '../src/renderer/paint.js';
import { makeFiles, type Documents } from './fixture.js';

/** Element A at (300,1500) and B at (800,1500), mirrored (TEST_PLAN character fixture). */
const twoActors = (d: Documents) => {
  const scene = d.scenes[0];
  const a = scene.planes[0].elements[0];
  scene.planes[0].elements.push({ ...a, id: 'actor-b', x: 800, scaleX: -1 });
};

async function actors(edit?: (d: Documents) => void) {
  const pkg = await loadPackage(makeFiles((d) => { twoActors(d); edit?.(d); }));
  return (frame: number, id = 'actor-scene-001') => {
    const state = evaluate(pkg.scene('scene-001'), pkg.characters, frame);
    return state.planes[0]!.elements.find((e) => e.id === id) as Extract<ElementState, { type: 'character' }>;
  };
}

function pivot(element: Extract<ElementState, { type: 'character' }>, partId: string) {
  const part = element.parts.find((p) => p.id === partId)!;
  const p = apply(partTransforms(element).get(partId)!.matrix, part.pivot);
  return [Number(p.x.toFixed(3)), Number(p.y.toFixed(3))];
}

describe('character transforms', () => {
  it('places pivots at rest (C1) and mirrors around the anchor (C3)', async () => {
    const at = await actors((d) => { d.scenes[0].cues = []; });
    expect(['torso', 'head', 'arm', 'hand'].map((p) => pivot(at(0), p))).toEqual([[300, 1350], [300, 1250], [340, 1270], [340, 1360]]);
    expect(pivot(at(0, 'actor-b'), 'hand')).toEqual([760, 1360]);
  });

  it('carries the hand with the arm (C2)', async () => {
    const at = await actors();
    expect(at(5).parts.find((p) => p.id === 'arm')!.rotation).toBe(-60);
    expect(pivot(at(10), 'hand')).toEqual([417.942, 1225]);
  });

  it('multiplies opacity down the hierarchy only', async () => {
    const at = await actors((d) => {
      d.scenes[0].cues = [['torso', 0.5], ['arm', 0.5], ['hand', 0.8]].map(([partId, to], i) => (
        { id: `o${i}`, type: 'set', target: { elementId: 'actor-scene-001', partId }, property: 'opacity', startFrame: 0, to }));
    });
    const transforms = partTransforms(at(0));
    expect(['torso', 'head', 'arm', 'hand'].map((p) => transforms.get(p)!.opacity)).toEqual([0.5, 0.5, 0.25, 0.2]);
  });
});

describe('camera and parallax (spec section 8)', () => {
  const stage = { width: 1080, height: 1920 };
  it('is the identity for a neutral camera at any parallax', () => {
    for (const p of [0, 0.5, 1, 2]) expect(cameraMatrix({ x: 540, y: 960, zoom: 1 }, p, stage)).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it.each([
    [0, { x: 540, y: 960 }],
    [0.5, { x: 340, y: 960 }],
    [1, { x: -260, y: 960 }],
    [2, { x: -5860, y: 960 }],
  ])('parallax %s with a panned, zoomed camera', (p, expected) => {
    // screen = C + zoom^p * (point - C - p * (camera - C))
    const got = apply(cameraMatrix({ x: 740, y: 960, zoom: 4 }, p, stage), { x: 540, y: 960 });
    expect(got.x).toBeCloseTo(expected.x, 9);
    expect(got.y).toBeCloseTo(expected.y, 9);
  });
});

describe('fill paint', () => {
  const stops = [{ offset: 0, color: '#FF0000' }, { offset: 1, color: '#0000FF00' }];

  it('puts linear stops on the CSS gradient line', () => {
    expect(cssPaint({ type: 'linear', from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, stops }, 200, 100).image)
      .toBe('linear-gradient(90deg, #FF0000 0px, #0000FF00 200px)');
    expect(cssPaint({ type: 'linear', from: { x: 0, y: 0.25 }, to: { x: 0, y: 0.75 }, stops }, 200, 100).image)
      .toBe('linear-gradient(180deg, #FF0000 25px, #0000FF00 75px)');
  });

  it('sizes radial gradients in box pixels', () => {
    expect(cssPaint({ type: 'radial', center: { x: 0.5, y: 0.5 }, radiusX: 0.5, radiusY: 0.25, stops }, 200, 100).image)
      .toBe('radial-gradient(ellipse 100px 25px at 100px 50px, #FF0000 0%, #0000FF00 100%)');
  });
});
