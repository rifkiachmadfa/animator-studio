/** Properties of the selected element, or of the scene when nothing is selected. */
import type { Character } from '@cas/contracts';
import { Button, fieldClass } from '../ui/index.js';
import { Field, NumberField, TextField } from './fields.js';
import {
  cuesOf, elementsOf, moveToPlane, overflowing, removeElement, reorderElement, setStartVariant, setTransition, startVariant,
  trimScene, updateElement, updateScene, type Draft, type Element,
} from './model.js';

interface Props {
  draft: Draft;
  sceneId: string;
  selected: string;
  fps: number;
  characters: readonly Character[];
  /** Says which library version a package character came from. */
  pinLabel(characterId: string): string;
  change(edit: (draft: Draft) => Draft): void;
  select(elementId: string): void;
}

const Heading = ({ children }: { children: string }) => <h3 className="pt-2 text-sm font-semibold">{children}</h3>;
const Note = ({ children }: { children: string }) => <p className="text-xs text-amber-400">{children}</p>;

export function Inspector({ draft, sceneId, selected, fps, characters, pinLabel, change, select }: Props) {
  const entry = draft.scenes.find((s) => s.data.id === sceneId);
  if (!entry) return null;
  const scene = entry.data;
  const element = elementsOf(scene).find((e) => e.id === selected);
  const edit = (next: (s: typeof scene) => typeof scene) => change((d) => updateScene(d, sceneId, next));

  const layers = (
    <>
      <Heading>Layers, front first</Heading>
      <ul className="space-y-1 text-sm">
        {[...scene.planes].reverse().map((plane) => (
          <li key={plane.id}>
            <p className="text-xs text-neutral-500">{plane.id} ({plane.role}, parallax {plane.parallax})</p>
            {[...plane.elements].reverse().map((e) => (
              <button key={e.id} type="button" aria-pressed={e.id === selected} onClick={() => select(e.id)}
                className="block w-full truncate rounded px-2 py-0.5 text-left hover:bg-neutral-800 aria-pressed:bg-neutral-800 aria-pressed:text-accent">
                {e.id}{e.visible === false ? ' (hidden)' : ''}
              </button>
            ))}
          </li>
        ))}
      </ul>
    </>
  );

  if (element) {
    const set = (values: Partial<Record<string, unknown>>) => edit((s) => updateElement(s, element.id, (e) => ({ ...e, ...values }) as Element));
    const without = (key: string) => edit((s) => updateElement(s, element.id, (e) => {
      const next = { ...e } as Record<string, unknown>;
      delete next[key];
      return next as unknown as Element;
    }));
    const character = element.type === 'character' ? characters.find((c) => c.id === element.characterId) : undefined;
    const cues = cuesOf(scene, element.id);
    const distorted = element.type === 'character' && Math.abs(element.scaleX ?? 1) !== Math.abs(element.scaleY ?? 1);
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-sm font-semibold">{element.id}</h2>
          <Button onClick={() => select('')}>Scene</Button>
        </div>
        {element.type === 'character' && <p className="text-xs text-neutral-400">{character?.name ?? element.characterId}: {pinLabel(element.characterId)}</p>}
        {element.type === 'image' && <p className="text-xs text-neutral-400">Asset {element.assetId}</p>}
        {cues.length > 0 && <Note>{`${cues.length} timed cues change this element. The values here apply before them.`}</Note>}

        <NumberField label="X" value={element.x} min={-100000} max={100000} commit={(x) => set({ x })} />
        <NumberField label="Y" value={element.y} min={-100000} max={100000} commit={(y) => set({ y })} />
        <NumberField label="Scale X" value={element.scaleX ?? 1} min={-100} max={100} step={0.05} commit={(scaleX) => set({ scaleX })} />
        <NumberField label="Scale Y" value={element.scaleY ?? 1} min={-100} max={100} step={0.05} commit={(scaleY) => set({ scaleY })} />
        {distorted && <Note>Unequal scale changes the character’s proportions, which the series design fixes.</Note>}
        <NumberField label="Rotation" value={element.rotation ?? 0} min={-36000} max={36000} commit={(rotation) => set({ rotation })} />
        <NumberField label="Opacity" value={element.opacity ?? 1} min={0} max={1} step={0.05} commit={(opacity) => set({ opacity })} />
        <Field label="Visible">
          <input type="checkbox" className="size-4 justify-self-start accent-accent" checked={element.visible ?? true} onChange={(e) => set({ visible: e.target.checked })} />
        </Field>
        {element.type !== 'character' && (
          <>
            <NumberField label="Width" value={element.width} min={1} max={16384} commit={(width) => set({ width })} />
            <NumberField label="Height" value={element.height} min={1} max={16384} commit={(height) => set({ height })} />
          </>
        )}
        {element.type === 'fill' && element.paint.type === 'solid' && (
          <Field label="Colour">
            <input type="color" value={element.paint.color.slice(0, 7)} onChange={(e) => set({ paint: { type: 'solid', color: e.target.value } })} />
          </Field>
        )}
        {character && element.type === 'character' && (
          <>
            {(['pose', 'expression'] as const).map((kind) => (
              <Field key={kind} label={kind === 'pose' ? 'Pose' : 'Expression'}>
                <select className={fieldClass} value={element[kind] ?? ''} onChange={(e) => (e.target.value ? set({ [kind]: e.target.value }) : without(kind))}>
                  <option value="">Rest</option>
                  {Object.keys(kind === 'pose' ? character.poses : character.expressions).map((name) => <option key={name}>{name}</option>)}
                </select>
              </Field>
            ))}
            {character.parts.some((p) => Object.keys(p.variants).length > 1) && <Heading>Variants at scene start</Heading>}
            {character.parts.filter((p) => Object.keys(p.variants).length > 1).map((part) => (
              <Field key={part.id} label={part.id}>
                <select className={fieldClass} value={startVariant(scene, element.id, part.id)}
                  onChange={(e) => edit((s) => setStartVariant(s, element.id, part.id, e.target.value))}>
                  <option value="">From expression</option>
                  {Object.keys(part.variants).map((name) => <option key={name}>{name}</option>)}
                </select>
              </Field>
            ))}
            <p className="text-xs text-neutral-500">Permanent appearance is part of the canonical design. Change it with a design proposal in Art Direction.</p>
          </>
        )}

        <Heading>Order</Heading>
        <Field label="Plane">
          <select className={fieldClass} value={scene.planes.find((p) => p.elements.some((e) => e.id === element.id))?.id}
            onChange={(e) => edit((s) => moveToPlane(s, element.id, e.target.value))}>
            {scene.planes.map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}
          </select>
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => edit((s) => reorderElement(s, element.id, 1))}>Bring forward</Button>
          <Button onClick={() => edit((s) => reorderElement(s, element.id, -1))}>Send backward</Button>
          <Button onClick={() => {
            if (cues.length > 0 && !confirm(`Remove "${element.id}" and its ${cues.length} cues from this scene?`)) return;
            select('');
            edit((s) => removeElement(s, element.id));
          }}>Remove from scene</Button>
        </div>
        {layers}
      </div>
    );
  }

  const note = draft.storyboard[sceneId] ?? { title: '', description: '' };
  const setNote = (values: Partial<typeof note>) => change((d) => ({ ...d, storyboard: { ...d.storyboard, [sceneId]: { ...note, ...values } } }));
  const late = overflowing(scene);
  const fade = (side: 'transitionIn' | 'transitionOut') => {
    const t = entry[side];
    return t?.type === 'fade' ? t.durationFrames : 0;
  };
  const camera = (values: Partial<typeof scene.camera>) => edit((s) => ({ ...s, camera: { ...s.camera, ...values } }));
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-semibold">Scene</h2>
      <TextField label="Name" value={note.title} maxLength={200} placeholder={sceneId} commit={(title) => setNote({ title })} />
      <TextField label="Description" value={note.description} maxLength={2000} multiline commit={(description) => setNote({ description })} />
      <NumberField label="Frames" value={scene.durationFrames} min={1} max={36000} commit={(n) => edit((s) => ({ ...s, durationFrames: Math.round(n) }))} />
      <p className="text-xs text-neutral-500">{(scene.durationFrames / fps).toFixed(2)} s at {fps} FPS. Id: {sceneId}</p>
      {late > 0 && (
        <div className="space-y-1">
          <Note>{`${late} cues, captions or sounds extend past the end.`}</Note>
          <Button onClick={() => confirm(`Remove or shorten ${late} timed items past frame ${scene.durationFrames}?`) && edit(trimScene)}>Trim to fit</Button>
        </div>
      )}
      <NumberField label="Fade in" value={fade('transitionIn')} min={0} max={scene.durationFrames} commit={(n) => change((d) => setTransition(d, sceneId, 'transitionIn', Math.round(n)))} />
      <NumberField label="Fade out" value={fade('transitionOut')} min={0} max={scene.durationFrames} commit={(n) => change((d) => setTransition(d, sceneId, 'transitionOut', Math.round(n)))} />
      <Field label="Background">
        <input type="color" value={scene.backgroundColor.slice(0, 7)} onChange={(e) => edit((s) => ({ ...s, backgroundColor: e.target.value }))} />
      </Field>
      <Heading>Camera at scene start</Heading>
      <NumberField label="X" value={scene.camera.x} min={-100000} max={100000} commit={(x) => camera({ x })} />
      <NumberField label="Y" value={scene.camera.y} min={-100000} max={100000} commit={(y) => camera({ y })} />
      <NumberField label="Zoom" value={scene.camera.zoom} min={0.25} max={4} step={0.05} commit={(zoom) => camera({ zoom })} />
      {scene.cues.some((c) => 'camera' in c.target) && <Note>Camera cues move from these values.</Note>}
      <Heading>Depth planes</Heading>
      {scene.planes.map((plane) => {
        const setPlane = (values: Partial<typeof plane>) => edit((s) => ({ ...s, planes: s.planes.map((p) => (p.id === plane.id ? { ...p, ...values } : p)) }));
        return (
          <details key={plane.id} className="text-sm">
            <summary className="cursor-pointer">{plane.id}</summary>
            <div className="space-y-1 py-1">
              <NumberField label="Parallax" value={plane.parallax} min={0} max={2} step={0.05} commit={(parallax) => setPlane({ parallax })} />
              <NumberField label="Blur" value={plane.blur ?? 0} min={0} max={64} commit={(blur) => setPlane({ blur })} />
              <NumberField label="Opacity" value={plane.opacity ?? 1} min={0} max={1} step={0.05} commit={(opacity) => setPlane({ opacity })} />
            </div>
          </details>
        );
      })}
      {layers}
    </div>
  );
}
