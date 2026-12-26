import { describe, expect, it } from 'vitest';
import { createPlaybackController, evaluate, loadPackage, RuntimeError, type Clock, type PlaybackState } from '../src/index.js';
import { makeFiles } from './fixture.js';

/** Time moves only when the test says so. */
function fakeClock() {
  let now = 1000;
  let serial = 0;
  const pending = new Map<number, () => void>();
  const clock: Clock = {
    now: () => now,
    requestFrame: (callback) => { pending.set(++serial, callback); return serial; },
    cancelFrame: (handle) => { pending.delete(handle); },
  };
  return {
    clock,
    pending,
    /** Advances time, then runs the callbacks that were waiting. */
    advance(ms: number) {
      now += ms;
      const due = [...pending];
      due.forEach(([id]) => pending.delete(id));
      due.forEach(([, callback]) => callback());
    },
  };
}

/** Two scenes of 60 and 30 frames at 30 fps. */
const timeline = { fps: 30, scenes: [
  { id: 'scene-001', startFrame: 0, durationFrames: 60 },
  { id: 'scene-002', startFrame: 60, durationFrames: 30 },
] };

function setup() {
  const time = fakeClock();
  const controller = createPlaybackController(timeline, { clock: time.clock });
  const seen: PlaybackState[] = [];
  controller.subscribe((s) => seen.push(s));
  const at = () => [controller.getState().status, controller.getState().frame];
  return { ...time, controller, seen, at };
}

describe('state', () => {
  it('starts stopped at frame 0 and derives time and duration', () => {
    const { controller, pending } = setup();
    expect(controller.getState()).toEqual({
      status: 'stopped', fps: 30, frame: 0, totalFrames: 90, time: 0, duration: 3,
      sceneId: 'scene-001', sceneIndex: 0, sceneFrame: 0, sceneDurationFrames: 60, sceneTime: 0, sceneDuration: 2,
    });
    expect(pending.size).toBe(0);
  });
});

describe('play, pause, resume, stop', () => {
  it('shows the frame that is due, skipping frames after a late tick', () => {
    const { controller, advance, at, seen } = setup();
    controller.play();
    advance(10);
    expect(at()).toEqual(['playing', 0]);
    advance(24); // 34 ms
    expect(at()).toEqual(['playing', 1]);
    advance(966); // 1000 ms
    expect(at()).toEqual(['playing', 30]);
    // One notification for play, then one per new frame.
    expect(seen.map((s) => s.frame)).toEqual([0, 1, 30]);
  });

  it('does not drift with uneven ticks', () => {
    const { controller, advance, at } = setup();
    controller.play();
    for (let i = 0; i < 100; i++) advance(10);
    expect(at()).toEqual(['playing', 30]);
  });

  it('hits exact frame boundaries', () => {
    const { controller, advance, at } = setup();
    controller.play();
    for (let n = 1; n < 89; n++) {
      advance(1000 / 30);
      expect(at()).toEqual(['playing', n]);
    }
  });

  it('holds the frame while paused and resumes from it without a jump', () => {
    const { controller, advance, at, pending } = setup();
    controller.play();
    advance(500);
    controller.pause();
    expect(pending.size).toBe(0);
    advance(60_000);
    expect(at()).toEqual(['paused', 15]);
    controller.play();
    expect(at()).toEqual(['playing', 15]);
    advance(100);
    expect(at()).toEqual(['playing', 18]);
  });

  it('stops at frame 0 from any state', () => {
    const { controller, advance, at, pending } = setup();
    controller.play();
    advance(2500);
    controller.stop();
    expect(at()).toEqual(['stopped', 0]);
    expect(pending.size).toBe(0);
    controller.pause();
    expect(at()).toEqual(['stopped', 0]);
    controller.play();
    advance(100);
    expect(at()).toEqual(['playing', 3]);
  });

  it('pauses on the last frame, and play starts over from there', () => {
    const { controller, advance, at, pending } = setup();
    controller.play();
    advance(10_000);
    expect(at()).toEqual(['paused', 89]);
    expect(pending.size).toBe(0);
    controller.play();
    expect(at()).toEqual(['playing', 0]);
  });

  it('keeps one loop when play is called twice', () => {
    const { controller, pending } = setup();
    controller.play();
    controller.play();
    expect(pending.size).toBe(1);
  });

  it('can be paused from a listener during playback', () => {
    const { controller, advance, at, pending } = setup();
    controller.subscribe((s) => { if (s.frame >= 3 && s.status === 'playing') controller.pause(); });
    controller.play();
    advance(100);
    expect(at()).toEqual(['paused', 3]);
    expect(pending.size).toBe(0);
  });
});

describe('seek and scene switching', () => {
  it('seeks forward and backward and stays paused', () => {
    const { controller, advance, at } = setup();
    for (const frame of [45, 3, 89, 60, 59, 0]) {
      controller.seek(frame);
      advance(1000);
      expect(at()).toEqual(['paused', frame]);
    }
  });

  it('continues from the target when seeking during playback', () => {
    const { controller, advance, at } = setup();
    controller.play();
    advance(1000);
    controller.seek(70);
    advance(100);
    expect(at()).toEqual(['playing', 73]);
    controller.seek(5);
    advance(100);
    expect(at()).toEqual(['playing', 8]);
  });

  it('maps global frames to scenes at the boundary', () => {
    const { controller } = setup();
    const where = () => { const s = controller.getState(); return [s.sceneId, s.sceneFrame, s.sceneDurationFrames]; };
    controller.seek(59);
    expect(where()).toEqual(['scene-001', 59, 60]);
    controller.seek(60);
    expect(where()).toEqual(['scene-002', 0, 30]);
    expect(controller.getState().time).toBe(2);
  });

  it('crosses into the next scene while playing', () => {
    const { controller, advance } = setup();
    controller.play();
    advance(1900);
    expect(controller.getState().sceneId).toBe('scene-001');
    advance(200);
    expect(controller.getState()).toMatchObject({ status: 'playing', sceneId: 'scene-002', sceneFrame: 3 });
  });

  it('jumps to a scene, keeping the status', () => {
    const { controller, at } = setup();
    controller.seekScene('scene-002');
    expect(at()).toEqual(['paused', 60]);
    controller.seekScene('scene-001', 10);
    expect(at()).toEqual(['paused', 10]);
    controller.play();
    controller.seekScene('scene-002', 29);
    expect(at()).toEqual(['playing', 89]);
  });

  it('rejects positions outside the timeline without moving', () => {
    const { controller, at } = setup();
    controller.seek(10);
    for (const bad of [-1, 90, 1.5, NaN, Infinity]) {
      expect(() => controller.seek(bad)).toThrow(expect.objectContaining({ code: 'FRAME_OUT_OF_RANGE' }));
    }
    expect(() => controller.seekScene('scene-002', 30)).toThrow(expect.objectContaining({ code: 'FRAME_OUT_OF_RANGE' }));
    expect(() => controller.seekScene('nope')).toThrow(expect.objectContaining({ code: 'SCENE_NOT_FOUND' }));
    expect(at()).toEqual(['paused', 10]);
  });
});

describe('lifecycle', () => {
  it('unsubscribes, cancels the loop on destroy and rejects later calls', () => {
    const time = fakeClock();
    const controller = createPlaybackController(timeline, { clock: time.clock });
    const seen: number[] = [];
    const off = controller.subscribe((s) => seen.push(s.frame));
    controller.seek(4);
    off();
    controller.seek(5);
    expect(seen).toEqual([4]);
    controller.play();
    controller.destroy();
    controller.destroy();
    expect(time.pending.size).toBe(0);
    for (const call of [() => controller.play(), () => controller.pause(), () => controller.stop(), () => controller.seek(0)]) {
      expect(call).toThrow(RuntimeError);
    }
  });

  it('pauses instead of looping on an error when drawing fails', () => {
    const time = fakeClock();
    const controller = createPlaybackController(timeline, { clock: time.clock, apply: () => { throw new Error('draw failed'); } });
    controller.play();
    expect(() => time.advance(100)).toThrow('draw failed');
    expect(controller.getState().status).toBe('paused');
    expect(time.pending.size).toBe(0);
  });
  it('tells listeners it paused when drawing fails, and draws again on the next seek', () => {
    const time = fakeClock();
    let failing = false;
    const drawn: number[] = [];
    const controller = createPlaybackController(timeline, {
      clock: time.clock,
      apply: (state) => {
        if (failing) throw new Error('draw failed');
        drawn.push(state.frame);
      },
    });
    const seen: [string, number][] = [];
    controller.subscribe((s) => seen.push([s.status, s.frame]));
    controller.play();
    failing = true;
    expect(() => time.advance(100)).toThrow('draw failed');
    expect(seen.at(-1)).toEqual(['paused', 3]);
    expect(time.pending.size).toBe(0);
    failing = false;
    // Same frame and status as now, but the picture on screen is still the old one.
    controller.seek(3);
    expect(drawn.at(-1)).toBe(3);
  });
});

describe('determinism', () => {
  it('evaluates the same frame identically however playback reached it', async () => {
    const pkg = await loadPackage(makeFiles());
    const time = fakeClock();
    const states = new Map<number, string[]>();
    const controller = createPlaybackController(pkg, { clock: time.clock, apply: (s) => {
      const json = JSON.stringify(evaluate(pkg.scenes[s.sceneIndex]!, pkg.characters, s.sceneFrame));
      states.set(s.frame, [...(states.get(s.frame) ?? []), json]);
    } });
    controller.play();
    for (let i = 0; i < 40; i++) time.advance(70);
    controller.pause();
    for (const frame of [66, 2, 30, 4]) controller.seek(frame);
    controller.stop();
    controller.play();
    for (let i = 0; i < 100; i++) time.advance(17);
    const revisited = [...states.values()].filter((list) => list.length > 1);
    expect(revisited.length).toBeGreaterThan(10);
    for (const list of revisited) expect(new Set(list).size).toBe(1);
  });
});
