/**
 * Behaviour that ADR-005 relies on: a scene made longer in the package data holds its last frame,
 * and a fade-out moves to the new end. Uses the unchanged evaluator and validator on the sample.
 * The authoring step that lengthens scenes does not exist yet (phase A4).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDocuments } from '@cas/contracts';
import { describe, expect, it } from 'vitest';
import { evaluate, loadPackage, type RuntimePackage } from '../src/index.js';

const ROOT = fileURLToPath(new URL('../../../cas-first-horror/', import.meta.url));
const ADDED = 90;

function sample(): Map<string, Uint8Array> {
  const entries = readdirSync(ROOT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
  return new Map(entries.map((e) => {
    const path = join(e.parentPath, e.name);
    return [relative(ROOT, path).split(sep).join('/'), new Uint8Array(readFileSync(path))];
  }));
}

function edit(files: Map<string, Uint8Array>, path: string, change: (doc: any) => void): void {
  const doc = JSON.parse(new TextDecoder().decode(files.get(path)));
  change(doc);
  files.set(path, new TextEncoder().encode(JSON.stringify(doc)));
}

function lengthened(sceneId: string): Map<string, Uint8Array> {
  const files = sample();
  edit(files, `scenes/${sceneId}.json`, (scene) => { scene.durationFrames += ADDED; });
  return files;
}

/** The picture of a local frame without frame number and fade layer. */
function content(pkg: RuntimePackage, sceneId: string, frame: number): string {
  const { frame: _frame, fadeAlpha: _fade, ...rest } = evaluate(pkg.scene(sceneId), pkg.characters, frame);
  return JSON.stringify(rest);
}
const alpha = (pkg: RuntimePackage, sceneId: string, frame: number) => evaluate(pkg.scene(sceneId), pkg.characters, frame).fadeAlpha;
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

describe('lengthened scene without fade-out (TEST_PLAN E1)', () => {
  it.each(['scene-001', 'scene-002'])('%s keeps its frames and then holds the last one', async (id) => {
    const base = await loadPackage(sample());
    const long = await loadPackage(lengthened(id));
    const D = base.scene(id).durationFrames;
    expect(long.scene(id).durationFrames).toBe(D + ADDED);
    for (const f of range(0, D)) {
      expect(content(long, id, f)).toBe(content(base, id, f));
      expect(alpha(long, id, f)).toBe(alpha(base, id, f));
    }
    for (const f of range(D, D + ADDED)) {
      expect(content(long, id, f)).toBe(content(base, id, D - 1));
      expect(alpha(long, id, f)).toBe(0);
    }
  });
});

describe('lengthened scene with fade-out (TEST_PLAN E2)', () => {
  const id = 'scene-003';

  it('holds the last picture and fades at the new end', async () => {
    const base = await loadPackage(sample());
    const long = await loadPackage(lengthened(id));
    const scene = base.scene(id);
    const D = scene.durationFrames;
    expect(scene.transitionOut.type).toBe('fade');
    const n = scene.transitionOut.type === 'fade' ? scene.transitionOut.durationFrames : 0;

    for (const f of range(0, D)) expect(content(long, id, f)).toBe(content(base, id, f));
    for (const f of range(D, D + ADDED)) expect(content(long, id, f)).toBe(content(base, id, D - 1));
    // No fade at the old position, the same fade curve at the new one.
    for (const f of range(D - n, D + ADDED - n)) expect(alpha(long, id, f)).toBe(0);
    for (const i of range(0, n)) expect(alpha(long, id, D + ADDED - n + i)).toBe(alpha(base, id, D - n + i));
    expect(alpha(long, id, D + ADDED - 1)).toBe(1);
  });
});

describe('Package 1.0 compatibility', () => {
  it('accepts a lengthened scene with its ending loop cue extended (TEST_PLAN E3)', () => {
    const files = lengthened('scene-002');
    edit(files, 'scenes/scene-002.json', (scene) => {
      const loop = scene.audio.find((c: any) => c.id === 's2-heart');
      expect(loop.loop).toBe(true);
      expect(loop.startFrame + loop.durationFrames).toBe(scene.durationFrames - ADDED);
      loop.durationFrames += ADDED;
    });
    edit(files, 'manifest.json', (manifest) => { manifest.audio[0].durationFrames += ADDED; });
    expect(validateDocuments(files).errors).toEqual([]);
  });

  it('keeps a package without audio license metadata valid (TEST_PLAN P1)', () => {
    const files = sample();
    edit(files, 'assets.json', (index) => {
      for (const asset of index.assets) if (asset.type === 'audio') delete asset.license;
    });
    expect(validateDocuments(files).errors).toEqual([]);
  });

  it('warns once for each audio asset without a license, and not for the sample (TEST_PLAN P2)', () => {
    expect(validateDocuments(sample()).warnings).toEqual([]);
    const files = sample();
    const audio: number[] = [];
    edit(files, 'assets.json', (index) => {
      index.assets.forEach((asset: any, i: number) => {
        if (asset.type !== 'audio') return;
        delete asset.license;
        audio.push(i);
      });
    });
    const { warnings } = validateDocuments(files);
    expect(audio).toHaveLength(7);
    expect(warnings.map((w) => [w.code, w.pointer]).sort()).toEqual(audio.map((i) => ['ASSET_LICENSE_MISSING', `/assets/${i}`]).sort());
  });
});
