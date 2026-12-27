/**
 * Preview sound: the package's cues mixed once by @cas/audio (the only mixer), then played
 * from one AudioBuffer. A position is a frame, and frame F starts at sample F * spf.
 *
 * Nothing here can stop the picture: if sound cannot be prepared or started, the state
 * says why and the given clock is used.
 */
import { buildTimeline, createMixer, parseWav, SAMPLE_RATE, samplesPerFrame, type WavSource } from '@cas/audio';
import type { RuntimePackage } from '../model.js';
import type { AudioTransport, Clock } from './controller.js';

export type AudioState =
  /** The package has no audio cues, or sound was not asked for. */
  | { readonly status: 'none' }
  /** `suspended`: the browser is not letting the device run; play() asks it to. */
  | { readonly status: 'ready' | 'suspended' }
  | { readonly status: 'unavailable'; readonly reason: string };

export interface PreviewAudioOptions {
  /** Default: a 48 000 Hz AudioContext. It is closed by destroy(). */
  readonly createContext?: () => AudioContext;
  /** Gives up preparing the mix. */
  readonly signal?: AbortSignal;
}

export interface PreviewAudio {
  /** The clock to give the playback controller. */
  readonly clock: Clock;
  /** Absent when there is nothing to play. */
  readonly transport?: AudioTransport;
  getState(): AudioState;
  subscribe(listener: (state: AudioState) => void): () => void;
  destroy(): void;
}

/** Seconds between scheduling and the first sample, so that no sample is already late. */
const LEAD = 0.02;
/** Longest stretch of mixing before the page gets a turn, in ms. */
const SLICE = 50;

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

function silent(clock: Clock, state: AudioState): PreviewAudio {
  return Object.freeze({ clock, getState: () => state, subscribe: () => () => {}, destroy: () => {} });
}

/** Without options the result is silent. Never rejects. */
export async function createPreviewAudio(pkg: RuntimePackage, base: Clock, options?: PreviewAudioOptions): Promise<PreviewAudio> {
  if (!options) return silent(base, { status: 'none' });
  const { signal, createContext = () => new AudioContext({ sampleRate: SAMPLE_RATE }) } = options;

  let context: AudioContext | undefined;
  let buffer: AudioBuffer;
  try {
    const timeline = buildTimeline({ manifest: pkg.manifest, scenes: pkg.scenes.map((s) => s.data) });
    if (timeline.cues.length === 0) return silent(base, { status: 'none' });

    const sources = new Map<string, WavSource>();
    const mixer = createMixer(timeline, (id) => {
      let source = sources.get(id);
      if (!source && pkg.assets.has(id)) {
        source = parseWav(pkg.assets.resolve(id, 'audio').bytes);
        sources.set(id, source);
      }
      return source;
    });

    signal?.throwIfAborted();
    context = createContext();
    if (context.sampleRate !== SAMPLE_RATE) throw new Error(`The audio device runs at ${context.sampleRate} Hz, not ${SAMPLE_RATE} Hz`);
    buffer = context.createBuffer(2, mixer.totalSamples, SAMPLE_RATE);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    let since = performance.now();
    for (const chunk of mixer.chunks(SAMPLE_RATE)) {
      left.set(chunk.left, chunk.start);
      right.set(chunk.right, chunk.start);
      if (performance.now() - since < SLICE) continue;
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      since = performance.now();
    }
  } catch (error) {
    void context?.close().catch(() => {});
    return silent(base, { status: 'unavailable', reason: describe(error) });
  }
  return playing(context, buffer, samplesPerFrame(pkg.fps), base);
}

function playing(context: AudioContext, buffer: AudioBuffer, spf: number, base: Clock): PreviewAudio {
  let source: AudioBufferSourceNode | undefined;
  let failure: AudioState | undefined;
  let destroyed = false;
  const listeners = new Set<(state: AudioState) => void>();

  const getState = (): AudioState => failure ?? { status: context.state === 'running' ? 'ready' : 'suspended' };
  const notify = () => {
    for (const listener of [...listeners]) listener(getState());
  };

  const stop = () => {
    const old = source;
    if (!old) return;
    source = undefined;
    old.stop();
    old.disconnect();
  };

  const fail = (error: unknown) => {
    if (destroyed || failure) return;
    failure = { status: 'unavailable', reason: describe(error) };
    stop();
    notify();
  };

  const start = (frame: number): number => {
    // One source at a time: nothing can sound twice.
    stop();
    if (failure) return base.now();
    try {
      // Must happen inside the user's gesture, so it is not awaited.
      if (context.state !== 'running') context.resume().catch(fail);
      const when = Math.ceil((context.currentTime + LEAD) * SAMPLE_RATE) / SAMPLE_RATE;
      const next = context.createBufferSource();
      next.buffer = buffer;
      next.connect(context.destination);
      next.start(when, (frame * spf) / SAMPLE_RATE);
      source = next;
      return when * 1000;
    } catch (error) {
      fail(error);
      return base.now();
    }
  };

  context.addEventListener('statechange', notify);

  return Object.freeze({
    clock: Object.freeze({
      // A suspended device does not advance, so the picture waits for the sound.
      now: () => (failure ? base.now() : context.currentTime * 1000),
      requestFrame: (callback: () => void) => base.requestFrame(callback),
      cancelFrame: (handle: number) => base.cancelFrame(handle),
    }),
    transport: Object.freeze({ start, stop }),
    getState,
    subscribe(listener: (state: AudioState) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      context.removeEventListener('statechange', notify);
      listeners.clear();
      void context.close().catch(() => {});
    },
  });
}
