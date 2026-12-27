import { describe, expect, it } from 'vitest';
import { composePackage, type PackageDocuments, type Scene } from '../src/index.js';

const hash = 'c'.repeat(64);
const sound = {
  id: 'vo-c24ef3f6f6d6',
  file: { sha256: hash, type: 'audio' as const, extension: 'wav', bytes: 48_044, license: 'my own recording' },
};

function fixture() {
  const cue = { id: 'vo-scene-001', assetId: sound.id, bus: 'narration' as const, startFrame: 0, durationFrames: 30 };
  const scene = {
    schemaVersion: '1.0.0' as const,
    id: 'scene-001',
    durationFrames: 30,
    backgroundColor: '#000000',
    camera: { x: 540, y: 960, zoom: 1 },
    planes: [],
    cues: [],
    captions: [],
    audio: [cue],
  } as unknown as Scene;
  const base = {
    manifest: {
      scenes: [{ id: 'scene-001', path: 'scenes/scene-001.json' }],
      characters: [],
      assetIndex: 'assets.json',
      renderProfile: 'render-profile.json',
    },
    assetIndex: {
      schemaVersion: '1.0.0',
      assets: [{
        id: 'existing-audio',
        type: 'audio',
        path: 'audio/existing.wav',
        sha256: hash,
        bytes: 48_044,
        license: 'my own recording',
      }],
    },
    renderProfile: {},
    scenes: [scene],
    characters: [],
  } as unknown as PackageDocuments;
  return { base, cue, scene };
}

describe('composePackage voice-over assets', () => {
  it('rewrites a voice-over cue when identical bytes already have another asset id', () => {
    const { base, scene } = fixture();
    const composed = composePackage({
      base,
      lock: { characters: [], assets: [] },
      scenes: [{ data: scene }],
      audio: [],
      characters: [],
      assets: [],
      sounds: [sound],
    });

    expect(composed.documents.scenes[0]!.audio[0]!.assetId).toBe('existing-audio');
    expect(composed.documents.assetIndex.assets.map((a) => a.id)).toEqual(['existing-audio']);
    expect(composed.added).toEqual([]);
  });

  it('adds a new voice-over asset when its bytes are not already in the package', () => {
    const { base, scene } = fixture();
    const composed = composePackage({
      base: { ...base, assetIndex: { ...base.assetIndex, assets: [] } },
      lock: { characters: [], assets: [] },
      scenes: [{ data: scene }],
      audio: [],
      characters: [],
      assets: [],
      sounds: [sound],
    });

    expect(composed.documents.scenes[0]!.audio[0]!.assetId).toBe(sound.id);
    expect(composed.documents.assetIndex.assets.map((a) => a.id)).toEqual([sound.id]);
    expect(composed.added).toHaveLength(1);
  });
});
