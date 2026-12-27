/** Storyboard cards: a board overview, or a narrow rail beside the canvas. */
import type { RuntimePackage } from '@cas/scene-runtime';
import { useState } from 'react';
import { Button } from '../ui/index.js';
import { addScene, deleteScene, duplicateScene, moveScene, type Draft, type Stage } from './model.js';
import { Thumbnail } from './Thumbnail.js';

interface Props {
  layout: 'board' | 'rail';
  draft: Draft;
  pkg: RuntimePackage | undefined;
  stage: Stage;
  fps: number;
  selected: string;
  change(edit: (draft: Draft) => Draft): void;
  select(id: string): void;
  open(id: string): void;
}

export function SceneList({ layout, draft, pkg, stage, fps, selected, change, select, open }: Props) {
  const [dragged, setDragged] = useState<number>();
  const board = layout === 'board';

  const apply = (result: (d: Draft) => { draft: Draft; id: string }) => {
    const next = result(draft);
    change(() => next.draft);
    select(next.id);
  };

  return (
    <div className="space-y-2">
      <ol className={board ? 'grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3' : 'space-y-2'}>
        {draft.scenes.map(({ data }, index) => {
          const note = draft.storyboard[data.id];
          const title = note?.title || data.id;
          return (
            <li key={data.id} draggable
              onDragStart={(e) => { setDragged(index); e.dataTransfer.effectAllowed = 'move'; }}
              onDragEnd={() => setDragged(undefined)}
              onDragOver={(e) => { if (dragged !== undefined) e.preventDefault(); }}
              onDrop={(e) => { e.preventDefault(); if (dragged !== undefined) change((d) => moveScene(d, dragged, index)); }}
              className={`space-y-1 rounded-md border bg-surface p-2 ${data.id === selected ? 'border-accent' : 'border-line'}`}>
              <button type="button" className="block w-full space-y-1 text-left" aria-current={data.id === selected}
                onClick={() => select(data.id)} onDoubleClick={() => open(data.id)}>
                <Thumbnail pkg={pkg} sceneId={data.id} width={board ? 252 : 180} />
                <span className="flex justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">{index + 1}. {title}</span>
                  <span className="tabular-nums text-neutral-500">{(data.durationFrames / fps).toFixed(1)} s</span>
                </span>
                {board && note?.description && <span className="line-clamp-3 block text-xs text-neutral-400">{note.description}</span>}
              </button>
              <div className="flex flex-wrap gap-1 [&>button]:!px-2 [&>button]:!py-0.5 [&>button]:!text-xs">
                <Button aria-label={`Move ${title} earlier`} disabled={index === 0} onClick={() => change((d) => moveScene(d, index, index - 1))}>↑</Button>
                <Button aria-label={`Move ${title} later`} disabled={index === draft.scenes.length - 1} onClick={() => change((d) => moveScene(d, index, index + 1))}>↓</Button>
                <Button onClick={() => apply((d) => duplicateScene(d, data.id))}>Duplicate</Button>
                <Button disabled={draft.scenes.length === 1} title={draft.scenes.length === 1 ? 'A package needs at least one scene' : undefined}
                  onClick={() => {
                    if (!confirm(`Delete scene "${title}"? It is removed from the next saved version.`)) return;
                    if (selected === data.id) select(draft.scenes[index === 0 ? 1 : index - 1]!.data.id);
                    change((d) => deleteScene(d, data.id));
                  }}>Delete</Button>
                {board && <Button onClick={() => open(data.id)}>Edit</Button>}
              </div>
            </li>
          );
        })}
      </ol>
      <Button disabled={draft.scenes.length >= 100} onClick={() => apply((d) => addScene(d, stage, fps, selected))}>Add scene</Button>
    </div>
  );
}
