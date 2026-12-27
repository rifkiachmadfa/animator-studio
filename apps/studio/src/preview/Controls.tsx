import type { AudioState, PlaybackState, Player, RuntimePackage } from '@cas/scene-runtime';
import { useId } from 'react';
import { formatTime } from './format.js';

interface Props {
  pkg: RuntimePackage;
  player: Player;
  state: PlaybackState;
  audio: AudioState;
}

const SOUND: Record<AudioState['status'], string> = { none: 'no audio', ready: 'on', suspended: 'on', unavailable: 'silent' };

const button = 'min-w-24 rounded-md px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400';

export function Controls({ pkg, player, state, audio }: Props) {
  const sceneSelect = useId();
  const playing = state.status === 'playing';
  const facts: [string, string, string][] = [
    ['frame', 'Frame', `${state.frame} / ${state.totalFrames - 1}`],
    ['scene-frame', 'Scene frame', `${state.sceneFrame} / ${state.sceneDurationFrames - 1}`],
    ['time', 'Time', `${formatTime(state.time)} / ${formatTime(state.duration)}`],
    ['fps', 'FPS', String(state.fps)],
    ['duration', 'Duration', `${state.totalFrames} frames, ${state.duration.toFixed(2)} s`],
    ['status', 'Status', state.status],
    ['sound', 'Sound', SOUND[audio.status]],
  ];

  return (
    <section aria-label="Playback" className="space-y-3">
      <input type="range" aria-label="Frame" aria-valuetext={`Frame ${state.frame}, ${formatTime(state.time)}`}
        className="w-full accent-sky-500" min={0} max={state.totalFrames - 1} step={1} value={state.frame}
        onChange={(event) => player.seek(Number(event.target.value))} />

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`${button} bg-sky-600 text-white hover:bg-sky-500`}
          onClick={() => (playing ? player.pause() : player.play())}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" className={`${button} bg-neutral-800 hover:bg-neutral-700`} onClick={() => player.stop()}>
          Stop
        </button>
        <button type="button" className={`${button} bg-neutral-800 hover:bg-neutral-700`}
          onClick={() => { player.seek(0); player.play(); }}>
          Restart
        </button>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <label htmlFor={sceneSelect}>Scene</label>
          <select id={sceneSelect} className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-2" value={state.sceneId}
            onChange={(event) => player.seekScene(event.target.value)}>
            {pkg.scenes.map((scene) => (
              <option key={scene.id} value={scene.id}>
                {scene.id} ({(scene.durationFrames / pkg.fps).toFixed(2)} s)
              </option>
            ))}
          </select>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
        {facts.map(([id, label, value]) => (
          <div key={id} className="flex justify-between gap-2">
            <dt className="text-neutral-400">{label}</dt>
            <dd data-testid={id} className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
