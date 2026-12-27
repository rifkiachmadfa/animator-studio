/**
 * Pure timeline edits over a storyboard draft. Time is integer frames only. These
 * edit the existing Package 1.0 cues, captions and audio; no new cue type exists.
 */
import {
  channelKey, expandCues, findCueConflicts, own,
  type AudioCue, type Caption, type ChannelValue, type Character, type Cue, type Scene,
} from '@cas/contracts';
import { elementsOf, totalFrames, uniqueId, updateScene, type Draft } from '../model.js';

/** `sound` is scene audio (local frames); `episode` is manifest audio (global frames). */
export type ItemList = 'cue' | 'caption' | 'sound' | 'episode';
export interface ItemRef { list: ItemList; id: string }
export type TimedItem = Cue | Caption | AudioCue;
export type Edge = 'move' | 'start' | 'end';

export interface Block {
  ref: ItemRef;
  /** In frames of the selected scene; may be outside it for episode audio. */
  start: number;
  /** Null for instant cues. */
  duration: number | null;
  label: string;
}
export interface Row { key: string; label: string; blocks: Block[] }
export interface PackageAsset { id: string; type: string; path: string }
export type Result = { draft: Draft; ref: ItemRef } | { error: string };

export const EASINGS = ['linear', 'quad-in', 'quad-out', 'quad-in-out', 'cubic-in', 'cubic-out', 'cubic-in-out', 'sine-in-out'] as const;
export const BUSES = ['narration', 'music', 'sfx'] as const;
export const BUS_LABEL: Record<AudioCue['bus'], string> = { narration: 'Voice-over', music: 'Music', sfx: 'SFX' };
/** Ranges of PACKAGE_SPEC section 2. */
export const RANGES: Record<string, [min: number, max: number, step: number]> = {
  x: [-100000, 100000, 1], y: [-100000, 100000, 1], rotation: [-36000, 36000, 1],
  scaleX: [-100, 100, 0.05], scaleY: [-100, 100, 0.05], opacity: [0, 1, 0.05], zoom: [0.25, 4, 0.05], blur: [0, 64, 1],
};

export const durationOf = (item: TimedItem): number | null => ('durationFrames' in item ? item.durationFrames : null);

export const characterLookup = (scene: Scene, characters: readonly Character[]) => (elementId: string) => {
  const element = elementsOf(scene).find((e) => e.id === elementId);
  return element?.type === 'character' ? characters.find((c) => c.id === element.characterId) : undefined;
};

export const sceneOffset = (draft: Draft, sceneId: string) =>
  draft.scenes.slice(0, draft.scenes.findIndex((s) => s.data.id === sceneId)).reduce((sum, s) => sum + s.data.durationFrames, 0);

interface Access {
  value: TimedItem;
  /** Frames available on this item's own timeline. */
  limit: number;
  /** Local frame 0 of the scene on this item's timeline. */
  offset: number;
  list: readonly TimedItem[];
  write(list: TimedItem[]): Draft;
}

const listOf = (scene: Scene, list: ItemList): readonly TimedItem[] =>
  list === 'cue' ? scene.cues : list === 'caption' ? scene.captions : scene.audio;

export function access(draft: Draft, sceneId: string, ref: ItemRef): Access | undefined {
  const scene = draft.scenes.find((s) => s.data.id === sceneId)?.data;
  if (!scene) return undefined;
  if (ref.list === 'episode') {
    const value = draft.audio.find((a) => a.id === ref.id);
    return value && {
      value, limit: totalFrames(draft.scenes), offset: sceneOffset(draft, sceneId), list: draft.audio,
      write: (list) => ({ ...draft, audio: list as AudioCue[] }),
    };
  }
  const list = listOf(scene, ref.list);
  const value = list.find((c) => c.id === ref.id);
  const key = ref.list === 'cue' ? 'cues' : ref.list === 'caption' ? 'captions' : 'audio';
  return value && {
    value, limit: scene.durationFrames, offset: 0, list,
    write: (next) => updateScene(draft, sceneId, (s) => ({ ...s, [key]: next }) as Scene),
  };
}

export function replaceItem(draft: Draft, sceneId: string, ref: ItemRef, next: TimedItem | null): Draft {
  const found = access(draft, sceneId, ref);
  if (!found) return draft;
  return found.write(found.list.flatMap((c) => (c.id === ref.id ? (next ? [next] : []) : [c])));
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** Moves an item or one of its edges by whole frames. The other edge stays put. */
export function dragItem(draft: Draft, sceneId: string, ref: ItemRef, edge: Edge, delta: number): Draft {
  const found = access(draft, sceneId, ref);
  const frames = Math.round(delta);
  if (!found || frames === 0) return draft;
  const { value, limit } = found;
  const duration = durationOf(value);
  const fades = 'assetId' in value ? (value.fadeInFrames ?? 0) + (value.fadeOutFrames ?? 0) : 0;
  const shortest = Math.max(1, fades);
  let next: TimedItem;
  if (edge === 'move' || duration === null) {
    next = { ...value, startFrame: clamp(value.startFrame + frames, 0, limit - (duration ?? 1)) };
  } else if (edge === 'end') {
    next = { ...value, durationFrames: clamp(duration + frames, shortest, limit - value.startFrame) } as TimedItem;
  } else {
    const end = value.startFrame + duration;
    const startFrame = clamp(value.startFrame + frames, 0, end - shortest);
    next = { ...value, startFrame, durationFrames: end - startFrame } as TimedItem;
  }
  return replaceItem(draft, sceneId, ref, next);
}

/** The first start at or after `from` where the cue shares no channel time with another. */
function freeStart(scene: Scene, characters: readonly Character[], cue: Cue, from: number): number | null {
  const characterOf = characterLookup(scene, characters);
  const length = durationOf(cue) ?? 1;
  let start = from;
  while (start + length <= scene.durationFrames) {
    const hit = findCueConflicts(expandCues([...scene.cues, { ...cue, startFrame: start }], characterOf))
      .find((c) => c.cueIds.includes(cue.id));
    if (!hit) return start;
    const other = scene.cues.find((c) => hit.cueIds.includes(c.id) && c.id !== cue.id);
    start = Math.max(start + 1, other ? other.startFrame + (durationOf(other) ?? 1) : start + 1);
  }
  return null;
}

function itemIds(draft: Draft, scene: Scene, list: ItemList): Set<string> {
  // Audio cue ids are unique across the whole package.
  if (list === 'sound' || list === 'episode') {
    return new Set([...draft.audio, ...draft.scenes.flatMap((s) => s.data.audio)].map((a) => a.id));
  }
  return new Set(listOf(scene, list).map((c) => c.id));
}

function insert(draft: Draft, sceneId: string, list: ItemList, item: TimedItem): Result {
  const ref = { list, id: item.id };
  if (list === 'episode') return { ref, draft: { ...draft, audio: [...draft.audio, item as AudioCue] } };
  const key = list === 'cue' ? 'cues' : list === 'caption' ? 'captions' : 'audio';
  return { ref, draft: updateScene(draft, sceneId, (s) => ({ ...s, [key]: [...listOf(s, list), item] }) as Scene) };
}

export function duplicateItem(draft: Draft, sceneId: string, ref: ItemRef, characters: readonly Character[]): Result {
  const found = access(draft, sceneId, ref);
  const scene = draft.scenes.find((s) => s.data.id === sceneId)?.data;
  if (!found || !scene) return { error: 'That item no longer exists.' };
  const id = uniqueId(`${ref.id}-copy`, itemIds(draft, scene, ref.list));
  const after = found.value.startFrame + (durationOf(found.value) ?? 1);
  if (ref.list === 'cue') {
    const copy = { ...structuredClone(found.value as Cue), id };
    const start = freeStart(scene, characters, copy, after);
    return start === null
      ? { error: 'There is no free room after this cue on the same channel.' }
      : insert(draft, sceneId, 'cue', { ...copy, startFrame: start });
  }
  if (after + (durationOf(found.value) ?? 1) > found.limit) return { error: 'There is no room after this item.' };
  return insert(draft, sceneId, ref.list, { ...structuredClone(found.value), id, startFrame: after });
}

/* ---------- Creating cues ---------- */

export interface Option { value: string; label: string }

export function targetOptions(scene: Scene, characters: readonly Character[]): Option[] {
  const characterOf = characterLookup(scene, characters);
  return [
    { value: 'camera', label: 'Camera' },
    ...scene.planes.map((p) => ({ value: `plane:${p.id}`, label: `Plane ${p.id}` })),
    ...elementsOf(scene).flatMap((e) => [
      { value: `element:${e.id}`, label: `${e.type === 'character' ? 'Character' : 'Element'} ${e.id}` },
      ...(characterOf(e.id)?.parts.map((p) => ({ value: `part:${e.id}:${p.id}`, label: `Part ${e.id} / ${p.id}` })) ?? []),
    ]),
    { value: 'caption', label: 'Caption' },
    { value: 'sound', label: 'Scene sound' },
    { value: 'episode', label: 'Episode-wide sound' },
  ];
}

const TRANSFORM = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity'];

export function kindOptions(scene: Scene, characters: readonly Character[], target: string): Option[] {
  const [kind, id = '', partId = ''] = target.split(':');
  const plain = (names: readonly string[]) => names.map((value) => ({ value, label: value }));
  if (kind === 'camera') return plain(['x', 'y', 'zoom']);
  if (kind === 'plane') return plain(['opacity', 'blur']);
  if (kind === 'caption') return [{ value: 'caption', label: 'Caption' }];
  if (kind === 'sound' || kind === 'episode') return BUSES.map((value) => ({ value, label: BUS_LABEL[value] }));
  const character = characterLookup(scene, characters)(id);
  if (kind === 'part') {
    const part = character?.parts.find((p) => p.id === partId);
    return plain([...TRANSFORM, ...(part && Object.keys(part.variants).length > 1 ? ['variant'] : [])]);
  }
  return [
    ...(character && Object.keys(character.poses).length ? [{ value: 'pose', label: 'Pose' }] : []),
    ...(character && Object.keys(character.expressions).length ? [{ value: 'expression', label: 'Expression' }] : []),
    ...plain([...TRANSFORM, 'visible']),
  ];
}

/** The value a channel holds just before `frame`, so a new cue starts without a jump. */
function valueBefore(scene: Scene, characters: readonly Character[], key: string, base: ChannelValue, frame: number): ChannelValue {
  const cues = expandCues(scene.cues, characterLookup(scene, characters)).get(key) ?? [];
  return cues.filter((c) => c.startFrame < frame).at(-1)?.to ?? base;
}

export interface AddContext {
  draft: Draft;
  sceneId: string;
  target: string;
  kind: string;
  playhead: number;
  fps: number;
  stageHeight: number;
  characters: readonly Character[];
  assets: readonly PackageAsset[];
  /** Source length of an audio asset in frames; undefined if it cannot be read. */
  audioFrames(assetId: string): number | undefined;
}

export function addItem({ draft, sceneId, target, kind, playhead, fps, stageHeight, characters, assets, audioFrames }: AddContext): Result {
  const scene = draft.scenes.find((s) => s.data.id === sceneId)?.data;
  if (!scene) return { error: 'No scene is selected.' };
  const [type = '', id = '', partId = ''] = target.split(':');
  const from = clamp(Math.round(playhead), 0, scene.durationFrames - 1);

  if (type === 'caption') {
    const font = assets.find((a) => a.type === 'font');
    if (!font) return { error: 'This package has no font asset, so it cannot hold captions.' };
    const cue: Caption = {
      id: uniqueId('caption', itemIds(draft, scene, 'caption')), startFrame: from,
      durationFrames: Math.min(2 * fps, scene.durationFrames - from), text: 'Caption', fontAssetId: font.id,
      fontSize: 48, color: '#ffffff', outlineColor: '#000000', y: Math.round(stageHeight * 0.7),
    };
    return insert(draft, sceneId, 'caption', cue);
  }

  if (type === 'sound' || type === 'episode') {
    const asset = assets.find((a) => a.type === 'audio');
    const source = asset && audioFrames(asset.id);
    if (!asset || !source) return { error: 'This package has no readable audio asset. Import a package that contains the sound.' };
    const start = type === 'episode' ? sceneOffset(draft, sceneId) + from : from;
    const limit = type === 'episode' ? totalFrames(draft.scenes) : scene.durationFrames;
    const cue: AudioCue = {
      id: uniqueId(kind, itemIds(draft, scene, type)), assetId: asset.id, bus: kind as AudioCue['bus'],
      startFrame: start, durationFrames: Math.max(1, Math.min(source, limit - start)),
    };
    return insert(draft, sceneId, type, cue);
  }

  const cueId = uniqueId(`${kind.toLowerCase()}-cue`, itemIds(draft, scene, 'cue'));
  const durationFrames = Math.max(1, Math.min(fps, scene.durationFrames - from));
  const character = characterLookup(scene, characters)(id);
  let cue: Cue;
  if (kind === 'pose') {
    cue = { id: cueId, type: 'pose', target: { elementId: id }, pose: Object.keys(character!.poses)[0]!, startFrame: from, durationFrames, easing: 'sine-in-out' };
  } else if (kind === 'expression') {
    cue = { id: cueId, type: 'expression', target: { elementId: id }, expression: Object.keys(character!.expressions)[0]!, startFrame: from };
  } else {
    let address: object;
    let key: string;
    let base: ChannelValue;
    if (type === 'camera') {
      address = { camera: true };
      key = channelKey.camera(kind);
      base = scene.camera[kind as 'x' | 'y' | 'zoom'];
    } else if (type === 'plane') {
      const plane = scene.planes.find((p) => p.id === id)!;
      address = { planeId: id };
      key = channelKey.plane(id, kind);
      base = kind === 'blur' ? plane.blur ?? 0 : plane.opacity ?? 1;
    } else if (type === 'element') {
      const element = elementsOf(scene).find((e) => e.id === id)! as unknown as Record<string, ChannelValue | undefined>;
      address = { elementId: id };
      key = channelKey.element(id, kind);
      base = element[kind] ?? (kind === 'visible' ? true : kind === 'rotation' || kind === 'x' || kind === 'y' ? 0 : 1);
    } else {
      const element = elementsOf(scene).find((e) => e.id === id)!;
      const part = character!.parts.find((p) => p.id === partId)!;
      const chosen = element.type === 'character' ? element : undefined;
      const pose = own(own(character!.poses, chosen?.pose ?? ''), partId) as Record<string, number> | undefined;
      address = { elementId: id, partId };
      key = channelKey.part(id, partId, kind);
      base = kind === 'variant' ? own(own(character!.expressions, chosen?.expression ?? ''), partId) ?? part.defaultVariant
        : kind === 'opacity' ? 1 : pose?.[kind] ?? (kind.startsWith('scale') ? 1 : 0);
    }
    const held = valueBefore(scene, characters, key, base, from);
    cue = (kind === 'visible' || kind === 'variant'
      ? { id: cueId, type: 'set', target: address, property: kind, startFrame: from, to: kind === 'visible' ? !held : held }
      : { id: cueId, type: 'tween', target: address, property: kind, startFrame: from, durationFrames, to: held, easing: 'sine-in-out' }) as Cue;
  }
  const start = freeStart(scene, characters, cue, from);
  if (start === null) return { error: 'There is no free room on this channel at or after the playhead.' };
  return insert(draft, sceneId, 'cue', { ...cue, startFrame: start });
}

/* ---------- Tracks ---------- */

function describe(cue: Cue): string {
  if (cue.type === 'pose') return `pose ${cue.pose}`;
  if (cue.type === 'expression') return `expression ${cue.expression}`;
  return `${cue.property} ${typeof cue.to === 'number' ? Math.round(cue.to * 100) / 100 : String(cue.to)}`;
}

/** One row per thing that has timed items. Empty tracks are not shown. */
export function rowsOf(draft: Draft, sceneId: string, dragged?: ItemRef): Row[] {
  const scene = draft.scenes.find((s) => s.data.id === sceneId)?.data;
  if (!scene) return [];
  const rows = new Map<string, Row & { order: string }>();
  const add = (order: string, label: string, block: Block) => {
    const row = rows.get(label) ?? { key: label, label, order, blocks: [] };
    row.blocks.push(block);
    rows.set(label, row);
  };
  const block = (list: ItemList, item: TimedItem, label: string, shift = 0): Block =>
    ({ ref: { list, id: item.id }, start: item.startFrame - shift, duration: durationOf(item), label });

  for (const cue of scene.cues) {
    const target = cue.target;
    const [order, label] = 'camera' in target ? ['0', `Camera ${cue.type === 'tween' || cue.type === 'set' ? cue.property : ''}`]
      : 'planeId' in target ? ['1', `Plane ${target.planeId}`]
      : cue.type === 'pose' ? ['2', `Pose: ${target.elementId}`]
      : cue.type === 'expression' ? ['3', `Expression: ${target.elementId}`]
      : 'partId' in target ? ['5', `${target.elementId} / ${target.partId}`]
      : ['4', `Move: ${target.elementId}`];
    add(order, label, block('cue', cue, describe(cue)));
  }
  for (const caption of scene.captions) add('6', 'Captions', block('caption', caption, caption.text));
  for (const cue of scene.audio) add(`7${BUSES.indexOf(cue.bus)}`, `${BUS_LABEL[cue.bus]} (scene)`, block('sound', cue, cue.assetId));
  const offset = sceneOffset(draft, sceneId);
  for (const cue of draft.audio) {
    const visible = cue.startFrame < offset + scene.durationFrames && cue.startFrame + cue.durationFrames > offset;
    if (visible || (dragged?.list === 'episode' && dragged.id === cue.id)) {
      add(`8${BUSES.indexOf(cue.bus)}`, `${BUS_LABEL[cue.bus]} (episode)`, block('episode', cue, cue.assetId, offset));
    }
  }
  return [...rows.values()].sort((a, b) => a.order.localeCompare(b.order) || a.label.localeCompare(b.label));
}

/** Cue ids that overlap another cue on one channel; saving is blocked while any exist. */
export function conflicting(scene: Scene, characters: readonly Character[]): Set<string> {
  return new Set(findCueConflicts(expandCues(scene.cues, characterLookup(scene, characters))).flatMap((c) => c.cueIds));
}
