/**
 * The scene preview with selection and dragging on top. The picture comes from the
 * package player; the outlines use the runtime's own transforms.
 */
import { apply, cameraMatrix, elementMatrix, evaluate, type PackageFiles } from '@cas/scene-runtime';
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Stage } from '../preview/Stage.js';
import { usePlayer, type PlayerSession } from '../preview/usePlayer.js';
import { Button, ErrorNotice, Loading } from '../ui/index.js';

interface Props {
  files: PackageFiles;
  sceneId: string;
  selected: string;
  select(elementId: string): void;
  /** Called once when a drag ends, with the movement in the element's own coordinates. */
  move(elementId: string, dx: number, dy: number): void;
  onSession(session: PlayerSession): void;
  /** Where to draw `timeline`; it shares this player, so there is one playhead. */
  dock?: HTMLElement | null;
  timeline?(frame: number, seek: (frame: number) => void): ReactNode;
}

export function Canvas({ files, sceneId, selected, select, move, onSession, dock, timeline }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const loadFiles = useCallback(() => Promise.resolve(files), [files]);
  const session = usePlayer(host, loadFiles);
  const at = useRef({ sceneId, frame: 0 });
  const [drag, setDrag] = useState<{ id: string; startX: number; startY: number; dx: number; dy: number }>();

  useEffect(() => onSession(session), [session, onSession]);

  const player = session.status === 'ready' ? session.player : undefined;
  // After an edit or a scene switch, return to the frame that was being looked at.
  useEffect(() => {
    if (!player || session.status !== 'ready') return;
    const scene = session.pkg.scenes.find((s) => s.id === sceneId);
    if (!scene) return;
    if (at.current.sceneId !== sceneId) at.current = { sceneId, frame: 0 };
    player.pause();
    player.seekScene(sceneId, Math.min(at.current.frame, scene.durationFrames - 1));
    // Only when the player or the scene changes, not on every published frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, sceneId]);

  const state = session.status === 'ready' ? session.state : undefined;
  const scene = session.status === 'ready' ? session.pkg.scenes.find((s) => s.id === sceneId) : undefined;
  const onScene = state?.sceneId === sceneId;
  const playing = state?.status === 'playing';
  // While an edit rebuilds the player, the playhead stays where it was.
  const frame = onScene ? state!.sceneFrame : at.current.sceneId === sceneId ? at.current.frame : 0;
  const seek = (target: number) => {
    at.current = { sceneId, frame: target };
    if (!player || !scene) return;
    player.pause();
    // The preview can be older than the draft while the draft has errors.
    player.seekScene(sceneId, Math.min(target, scene.durationFrames - 1));
  };

  // Playback covers this scene only.
  useEffect(() => {
    if (!player || !scene || !state) return;
    // The published state can be older than a seek made in the same commit.
    const now = player.getState();
    if (now.sceneId === sceneId) at.current = { sceneId, frame: now.sceneFrame };
    else if (now.status === 'playing' && at.current.sceneId === sceneId) {
      player.pause();
      player.seekScene(sceneId, scene.durationFrames - 1);
    }
  }, [player, scene, state, sceneId]);

  const stage = session.status === 'ready' ? session.pkg.manifest.stage : { width: 1920, height: 1080 };

  function outlines(scale: number) {
    if (!scene || session.status !== 'ready' || !onScene) return null;
    const render = evaluate(scene, session.pkg.characters, frame);
    const end = () => {
      if (drag && (drag.dx || drag.dy)) move(drag.id, drag.dx, drag.dy);
      setDrag(undefined);
    };
    return (
      <svg className="absolute inset-0 size-full touch-none" viewBox={`0 0 ${stage.width} ${stage.height}`} onPointerDown={() => select('')}>
        {render.planes.flatMap((plane) => {
          const camera = cameraMatrix(render.camera, plane.parallax, stage);
          const zoom = camera[0] || 1;
          return plane.elements.filter((e) => e.visible || e.id === selected).map((element) => ({ element, camera, zoom }));
        // The selected outline is last, so it can be dragged even under a larger element.
        }).sort((a, b) => Number(a.element.id === selected) - Number(b.element.id === selected)).map(({ element, camera, zoom }) => {
            const matrix = elementMatrix(element);
            const active = element.id === selected;
            const offset = drag?.id === element.id ? { x: drag.dx * zoom, y: drag.dy * zoom } : { x: 0, y: 0 };
            const points = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => {
              const p = apply(camera, apply(matrix, { x: x! * element.width, y: y! * element.height }));
              return `${p.x + offset.x},${p.y + offset.y}`;
            }).join(' ');
            return (
              <polygon key={element.id} points={points} fill="transparent" vectorEffect="non-scaling-stroke"
                className={active ? 'cursor-move stroke-accent' : 'cursor-pointer stroke-transparent hover:stroke-accent/50'} strokeWidth={2}
                aria-label={element.id}
                onPointerDown={(e: PointerEvent<SVGPolygonElement>) => {
                  e.stopPropagation();
                  select(element.id);
                  player?.pause();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ id: element.id, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0 });
                }}
                onPointerMove={(e) => {
                  if (drag?.id !== element.id) return;
                  setDrag({ ...drag, dx: Math.round((e.clientX - drag.startX) / scale / zoom), dy: Math.round((e.clientY - drag.startY) / scale / zoom) });
                }}
                onPointerUp={end} onPointerCancel={() => setDrag(undefined)} />
            );
        })}
      </svg>
    );
  }

  const last = scene ? scene.durationFrames - 1 : 0;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {session.status === 'loading' && <Loading />}
      {session.status === 'error' && <ErrorNotice message={`The preview could not start.\n${(session.error as Error).message}`} />}
      <Stage host={host} width={stage.width} height={stage.height} overlay={outlines} />
      <section aria-label="Playback" className="flex flex-wrap items-center gap-2 text-sm">
        <Button primary disabled={!player} onClick={() => {
          if (!player || !scene) return;
          if (playing) return player.pause();
          if (frame >= last) player.seekScene(sceneId, 0);
          player.play();
        }}>{playing ? 'Pause' : 'Play'}</Button>
        <Button disabled={!player} onClick={() => { at.current = { sceneId, frame: 0 }; player?.seekScene(sceneId, 0); player?.play(); }}>Restart</Button>
        <input type="range" aria-label="Scene frame" className="min-w-32 flex-1 accent-accent" min={0} max={last} value={frame} disabled={!player}
          onChange={(e) => { player?.pause(); player?.seekScene(sceneId, Number(e.target.value)); }} />
        <span className="tabular-nums text-neutral-400">{frame} / {last}</span>
      </section>
      {dock && timeline && createPortal(timeline(frame, seek), dock)}
    </div>
  );
}
