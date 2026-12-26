/**
 * Playback over the global timeline. The integer global frame is the only position;
 * scene, local frame and seconds are derived from it. The clock only decides which
 * frame is due, so what a frame looks like never depends on timing.
 */
import { RuntimeError } from '../errors.js';

export interface Clock {
  /** Milliseconds, never decreasing. */
  now(): number;
  /** Calls back once, later. */
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
}

export interface Timeline {
  readonly fps: number;
  /** In playing order, without gaps (RuntimePackage.scenes). */
  readonly scenes: readonly { readonly id: string; readonly startFrame: number; readonly durationFrames: number }[];
}

export type PlaybackStatus = 'stopped' | 'playing' | 'paused';

export interface PlaybackState {
  readonly status: PlaybackStatus;
  readonly fps: number;
  /** Global frame, 0 .. totalFrames - 1. */
  readonly frame: number;
  readonly totalFrames: number;
  /** frame / fps, in seconds. */
  readonly time: number;
  /** totalFrames / fps, in seconds. */
  readonly duration: number;
  readonly sceneId: string;
  readonly sceneIndex: number;
  /** Local frame of the current scene. */
  readonly sceneFrame: number;
  readonly sceneDurationFrames: number;
  readonly sceneTime: number;
  readonly sceneDuration: number;
}

export interface PlaybackController {
  getState(): PlaybackState;
  /** Continues from the current frame; from the last frame it starts over. */
  play(): void;
  pause(): void;
  /** Stops and returns to global frame 0. */
  stop(): void;
  /** Shows a global frame. Keeps playing if playing, otherwise pauses there. */
  seek(frame: number): void;
  /** Like seek, addressed by scene and local frame. */
  seekScene(sceneId: string, sceneFrame?: number): void;
  /** Called after every change of frame or status. Returns the unsubscribe function. */
  subscribe(listener: (state: PlaybackState) => void): () => void;
  destroy(): void;
}

export interface ControllerOptions {
  readonly clock: Clock;
  /** Draws a state. Runs before listeners; if it throws, playback pauses and listeners are told. */
  readonly apply?: (state: PlaybackState) => void;
}

/** Keeps rounding in elapsed * fps / 1000 from showing the previous frame at an exact boundary. */
const EPSILON = 1e-6;

export function createPlaybackController(timeline: Timeline, { clock, apply }: ControllerOptions): PlaybackController {
  const { fps, scenes } = timeline;
  const last = scenes[scenes.length - 1];
  if (!last) throw new RangeError('A timeline needs at least one scene');
  const totalFrames = last.startFrame + last.durationFrames;

  let status: PlaybackStatus = 'stopped';
  let frame = 0;
  /** While playing: the frame shown at anchorTime. */
  let anchorFrame = 0;
  let anchorTime = 0;
  let handle: number | undefined;
  /** The last draw failed, so the picture does not show `frame`. */
  let stale = false;
  let destroyed = false;
  const listeners = new Set<(state: PlaybackState) => void>();

  const getState = (): PlaybackState => {
    let index = scenes.length - 1;
    while (scenes[index]!.startFrame > frame) index--;
    const scene = scenes[index]!;
    const sceneFrame = frame - scene.startFrame;
    return Object.freeze({
      status, fps, frame, totalFrames,
      time: frame / fps,
      duration: totalFrames / fps,
      sceneId: scene.id,
      sceneIndex: index,
      sceneFrame,
      sceneDurationFrames: scene.durationFrames,
      sceneTime: sceneFrame / fps,
      sceneDuration: scene.durationFrames / fps,
    });
  };

  const cancel = () => {
    if (handle !== undefined) clock.cancelFrame(handle);
    handle = undefined;
  };

  const anchor = () => {
    anchorFrame = frame;
    anchorTime = clock.now();
  };

  const notify = () => {
    for (const listener of [...listeners]) listener(getState());
  };

  const change = (nextStatus: PlaybackStatus, nextFrame: number) => {
    const frameChanged = nextFrame !== frame;
    if (!frameChanged && nextStatus === status && !stale) return;
    const redraw = frameChanged || stale;
    frame = nextFrame;
    status = nextStatus;
    if (redraw) {
      try {
        apply?.(getState());
        stale = false;
      } catch (error) {
        stale = true;
        cancel();
        status = 'paused';
        notify();
        throw error;
      }
    }
    notify();
  };

  const schedule = () => {
    handle = clock.requestFrame(tick);
  };

  const tick = () => {
    handle = undefined;
    if (status !== 'playing') return;
    // A late tick skips frames: playback follows real time.
    const due = anchorFrame + Math.floor(((clock.now() - anchorTime) * fps) / 1000 + EPSILON);
    if (due >= totalFrames - 1) {
      change('paused', totalFrames - 1);
      return;
    }
    // Scheduled first, so that a listener calling pause() cancels it.
    schedule();
    change('playing', due);
  };

  const alive = () => {
    if (destroyed) throw new RuntimeError('PLAYER_DESTROYED', 'Playback was destroyed');
  };

  const seek = (target: number) => {
    alive();
    if (!Number.isInteger(target) || target < 0 || target >= totalFrames) {
      throw new RuntimeError('FRAME_OUT_OF_RANGE', `Frame ${target} is not an integer in 0..${totalFrames - 1}`);
    }
    if (status === 'playing') {
      anchorFrame = target;
      anchorTime = clock.now();
      change('playing', target);
    } else {
      change('paused', target);
    }
  };

  return Object.freeze({
    getState,
    seek,
    play() {
      alive();
      if (status === 'playing') return;
      const restart = frame === totalFrames - 1;
      cancel();
      anchorFrame = restart ? 0 : frame;
      anchorTime = clock.now();
      schedule();
      change('playing', anchorFrame);
    },
    pause() {
      alive();
      if (status !== 'playing') return;
      cancel();
      anchor();
      change('paused', frame);
    },
    stop() {
      alive();
      cancel();
      change('stopped', 0);
    },
    seekScene(sceneId: string, sceneFrame = 0) {
      alive();
      const scene = scenes.find((s) => s.id === sceneId);
      if (!scene) throw new RuntimeError('SCENE_NOT_FOUND', `Unknown scene "${sceneId}"`);
      if (!Number.isInteger(sceneFrame) || sceneFrame < 0 || sceneFrame >= scene.durationFrames) {
        throw new RuntimeError('FRAME_OUT_OF_RANGE', `Frame ${sceneFrame} is not an integer in 0..${scene.durationFrames - 1} of "${sceneId}"`);
      }
      seek(scene.startFrame + sceneFrame);
    },
    subscribe(listener: (state: PlaybackState) => void) {
      alive();
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    destroy() {
      destroyed = true;
      cancel();
      listeners.clear();
    },
  });
}
