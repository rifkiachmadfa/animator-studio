/**
 * Preview sound with a fake audio device (TEST_PLAN S1-S14). Time moves only when a test
 * says so. The fake records every source, so "what is sounding" is exact.
 */
import { createHash } from 'node:crypto';
import { buildTimeline, createMixer, parseWav } from '@cas/audio';
import { describe, expect, it } from 'vitest';
import { createPlaybackController, createPreviewAudio, loadPackage, type Clock, type RuntimePackage } from '../src/index.js';
import { makeFiles } from './fixture.js';

/** 16-bit mono 48 kHz: a ramp, so that every position has its own value. */
function wav(samples: number): Uint8Array {
  const out = Buffer.alloc(44 + samples * 2);
  out.write('RIFF', 0); out.writeUInt32LE(out.length - 8, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(48_000, 24); out.writeUInt32LE(96_000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) out.writeInt16LE((i % 2000) - 1000, 44 + i * 2);
  return out;
}

/** Scenes of 60 and 30 frames with a looping bed and a cue in scene 2. */
async function pkg(cues = true): Promise<RuntimePackage> {
  const files = makeFiles((d) => {
    if (!cues) return;
    const bytes = wav(48_000);
    d.assetIndex.assets.push({
      id: 'tone', type: 'audio', path: 'audio/tone.wav', bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), license: 'test',
    });
    d.manifest.audio = [{ id: 'bed', assetId: 'tone', bus: 'music', startFrame: 0, durationFrames: 90, loop: true }];
    d.scenes[1].audio = [{ id: 'hit', assetId: 'tone', bus: 'sfx', startFrame: 5, durationFrames: 10 }];
  });
  if (cues) files.set('audio/tone.wav', wav(48_000));
  return loadPackage(files);
}

interface FakeSource { when: number; offset: number; live: boolean; buffer: any }

function fakeDevice({ state = 'running', resume = 'ok' }: { state?: string; resume?: 'ok' | 'reject' | 'ignore' } = {}) {
  const sources: FakeSource[] = [];
  const listeners = new Set<() => void>();
  const device = {
    sampleRate: 48_000, currentTime: 5, state, destination: {}, contexts: 0, closed: 0,
    createBuffer(_channels: number, length: number) {
      const data = [new Float32Array(length), new Float32Array(length)];
      return { length, getChannelData: (c: number) => data[c]! };
    },
    createBufferSource() {
      const source: FakeSource & Record<string, unknown> = {
        when: 0, offset: 0, live: false, buffer: null,
        connect: () => {}, disconnect: () => {},
        start(when: number, offset: number) { Object.assign(source, { when, offset, live: true }); sources.push(source); },
        stop() { source.live = false; },
      };
      return source;
    },
    async resume() {
      if (resume === 'reject') throw new Error('not allowed');
      if (resume === 'ok') device.setState('running');
    },
    async close() { device.closed++; device.state = 'closed'; },
    addEventListener: (_: string, f: () => void) => { listeners.add(f); },
    removeEventListener: (_: string, f: () => void) => { listeners.delete(f); },
    setState(next: string) { device.state = next; listeners.forEach((f) => f()); },
  };
  return {
    device,
    sources,
    live: () => sources.filter((s) => s.live),
    createContext: () => { device.contexts++; return device as unknown as AudioContext; },
  };
}

async function setup(options: { package?: RuntimePackage; device?: ReturnType<typeof fakeDevice> } = {}) {
  const loaded = options.package ?? (await pkg());
  const fake = options.device ?? fakeDevice();
  let wall = 1000;
  const pending = new Map<number, () => void>();
  let serial = 0;
  const base: Clock = {
    now: () => wall,
    requestFrame: (f) => { pending.set(++serial, f); return serial; },
    cancelFrame: (h) => { pending.delete(h); },
  };
  const sound = await createPreviewAudio(loaded, base, { createContext: fake.createContext });
  const player = createPlaybackController(loaded, { clock: sound.clock, audio: sound.transport });
  sound.subscribe((s) => {
    const { status, frame } = player.getState();
    if (s.status === 'unavailable' && status === 'playing') player.seek(frame);
  });
  /** Moves both the wall clock and, while it runs, the audio device. */
  const advance = (ms: number) => {
    wall += ms;
    if (fake.device.state === 'running') fake.device.currentTime += ms / 1000;
    const due = [...pending.values()];
    pending.clear();
    due.forEach((f) => f());
  };
  /** Advances to the middle of the n-th frame after the scheduled sound starts. */
  const reach = (n: number) => {
    const { when } = fake.live()[0]!;
    advance((when - fake.device.currentTime) * 1000 + ((n + 0.5) * 1000) / 30);
  };
  const at = () => [player.getState().status, player.getState().frame];
  /** Frame at which each sounding source was started. */
  const sounding = () => fake.live().map((s) => s.offset * 30);
  return { ...fake, package: loaded, sound, player, advance, reach, at, sounding, pending };
}

describe('transport', () => {
  it('S1 schedules sample 0 on play and the picture follows the audio position', async () => {
    const t = await setup();
    expect(t.sounding()).toEqual([]);
    t.player.play();
    expect(t.sounding()).toEqual([0]);
    expect(t.live()[0]!.when).toBeGreaterThan(5);
    t.advance(5); // before the scheduled start
    expect(t.at()).toEqual(['playing', 0]);
    for (const n of [1, 2, 17, 59]) {
      t.reach(n);
      expect(t.at()).toEqual(['playing', n]);
    }
    expect(t.sources).toHaveLength(1);
  });

  it('S2 pause silences and holds; resume schedules the shown frame', async () => {
    const t = await setup();
    t.player.play();
    t.reach(12);
    t.player.pause();
    expect(t.sounding()).toEqual([]);
    t.advance(60_000);
    expect(t.at()).toEqual(['paused', 12]);
    t.player.play();
    expect(t.sounding()).toEqual([expect.closeTo(12, 9)]);
    t.reach(3);
    expect(t.at()).toEqual(['playing', 15]);
  });

  it('S3 seeks forward and backward, paused and playing', async () => {
    const t = await setup();
    t.player.seek(40);
    expect([t.at(), t.sounding()]).toEqual([['paused', 40], []]);
    t.player.play();
    for (const frame of [80, 7, 61, 0]) {
      t.player.seek(frame);
      expect(t.sounding()).toEqual([expect.closeTo(frame, 9)]);
      t.reach(2);
      expect(t.at()).toEqual(['playing', frame + 2]);
    }
  });

  it('S4 stop silences and returns to 0; play and restart begin at sample 0', async () => {
    const t = await setup();
    t.player.play();
    t.reach(30);
    t.player.stop();
    expect([t.at(), t.sounding(), t.pending.size]).toEqual([['stopped', 0], [], 0]);
    t.player.play();
    expect(t.sounding()).toEqual([0]);
    t.reach(20);
    // Restart while playing.
    t.player.seek(0);
    t.player.play();
    expect([t.at(), t.sounding()]).toEqual([['playing', 0], [0]]);
  });

  it('S5 a cut during playback leaves the one source alone; choosing a scene reschedules', async () => {
    const t = await setup();
    t.player.seek(58);
    t.player.play();
    t.reach(4);
    expect(t.player.getState().sceneId).toBe('scene-002');
    expect(t.sources).toHaveLength(1);
    t.player.seekScene('scene-001', 3);
    expect(t.sounding()).toEqual([expect.closeTo(3, 9)]);
    t.player.seekScene('scene-002');
    expect(t.sounding()).toEqual([expect.closeTo(60, 9)]);
  });

  it('S6 maps every frame to sample frame * 1600 of the A1 mix', async () => {
    const t = await setup();
    for (let frame = 0; frame < 89; frame++) {
      t.player.seek(frame);
      t.player.play();
      expect(Math.abs(t.live()[0]!.offset * 48_000 - frame * 1600)).toBeLessThan(1e-6);
      t.player.pause();
    }
    const mixer = createMixer(
      buildTimeline({ manifest: t.package.manifest, scenes: t.package.scenes.map((s) => s.data) }),
      () => parseWav(wav(48_000)),
    );
    const whole = mixer.mix(0, mixer.totalSamples);
    const { buffer } = t.sources[0]!;
    expect(buffer.length).toBe(90 * 1600);
    expect(buffer.getChannelData(0)).toEqual(Float32Array.from(whole.left));
    expect(buffer.getChannelData(1)).toEqual(Float32Array.from(whole.right));
  });

  it('S11 the last frame plays out its sound before playback pauses', async () => {
    const t = await setup();
    t.player.play();
    t.reach(89);
    expect([t.at(), t.live().length]).toEqual([['playing', 89], 1]);
    t.reach(90);
    expect([t.at(), t.live().length, t.pending.size]).toEqual([['paused', 89], 0, 0]);
    t.player.play();
    expect([t.at(), t.sounding()]).toEqual([['playing', 0], [0]]);
  });
});

describe('no double audio', () => {
  it('S10 never has more than one source, and none unless playing', async () => {
    const t = await setup();
    // A fixed sequence, so that a failure can be repeated.
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let i = 0; i < 2000; i++) {
      const op = random(7);
      if (op === 0) t.player.play();
      else if (op === 1) t.player.pause();
      else if (op === 2) t.player.stop();
      else if (op === 3) t.player.seek(random(90));
      else if (op === 4) t.player.seekScene('scene-002', random(30));
      else t.advance(random(200));
      expect(t.live().length, `step ${i}`).toBe(t.player.getState().status === 'playing' ? 1 : 0);
    }
    expect(t.sources.length).toBeGreaterThan(200);
  });

  it('S12 destroy while playing silences the source and closes the device', async () => {
    const t = await setup();
    t.player.play();
    t.player.destroy();
    t.sound.destroy();
    t.sound.destroy();
    expect([t.live().length, t.device.closed, t.pending.size]).toEqual([0, 1, 0]);
  });

  it('S12 an aborted preparation opens no device', async () => {
    const fake = fakeDevice();
    const abort = new AbortController();
    abort.abort();
    const loaded = await pkg();
    const clock: Clock = { now: () => 0, requestFrame: () => 1, cancelFrame: () => {} };
    const sound = await createPreviewAudio(loaded, clock, { createContext: fake.createContext, signal: abort.signal });
    expect([sound.getState().status, sound.transport, fake.device.contexts]).toEqual(['unavailable', undefined, 0]);
  });
});

describe('without sound, the picture still plays', () => {
  const playsOnWallClock = (t: Awaited<ReturnType<typeof setup>>) => {
    t.player.play();
    t.advance(1000);
    expect(t.at()).toEqual(['playing', 30]);
  };

  it('S7 S8 opens no device for a package without cues or audio assets', async () => {
    const t = await setup({ package: await pkg(false) });
    expect([t.sound.getState(), t.sound.transport, t.device.contexts]).toEqual([{ status: 'none' }, undefined, 0]);
    playsOnWallClock(t);
  });

  it('S9 reports audio that cannot be decoded, and closes nothing it did not open', async () => {
    const loaded = await pkg();
    // The loader rejects such a file, so break it behind the loader's back.
    const broken: RuntimePackage = {
      ...loaded,
      assets: { ...loaded.assets, resolve: (id, ...types) => ({ ...loaded.assets.resolve(id, ...types), bytes: new Uint8Array(20) }) },
    };
    const t = await setup({ package: broken });
    expect(t.sound.getState()).toEqual({ status: 'unavailable', reason: 'Not a RIFF WAVE file' });
    expect(t.device.contexts).toBe(0);
    playsOnWallClock(t);
  });

  it('S9 reports a missing audio asset', async () => {
    const loaded = await pkg();
    const t = await setup({ package: { ...loaded, assets: { ...loaded.assets, has: () => false } } });
    expect(t.sound.getState()).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('No audio for asset') });
    playsOnWallClock(t);
  });

  it('S13 survives a browser without Web Audio and a device at another rate', async () => {
    const none = fakeDevice();
    none.createContext = () => { throw new ReferenceError('AudioContext is not defined'); };
    const t = await setup({ device: none });
    expect(t.sound.getState()).toEqual({ status: 'unavailable', reason: 'AudioContext is not defined' });
    playsOnWallClock(t);

    const other = fakeDevice();
    other.device.sampleRate = 44_100;
    const u = await setup({ device: other });
    expect(u.sound.getState().status).toBe('unavailable');
    expect(other.device.closed).toBe(1);
    playsOnWallClock(u);
  });

  it('S14 waits while the device is suspended and continues when it runs', async () => {
    const t = await setup({ device: fakeDevice({ state: 'suspended', resume: 'ignore' }) });
    const seen: string[] = [];
    t.sound.subscribe((s) => seen.push(s.status));
    t.player.play();
    t.advance(5000);
    expect([t.at(), t.sound.getState().status]).toEqual([['playing', 0], 'suspended']);
    t.device.setState('running');
    t.reach(9);
    expect(t.at()).toEqual(['playing', 9]);
    // An interruption in the middle holds the picture where the sound is.
    t.device.setState('interrupted');
    t.advance(5000);
    expect(t.at()).toEqual(['playing', 9]);
    expect(seen).toEqual(['ready', 'suspended']);
  });

  it('S14 gets permission inside play()', async () => {
    const t = await setup({ device: fakeDevice({ state: 'suspended' }) });
    t.player.play();
    expect(t.device.state).toBe('running');
    t.reach(6);
    expect(t.at()).toEqual(['playing', 6]);
  });

  it('S14 falls back to the other clock when the browser refuses sound', async () => {
    const t = await setup({ device: fakeDevice({ state: 'suspended', resume: 'reject' }) });
    t.player.play();
    await Promise.resolve();
    await Promise.resolve();
    expect([t.sound.getState(), t.live().length]).toEqual([{ status: 'unavailable', reason: 'not allowed' }, 0]);
    t.advance(1000);
    expect(t.at()).toEqual(['playing', 30]);
  });

  it('S14 falls back when a source cannot be started', async () => {
    const t = await setup();
    t.player.play();
    t.reach(10);
    t.device.createBufferSource = () => { throw new Error('device lost'); };
    t.player.seek(20);
    expect(t.sound.getState()).toEqual({ status: 'unavailable', reason: 'device lost' });
    t.advance(1000);
    expect([t.at(), t.live().length]).toEqual([['playing', 50], 0]);
  });

  it('rejects an invalid seek without touching the sound', async () => {
    const t = await setup();
    t.player.play();
    for (const bad of [-1, 90, 1.5, NaN]) expect(() => t.player.seek(bad)).toThrow();
    expect([t.live().length, t.sources.length]).toEqual([1, 1]);
  });
});
