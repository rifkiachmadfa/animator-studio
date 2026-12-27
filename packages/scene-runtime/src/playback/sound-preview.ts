/**
 * Auditions one sound at a time, on its own audio device so a scene's transport is never
 * touched. Samples come from the @cas/audio mixer at unity gain, so what is heard is what
 * a cue without gain or fades puts into the mix.
 */
import { createMixer, parseWav, SAMPLE_RATE, samplesPerFrame } from '@cas/audio';

export type SoundPreviewState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' | 'playing'; readonly key: string }
  | { readonly status: 'failed'; readonly key: string; readonly reason: string };

export interface SoundPreview {
  /** Call from a user gesture. Stops whatever was playing. Never rejects. */
  play(key: string, load: () => Promise<Uint8Array>): Promise<void>;
  stop(): void;
  getState(): SoundPreviewState;
  subscribe(listener: (state: SoundPreviewState) => void): () => void;
  destroy(): void;
}

const FPS = 30;
/** How long to wait for the browser to let the device run. */
const RESUME_TIMEOUT = 1000;

export function createSoundPreview(createContext: () => AudioContext = () => new AudioContext({ sampleRate: SAMPLE_RATE })): SoundPreview {
  let context: AudioContext | undefined;
  let source: AudioBufferSourceNode | undefined;
  let state: SoundPreviewState = { status: 'idle' };
  /** A newer play or stop makes an older, still loading play give up. */
  let run = 0;
  let destroyed = false;
  const listeners = new Set<(state: SoundPreviewState) => void>();

  const set = (next: SoundPreviewState) => {
    state = next;
    for (const listener of [...listeners]) listener(state);
  };

  const release = () => {
    const old = source;
    if (!old) return;
    source = undefined;
    old.onended = null;
    old.stop();
    old.disconnect();
    old.buffer = null;
  };

  const stop = () => {
    run++;
    release();
    if (state.status !== 'idle') set({ status: 'idle' });
  };

  async function play(key: string, load: () => Promise<Uint8Array>): Promise<void> {
    if (destroyed) return;
    stop();
    const mine = run;
    set({ status: 'loading', key });
    try {
      const device = (context ??= createContext());
      if (device.sampleRate !== SAMPLE_RATE) throw new Error(`The audio device runs at ${device.sampleRate} Hz, not ${SAMPLE_RATE} Hz`);
      // Started inside the gesture; a blocked browser may never settle it.
      const resumed = device.state === 'running' ? Promise.resolve() : device.resume();
      resumed.catch(() => {});
      const wav = parseWav(await load());
      if (mine !== run) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([resumed, new Promise<void>((resolve) => { timer = setTimeout(resolve, RESUME_TIMEOUT); })]);
      clearTimeout(timer);
      if (mine !== run) return;
      if (device.state !== 'running') throw new Error('The browser is not allowing sound. Press Play again.');

      const spf = samplesPerFrame(FPS);
      const frames = Math.ceil(wav.length / spf);
      const mixer = createMixer(
        { fps: FPS, totalFrames: frames, cues: [{ cue: { id: 'preview', assetId: key, startFrame: 0, durationFrames: frames }, origin: { scene: null, index: 0 } }] },
        () => wav,
      );
      const buffer = device.createBuffer(2, mixer.totalSamples, SAMPLE_RATE);
      for (const chunk of mixer.chunks()) {
        buffer.getChannelData(0).set(chunk.left, chunk.start);
        buffer.getChannelData(1).set(chunk.right, chunk.start);
      }
      const next = device.createBufferSource();
      next.buffer = buffer;
      next.connect(device.destination);
      next.onended = () => {
        if (source !== next) return;
        release();
        set({ status: 'idle' });
      };
      next.start();
      source = next;
      set({ status: 'playing', key });
    } catch (error) {
      if (mine !== run) return;
      release();
      set({ status: 'failed', key, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  return Object.freeze({
    play,
    stop,
    getState: () => state,
    subscribe(listener: (next: SoundPreviewState) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      listeners.clear();
      void context?.close().catch(() => {});
    },
  });
}
