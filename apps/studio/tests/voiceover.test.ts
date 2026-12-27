import { describe, expect, it } from 'vitest';
import { addVoiceOver, type Draft } from '../src/storyboard/model.js';
import { duplicateItem } from '../src/storyboard/timeline/model.js';

const sound = { id: 'vo-a', file: { sha256: 'a'.repeat(64), type: 'audio' as const, extension: 'wav', bytes: 100, license: 'own' } };
const loop = (id: string, durationFrames: number) => ({ id, assetId: 'bed', bus: 'music' as const, startFrame: 0, durationFrames, loop: true });
const scene = (id: string) => ({
  data: {
    schemaVersion: '1.0.0' as const, id, durationFrames: 150, backgroundColor: '#000000',
    camera: { x: 0, y: 0, zoom: 1 }, planes: [], cues: [], captions: [], audio: [loop(`hum-${id}`, 150)],
  },
});
const draft = { scenes: [scene('one'), scene('two')], audio: [loop('drone', 300)], storyboard: {}, characters: [], assets: [], sounds: [] } as unknown as Draft;

describe('setVoiceOver', () => {
  it('lengthens a short scene and the loops that reached its end', () => {
    const next = addVoiceOver(draft, 'one', sound, 180, 15);
    const one = next.scenes[0]!.data;
    expect(one.durationFrames).toBe(195);
    expect(one.audio.map((a) => [a.bus, a.startFrame, a.durationFrames])).toEqual([['music', 0, 195], ['narration', 15, 180]]);
    expect(next.audio[0]!.durationFrames).toBe(345);
    expect(next.scenes[1]).toBe(draft.scenes[1]);
    expect(next.sounds).toEqual([sound]);
  });

  it('appends another voice-over without replacing earlier narration', () => {
    const first = addVoiceOver(draft, 'one', sound, 30, 0);
    const secondSound = {
      ...sound, id: 'vo-b',
      file: { ...sound.file, sha256: 'b'.repeat(64) },
    };
    const next = addVoiceOver(first, 'one', secondSound, 30, 135);
    const one = next.scenes[0]!.data;
    expect(one.durationFrames).toBe(165);
    expect(one.audio.filter((a) => a.bus === 'narration').map((a) => [a.assetId, a.startFrame, a.durationFrames])).toEqual([
      ['vo-a', 0, 30],
      ['vo-b', 135, 30],
    ]);
    expect(one.audio.find((a) => a.bus === 'music')?.durationFrames).toBe(165);
    expect(next.audio[0]!.durationFrames).toBe(315);
    expect(next.sounds.map((a) => a.id)).toEqual(['vo-a', 'vo-b']);
  });

  it('duplicates a voice-over clip while reusing its audio asset', () => {
    const added = addVoiceOver(draft, 'one', sound, 30, 0);
    const original = added.scenes[0]!.data.audio.find((a) => a.bus === 'narration')!;
    const result = duplicateItem(added, 'one', { list: 'sound', id: original.id }, []);
    expect('error' in result).toBe(false);
    if ('error' in result) return;
    const clips = result.draft.scenes[0]!.data.audio.filter((a) => a.bus === 'narration');
    expect(clips).toHaveLength(2);
    expect(new Set(clips.map((a) => a.id)).size).toBe(2);
    expect(clips.map((a) => a.assetId)).toEqual(['vo-a', 'vo-a']);
    expect(clips.map((a) => a.startFrame)).toEqual([0, 30]);
  });
});
