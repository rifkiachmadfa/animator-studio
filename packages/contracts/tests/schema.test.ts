import { describe, expect, it } from 'vitest';
import { scene } from '../src/generated/validators.js';
import { parseStrictJson } from '../src/index.js';

const base = { schemaVersion: '1.0.0', id: 's', durationFrames: 10, backgroundColor: '#000000', camera: { x: 0, y: 0, zoom: 1 }, planes: [], captions: [], audio: [] };
const accepts = (cue: object) => scene({ ...base, cues: [{ id: 'c', startFrame: 0, ...cue }] });
const tween = { type: 'tween', durationFrames: 2, easing: 'linear' };

describe('cue schema (PACKAGE_SPEC section 10)', () => {
  it('accepts allowed target and property pairs', () => {
    expect(accepts({ ...tween, target: { camera: true }, property: 'zoom', to: 2 })).toBe(true);
    expect(accepts({ ...tween, target: { planeId: 'p' }, property: 'blur', to: 4 })).toBe(true);
    expect(accepts({ type: 'set', target: { elementId: 'e' }, property: 'visible', to: false })).toBe(true);
    expect(accepts({ type: 'set', target: { elementId: 'e', partId: 'p' }, property: 'variant', to: 'open' })).toBe(true);
  });
  it('rejects disallowed pairs, ranges and easings', () => {
    expect(accepts({ ...tween, target: { elementId: 'e' }, property: 'visible', to: true })).toBe(false);
    expect(accepts({ ...tween, target: { camera: true }, property: 'zoom', to: 5 })).toBe(false);
    expect(accepts({ ...tween, target: { planeId: 'p' }, property: 'x', to: 1 })).toBe(false);
    expect(accepts({ ...tween, easing: 'bounce', target: { camera: true }, property: 'x', to: 1 })).toBe(false);
  });
});

describe('parseStrictJson', () => {
  const parse = (s: string) => parseStrictJson(new TextEncoder().encode(s));
  it('allows equal keys in separate objects and key-like string values', () => {
    expect(parse('[{"a":"a"},{"a":"{\\"a\\":1,"}]')).toHaveLength(2);
  });
  it('detects duplicate keys written with escapes', () => {
    expect(() => parse('{"a":1,"\\u0061":2}')).toThrow(/Duplicate/);
  });
});
