/** A still of the rig for browsing. The video is drawn by the scene runtime, not by this. */
import { useState } from 'react';
import type { CharacterDef } from './data.js';

interface Props { def: CharacterDef; urls: Record<string, string>; height?: number; pose?: string; expression?: string }

export function CharacterThumbnail({ def, urls, height = 220, pose = '', expression = '' }: Props) {
  const [failed, setFailed] = useState('');
  const scale = height / def.canvas.height;
  const parts = new Map(def.parts.map((p) => [p.id, p]));
  /** A part's pivot sits at `position` inside its parent. Cycles are rejected when content is stored. */
  const matrix = (id: string | null): DOMMatrix => {
    const part = id === null ? undefined : parts.get(id);
    if (!part) return new DOMMatrix();
    const change = def.poses?.[pose]?.[part.id] ?? {};
    return matrix(part.parentId)
      .translate(part.position.x + (change.x ?? 0), part.position.y + (change.y ?? 0))
      .rotate(change.rotation ?? 0)
      .scale(change.scaleX ?? 1, change.scaleY ?? 1)
      .translate(-part.pivot.x, -part.pivot.y);
  };
  const source = JSON.stringify(urls);

  if (failed === source) return <p className="text-sm text-amber-400">Preview could not be loaded.</p>;
  return (
    <div role="img" aria-label={`${def.name} preview`} className="relative shrink-0" style={{ width: def.canvas.width * scale, height }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: def.canvas.width, height: def.canvas.height, transform: `scale(${scale})` }}>
        {def.parts.map((part) => {
          const variant = def.expressions?.[expression]?.[part.id] ?? part.defaultVariant;
          return <img key={part.id} src={urls[part.variants[variant] ?? '']} alt="" onError={() => setFailed(source)}
            className="absolute left-0 top-0 max-w-none origin-top-left" style={{ transform: matrix(part.id).toString(), zIndex: part.drawOrder }} />;
        })}
      </div>
    </div>
  );
}
