import { describe, expect, it } from 'vitest';
import { setVoiceOver, type Draft } from '../src/storyboard/model.js';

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
    const next = setVoiceOver(draft, 'one', sound, 180, 15);
    const one = next.scenes[0]!.data;
    expect(one.durationFrames).toBe(195);
    expect(one.audio.map((a) => [a.bus, a.startFrame, a.durationFrames])).toEqual([['music', 0, 195], ['narration', 15, 180]]);
    expect(next.audio[0]!.durationFrames).toBe(345);
    expect(next.scenes[1]).toBe(draft.scenes[1]);
    expect(next.sounds).toEqual([sound]);
  });

  it('keeps the duration of a long enough scene and replaces the voice-over', () => {
    const next = setVoiceOver(setVoiceOver(draft, 'one', sound, 30, 0), 'one', sound, 60, 5);
    const one = next.scenes[0]!.data;
    expect(one.durationFrames).toBe(150);
    expect(one.audio.filter((a) => a.bus === 'narration')).toHaveLength(1);
    expect(next.sounds).toHaveLength(1);
  });
});
