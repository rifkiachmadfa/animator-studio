/** Ruler, playhead and tracks of one scene. All positions are integer frames. */
import type { Character } from '@cas/contracts';
import { useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, fieldClass } from '../../ui/index.js';
import type { Draft } from '../model.js';
import {
  addItem, conflicting, dragItem, duplicateItem, kindOptions, replaceItem, rowsOf, targetOptions,
  type Block, type Edge, type ItemRef, type PackageAsset,
} from './model.js';

interface Props {
  draft: Draft;
  sceneId: string;
  fps: number;
  stageHeight: number;
  characters: readonly Character[];
  assets: readonly PackageAsset[];
  audioFrames(assetId: string): number | undefined;
  frame: number;
  seek(frame: number): void;
  selected: ItemRef | undefined;
  select(ref: ItemRef | undefined): void;
  change(edit: (draft: Draft) => Draft): void;
  undo: (() => void) | undefined;
  redo: (() => void) | undefined;
}

const LABEL = 176;
const LANE = 24;
const ZOOMS = [0.25, 0.5, 1, 2, 4, 8, 12, 20];
const same = (a: ItemRef | undefined, b: ItemRef) => a?.list === b.list && a.id === b.id;

/** A tick spacing, in frames, that leaves labels at least 64 px apart. */
function tickStep(px: number, fps: number): number {
  const steps = [1, 2, 5, 10, fps, 2 * fps, 5 * fps, 10 * fps, 30 * fps, 60 * fps];
  return steps.sort((a, b) => a - b).find((s) => s * px >= 64) ?? 120 * fps;
}

/** Puts overlapping blocks on separate lanes. */
function lanes(blocks: readonly Block[]): { block: Block; lane: number }[] {
  const ends: number[] = [];
  return [...blocks].sort((a, b) => a.start - b.start).map((block) => {
    let lane = ends.findIndex((end) => end <= block.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = block.start + (block.duration ?? 1);
    return { block, lane };
  });
}

export function Timeline({ draft, sceneId, fps, stageHeight, characters, assets, audioFrames, frame, seek, selected, select, change, undo, redo }: Props) {
  const [px, setPx] = useState(4);
  const [message, setMessage] = useState('');
  const [drag, setDrag] = useState<{ ref: ItemRef; edge: Edge; x: number; delta: number }>();
  const [target, setTarget] = useState('camera');
  const [kind, setKind] = useState('x');

  // Window listeners, so a drag survives the block moving or changing lane.
  const active = drag !== undefined;
  useEffect(() => {
    if (!active) return;
    const move = (e: globalThis.PointerEvent) => setDrag((d) => d && { ...d, delta: Math.round((e.clientX - d.x) / px) });
    const cancel = () => setDrag(undefined);
    addEventListener('pointermove', move);
    addEventListener('pointercancel', cancel);
    return () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointercancel', cancel);
    };
  }, [active, px]);
  useEffect(() => {
    if (!drag) return;
    const up = () => {
      if (drag.delta) change((d) => dragItem(d, sceneId, drag.ref, drag.edge, drag.delta));
      setDrag(undefined);
    };
    addEventListener('pointerup', up);
    return () => removeEventListener('pointerup', up);
  }, [drag, change, sceneId]);

  // While dragging, the same pure edit as on release is shown.
  const shown = useMemo(() => (drag?.delta ? dragItem(draft, sceneId, drag.ref, drag.edge, drag.delta) : draft), [draft, drag, sceneId]);
  const entry = shown.scenes.find((s) => s.data.id === sceneId);
  const rows = useMemo(() => rowsOf(shown, sceneId, drag?.ref), [shown, sceneId, drag?.ref]);
  const conflicts = useMemo(() => (entry ? conflicting(entry.data, characters) : new Set<string>()), [entry, characters]);
  if (!entry) return null;

  const scene = entry.data;
  const duration = scene.durationFrames;
  const width = duration * px;
  const step = tickStep(px, fps);
  const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step);
  const at = Math.min(frame, duration - 1);
  const targets = targetOptions(scene, characters);
  const chosenTarget = targets.some((t) => t.value === target) ? target : 'camera';
  const kinds = kindOptions(scene, characters, chosenTarget);
  const chosenKind = kinds.some((k) => k.value === kind) ? kind : kinds[0]!.value;

  const boundaries = [...new Set([0, duration - 1, ...rows.flatMap((r) => r.blocks.flatMap((b) => [b.start, b.start + (b.duration ?? 0)]))])]
    .filter((f) => f >= 0 && f < duration).sort((a, b) => a - b);

  function apply(result: ReturnType<typeof addItem>) {
    if ('error' in result) return setMessage(result.error);
    setMessage('');
    change(() => result.draft);
    select(result.ref);
  }
  const add = () => apply(addItem({ draft, sceneId, target: chosenTarget, kind: chosenKind, playhead: at, fps, stageHeight, characters, assets, audioFrames }));
  const duplicate = () => selected && apply(duplicateItem(draft, sceneId, selected, characters));
  const remove = () => {
    if (!selected) return;
    change((d) => replaceItem(d, sceneId, selected, null));
    select(undefined);
  };

  function keys(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    if (selected && (e.key === 'Delete' || e.key === 'Backspace')) remove();
    else if (selected && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') duplicate();
    else if (selected && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const delta = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1);
      change((d) => dragItem(d, sceneId, selected, 'move', delta));
    } else return;
    e.preventDefault();
  }

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left;
    seek(Math.min(duration - 1, Math.max(0, Math.floor((e.clientX - left) / px))));
  };
  const begin = (e: PointerEvent, ref: ItemRef, edge: Edge) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget.closest('button') as HTMLButtonElement | null)?.focus();
    select(ref);
    setDrag({ ref, edge, x: e.clientX, delta: 0 });
  };
  const fade = (t: typeof entry.transitionIn) => (t?.type === 'fade' ? t.durationFrames : 0);
  const zoom = (step: 1 | -1) => setPx((old) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(old) + step))]!);

  return (
    <section aria-label="Timeline" className="flex h-full min-h-0 flex-col gap-1 rounded-md border border-line bg-surface p-2 text-sm" onKeyDown={keys}>
      <div className="flex flex-wrap items-center gap-1">
        <Button aria-label="First frame" onClick={() => seek(0)}>|&lt;</Button>
        <Button aria-label="Previous cue edge" onClick={() => seek([...boundaries].reverse().find((f) => f < at) ?? 0)}>&lt;&lt;</Button>
        <Button aria-label="Previous frame" onClick={() => seek(Math.max(0, at - 1))}>&lt;</Button>
        <span className="w-32 text-center tabular-nums text-neutral-300">f{at} · {(at / fps).toFixed(2)} s</span>
        <Button aria-label="Next frame" onClick={() => seek(Math.min(duration - 1, at + 1))}>&gt;</Button>
        <Button aria-label="Next cue edge" onClick={() => seek(boundaries.find((f) => f > at) ?? duration - 1)}>&gt;&gt;</Button>
        <Button aria-label="Last frame" onClick={() => seek(duration - 1)}>&gt;|</Button>
        <span className="mx-1 h-5 w-px bg-line" />
        <Button aria-label="Zoom out" disabled={px === ZOOMS[0]} onClick={() => zoom(-1)}>−</Button>
        <span className="w-16 text-center tabular-nums text-neutral-500">{px} px/f</span>
        <Button aria-label="Zoom in" disabled={px === ZOOMS.at(-1)} onClick={() => zoom(1)}>+</Button>
        <span className="mx-1 h-5 w-px bg-line" />
        <Button disabled={!undo} onClick={undo}>Undo</Button>
        <Button disabled={!redo} onClick={redo}>Redo</Button>
        <Button disabled={!selected} onClick={duplicate}>Duplicate</Button>
        <Button disabled={!selected} onClick={remove}>Delete</Button>
        <span className="ml-auto flex flex-wrap items-center gap-1">
          <select aria-label="Cue target" className={fieldClass} value={chosenTarget} onChange={(e) => setTarget(e.target.value)}>
            {targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select aria-label="Cue kind" className={fieldClass} value={chosenKind} onChange={(e) => setKind(e.target.value)}>
            {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
          <Button primary onClick={add}>Add at playhead</Button>
        </span>
      </div>
      {message && <p role="status" className="text-amber-400">{message}</p>}

      <div className="min-h-0 flex-1 overflow-auto rounded border border-line">
        <div className="relative" style={{ width: LABEL + width + 24 }}>
          <div className="sticky top-0 z-20 flex border-b border-line bg-neutral-950">
            <div className="sticky left-0 z-10 shrink-0 bg-neutral-950 px-2 text-xs leading-4 text-neutral-500" style={{ width: LABEL }}>Frame<br />Time</div>
            <div role="slider" aria-label="Playhead" aria-valuemin={0} aria-valuemax={duration - 1} aria-valuenow={at} tabIndex={0}
              className="relative h-8 shrink-0 cursor-ew-resize touch-none select-none" style={{ width }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e); }}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                e.stopPropagation();
                seek(Math.min(duration - 1, Math.max(0, at + (e.key === 'ArrowLeft' ? -1 : 1))));
              }}>
              {ticks.map((t) => (
                <span key={t} className="absolute top-0 h-full border-l border-neutral-700 pl-1 text-xs leading-4 tabular-nums text-neutral-400" style={{ left: t * px }}>
                  {t}<br />{(t / fps).toFixed(t % fps === 0 ? 0 : 2)}s
                </span>
              ))}
            </div>
          </div>

          {rows.length === 0 && <p className="sticky left-0 w-fit p-3 text-neutral-400">No timed items in this scene. Choose a target above and add one at the playhead.</p>}
          {rows.map((row) => {
            const placed = lanes(row.blocks);
            const count = Math.max(...placed.map((p) => p.lane)) + 1;
            return (
              <div key={row.key} className="flex border-b border-line">
                <div className="sticky left-0 z-10 shrink-0 truncate bg-surface px-2 py-1 text-neutral-400" style={{ width: LABEL }} title={row.label}>{row.label}</div>
                <div className="relative shrink-0" style={{ width, height: count * LANE }}>
                  {placed.map(({ block, lane }) => {
                    const chosen = same(selected, block.ref);
                    const bad = block.ref.list === 'cue' && conflicts.has(block.ref.id);
                    const w = block.duration === null ? 10 : Math.max(block.duration * px, 6);
                    return (
                      <button key={`${block.ref.list}:${block.ref.id}`} type="button" aria-pressed={chosen}
                        aria-label={`${row.label}: ${block.label}, frame ${block.start}${block.duration === null ? '' : `, ${block.duration} frames`}`}
                        title={`${block.label} @ ${block.start}${block.duration === null ? '' : ` + ${block.duration}`}`}
                        className={`absolute cursor-grab touch-none select-none overflow-hidden whitespace-nowrap rounded border text-left text-xs ${
                          bad ? 'border-red-500 bg-red-950' : chosen ? 'border-accent bg-accent/30' : 'border-neutral-600 bg-neutral-800'}`}
                        style={{ left: block.start * px, width: w, top: lane * LANE + 2, height: LANE - 4 }}
                        onPointerDown={(e) => begin(e, block.ref, 'move')} onClick={() => select(block.ref)}>
                        {block.duration !== null && <span className="block truncate px-2">{block.label}</span>}
                        {block.duration !== null && w > 18 && (
                          <>
                            <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-neutral-500/60" onPointerDown={(e) => begin(e, block.ref, 'start')} />
                            <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-neutral-500/60" onPointerDown={(e) => begin(e, block.ref, 'end')} />
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Fades and the playhead, over every track. */}
          <div className="pointer-events-none absolute inset-y-0" style={{ left: LABEL, width }}>
            {fade(entry.transitionIn) > 0 && <div className="absolute inset-y-0 left-0 bg-gradient-to-r from-black/70 to-transparent" style={{ width: fade(entry.transitionIn) * px }} />}
            {fade(entry.transitionOut) > 0 && <div className="absolute inset-y-0 right-0 bg-gradient-to-l from-black/70 to-transparent" style={{ width: fade(entry.transitionOut) * px }} />}
            <div className="absolute inset-y-0 right-0 border-r-2 border-neutral-500" />
            <div className="absolute inset-y-0 w-px bg-accent" style={{ left: at * px }} />
          </div>
        </div>
      </div>
    </section>
  );
}
