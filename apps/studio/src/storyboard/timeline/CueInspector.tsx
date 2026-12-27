/** Properties of the selected timeline item, limited to its Package 1.0 schema. */
import type { AudioCue, Caption, Character, Cue } from '@cas/contracts';
import { Button, fieldClass } from '../../ui/index.js';
import { Field, NumberField, TextField } from '../fields.js';
import type { Draft } from '../model.js';
import {
  access, BUS_LABEL, BUSES, characterLookup, conflicting, durationOf, EASINGS, RANGES, replaceItem,
  type ItemRef, type PackageAsset, type TimedItem,
} from './model.js';

interface Props {
  draft: Draft;
  sceneId: string;
  item: ItemRef;
  fps: number;
  characters: readonly Character[];
  assets: readonly PackageAsset[];
  audioFrames(assetId: string): number | undefined;
  pinLabel(characterId: string): string;
  change(edit: (draft: Draft) => Draft): void;
  close(): void;
}

const Note = ({ children }: { children: string }) => <p className="text-xs text-amber-400">{children}</p>;

function Select({ label, value, options, commit }: { label: string; value: string; options: readonly (string | [string, string])[]; commit(value: string): void }) {
  return (
    <Field label={label}>
      <select className={fieldClass} value={value} onChange={(e) => commit(e.target.value)}>
        {options.map((o) => {
          const [v, text] = typeof o === 'string' ? [o, o] : o;
          return <option key={v} value={v}>{text}</option>;
        })}
      </select>
    </Field>
  );
}

export function CueInspector({ draft, sceneId, item, fps, characters, assets, audioFrames, pinLabel, change, close }: Props) {
  const found = access(draft, sceneId, item);
  const scene = draft.scenes.find((s) => s.data.id === sceneId)?.data;
  if (!found || !scene) return <Button onClick={close}>Back to scene</Button>;
  const { value, limit } = found;
  const duration = durationOf(value);
  const set = (next: object) => change((d) => replaceItem(d, sceneId, item, { ...value, ...next } as TimedItem));

  const timing = (
    <>
      <NumberField label="Start frame" value={value.startFrame} min={0} max={Math.max(0, limit - (duration ?? 1))} commit={(n) => set({ startFrame: Math.round(n) })} />
      {duration !== null && (
        <>
          <NumberField label="Duration" value={duration} min={1} max={Math.max(1, limit - value.startFrame)} commit={(n) => set({ durationFrames: Math.round(n) })} />
          <NumberField label="End frame" value={value.startFrame + duration} min={value.startFrame + 1} max={Math.max(value.startFrame + 1, limit)}
            commit={(n) => set({ durationFrames: Math.round(n) - value.startFrame })} />
        </>
      )}
      <p className="text-xs text-neutral-500">
        {(value.startFrame / fps).toFixed(2)} s{duration === null ? ', instant' : ` to ${((value.startFrame + duration) / fps).toFixed(2)} s; the end frame is not included`}
        {item.list === 'episode' ? '. Frames count from the start of the episode.' : ''}
      </p>
    </>
  );

  let body;
  if (item.list === 'cue') {
    const cue = value as Cue;
    const target = cue.target;
    const elementId = 'elementId' in target ? target.elementId : '';
    const character = elementId ? characterLookup(scene, characters)(elementId) : undefined;
    const where = 'camera' in target ? 'Camera' : 'planeId' in target ? `Plane ${target.planeId}`
      : 'partId' in target ? `${target.elementId}, part ${target.partId}` : target.elementId;
    let fields;
    if (cue.type === 'pose') {
      fields = (
        <>
          <Select label="Pose" value={cue.pose} options={Object.keys(character?.poses ?? {})} commit={(pose) => set({ pose })} />
          <Select label="Easing" value={cue.easing} options={EASINGS} commit={(easing) => set({ easing })} />
        </>
      );
    } else if (cue.type === 'expression') {
      fields = <Select label="Expression" value={cue.expression} options={Object.keys(character?.expressions ?? {})} commit={(expression) => set({ expression })} />;
    } else {
      const { property } = cue;
      const part = 'partId' in target ? character?.parts.find((p) => p.id === target.partId) : undefined;
      const [min, max, step] = RANGES[property] ?? [0, 0, 1];
      // A tween and a set have different required fields, so the cue is rebuilt.
      const retype = (type: string) => {
        const base = { id: cue.id, target: cue.target, property, startFrame: cue.startFrame, to: cue.to };
        const next = type === 'set' ? { ...base, type: 'set' }
          : { ...base, type: 'tween', durationFrames: Math.max(1, Math.min(fps, limit - cue.startFrame)), easing: 'sine-in-out' };
        change((d) => replaceItem(d, sceneId, item, next as Cue));
      };
      fields = (
        <>
          {property !== 'visible' && property !== 'variant' && (
            <Select label="Change" value={cue.type} options={[['tween', 'Over time'], ['set', 'Instantly']]} commit={retype} />
          )}
          {property === 'visible' ? (
            <Field label="Visible">
              <input type="checkbox" className="size-4 justify-self-start accent-accent" checked={cue.to === true} onChange={(e) => set({ to: e.target.checked })} />
            </Field>
          ) : property === 'variant' ? (
            <Select label="Variant" value={String(cue.to)} options={Object.keys(part?.variants ?? {})} commit={(to) => set({ to })} />
          ) : (
            <NumberField label={`To ${property}`} value={Number(cue.to)} min={min} max={max} step={step} commit={(to) => set({ to })} />
          )}
          {cue.type === 'tween' && <Select label="Easing" value={cue.easing} options={EASINGS} commit={(easing) => set({ easing })} />}
          {'partId' in target && <p className="text-xs text-neutral-500">Part values are offsets from the rig’s rest position.</p>}
        </>
      );
    }
    body = (
      <>
        <p className="text-xs text-neutral-400">
          {cue.type === 'tween' || cue.type === 'set' ? `${cue.property} cue` : `${cue.type} cue`} on {where}
          {character && `. ${character.name}: ${pinLabel(character.id)}`}
        </p>
        {conflicting(scene, characters).has(cue.id) && <Note>This cue overlaps another on the same channel. Saving is blocked until one moves.</Note>}
        {timing}
        {fields}
      </>
    );
  } else if (item.list === 'caption') {
    const caption = value as Caption;
    const outline = (on: boolean) => change((d) => {
      const { outlineColor: _, ...rest } = caption;
      return replaceItem(d, sceneId, item, on ? { ...rest, color: rest.color.slice(0, 7), outlineColor: '#000000' } : rest);
    });
    body = (
      <>
        {timing}
        <TextField label="Text" value={caption.text} maxLength={200} multiline commit={(text) => {
          // Package 1.0: 1 to 200 characters on at most 6 lines.
          const lines = text.split(/\r?\n/).slice(0, 6).join('\n');
          if (lines) set({ text: lines });
        }} />
        <Select label="Font" value={caption.fontAssetId} options={assets.filter((a) => a.type === 'font').map((a) => a.id)} commit={(fontAssetId) => set({ fontAssetId })} />
        <NumberField label="Font size" value={caption.fontSize} min={8} max={512} commit={(fontSize) => set({ fontSize })} />
        <NumberField label="Y" value={caption.y} min={-100000} max={100000} commit={(y) => set({ y })} />
        <Field label="Colour">
          <input type="color" value={caption.color.slice(0, 7)} onChange={(e) => set({ color: e.target.value })} />
        </Field>
        <Field label="Outline">
          <input type="checkbox" className="size-4 justify-self-start accent-accent" checked={caption.outlineColor !== undefined} onChange={(e) => outline(e.target.checked)} />
        </Field>
        {caption.outlineColor !== undefined && (
          <Field label="Outline colour">
            <input type="color" value={caption.outlineColor.slice(0, 7)} onChange={(e) => set({ outlineColor: e.target.value })} />
          </Field>
        )}
      </>
    );
  } else {
    const cue = value as AudioCue;
    const source = audioFrames(cue.assetId);
    const trim = cue.trimStartFrames ?? 0;
    const short = source !== undefined && (trim >= source || (!cue.loop && trim + cue.durationFrames > source));
    body = (
      <>
        <p className="text-xs text-neutral-400">{item.list === 'episode' ? 'Episode-wide' : 'Scene'} sound</p>
        {timing}
        <Select label="Sound" value={cue.assetId} options={assets.filter((a) => a.type === 'audio').map((a) => a.id)} commit={(assetId) => set({ assetId })} />
        <Select label="Bus" value={cue.bus} options={BUSES.map((b) => [b, BUS_LABEL[b]] as [string, string])} commit={(bus) => set({ bus })} />
        <NumberField label="Volume dB" value={cue.gainDb ?? 0} min={-60} max={12} step={0.5} commit={(gainDb) => set({ gainDb })} />
        <NumberField label="Trim start" value={trim} min={0} max={Math.max(0, (source ?? 1) - 1)} commit={(n) => set({ trimStartFrames: Math.round(n) })} />
        <NumberField label="Fade in" value={cue.fadeInFrames ?? 0} min={0} max={cue.durationFrames - (cue.fadeOutFrames ?? 0)} commit={(n) => set({ fadeInFrames: Math.round(n) })} />
        <NumberField label="Fade out" value={cue.fadeOutFrames ?? 0} min={0} max={cue.durationFrames - (cue.fadeInFrames ?? 0)} commit={(n) => set({ fadeOutFrames: Math.round(n) })} />
        <Field label="Loop">
          <input type="checkbox" className="size-4 justify-self-start accent-accent" checked={cue.loop ?? false} onChange={(e) => set({ loop: e.target.checked })} />
        </Field>
        {source !== undefined && <p className="text-xs text-neutral-500">Source length: {source} frames.</p>}
        {short && <Note>The source is too short for this cue. Shorten it, lower the trim, or turn on Loop.</Note>}
      </>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm font-semibold">{item.id}</h2>
        <Button onClick={close}>Scene</Button>
      </div>
      {body}
    </div>
  );
}
