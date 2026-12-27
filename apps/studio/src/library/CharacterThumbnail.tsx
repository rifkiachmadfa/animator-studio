/** The rig in its default variants, without pose rotation. */
import { useState } from 'react';
import type { CharacterDef } from './data.js';

export function CharacterThumbnail({ def, urls, height = 220 }: { def: CharacterDef; urls: Record<string, string>; height?: number }) {
  const [failed, setFailed] = useState(false);
  const scale = height / def.canvas.height;
  const parts = new Map(def.parts.map((p) => [p.id, p]));
  /** A part's pivot sits at `position` inside its parent. Parents were checked for cycles at import. */
  const origin = (id: string | null): { x: number; y: number } => {
    const part = id === null ? undefined : parts.get(id);
    if (!part) return { x: 0, y: 0 };
    const parent = origin(part.parentId);
    return { x: parent.x + part.position.x - part.pivot.x, y: parent.y + part.position.y - part.pivot.y };
  };

  if (failed) return <p className="text-sm text-amber-400">Preview could not be loaded.</p>;
  return (
    <div role="img" aria-label={`${def.name}, default look`} className="relative shrink-0" style={{ width: def.canvas.width * scale, height }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: def.canvas.width, height: def.canvas.height, transform: `scale(${scale})` }}>
        {def.parts.map((part) => {
          const at = origin(part.id);
          return <img key={part.id} src={urls[part.variants[part.defaultVariant] ?? '']} alt="" onError={() => setFailed(true)}
            className="absolute max-w-none" style={{ left: at.x, top: at.y, zIndex: part.drawOrder }} />;
        })}
      </div>
    </div>
  );
}
