/**
 * Cue expansion into channels (PACKAGE_SPEC section 10.1).
 * Shared by the validator and the evaluator so both apply the same rules.
 */
import type { Character, Cue, Scene } from './types.js';

export type ChannelValue = number | boolean | string;
export type Easing = Extract<Cue, { type: 'tween' }>['easing'];

interface Span {
  readonly cueId: string;
  readonly startFrame: number;
  /** Exclusive end of the occupied interval. */
  readonly end: number;
}
export type ChannelCue =
  | (Span & { readonly type: 'set'; readonly to: ChannelValue })
  | (Span & { readonly type: 'tween'; readonly to: number; readonly easing: Easing });

export type Channels = ReadonlyMap<string, readonly ChannelCue[]>;

// IDs cannot contain ":" "/" or ".", so these keys are unambiguous.
export const channelKey = {
  camera: (property: string) => `camera.${property}`,
  plane: (planeId: string, property: string) => `plane:${planeId}.${property}`,
  element: (elementId: string, property: string) => `element:${elementId}.${property}`,
  part: (elementId: string, partId: string, property: string) => `part:${elementId}/${partId}.${property}`,
};

export const POSE_PROPERTIES = ['x', 'y', 'rotation', 'scaleX', 'scaleY'] as const;
export const REST_POSE = Object.freeze({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 });

/** Own-property lookup: an ID such as "constructor" must not reach Object.prototype. */
export function own<T>(record: { readonly [key: string]: T } | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined;
}

/** Every part named by any pose, or by any expression. */
export function partDomain(entries: { readonly [name: string]: object }): string[] {
  return [...new Set(Object.values(entries).flatMap((entry) => Object.keys(entry)))].sort();
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Returns each channel's cues sorted by startFrame. The order of `cues` has no effect.
 * Cues with unresolved references are skipped; reference checks report them.
 */
export function expandCues(cues: Scene['cues'], characterOf: (elementId: string) => Character | undefined): Channels {
  const channels = new Map<string, ChannelCue[]>();
  const add = (key: string, cue: ChannelCue) => {
    const list = channels.get(key);
    if (list) list.push(cue);
    else channels.set(key, [cue]);
  };

  for (const cue of cues) {
    const { id: cueId, startFrame, target } = cue;
    if (cue.type === 'pose') {
      const elementId = cue.target.elementId;
      const character = characterOf(elementId);
      const pose = own(character?.poses, cue.pose);
      if (!character || !pose) continue;
      for (const partId of partDomain(character.poses)) {
        const values = { ...REST_POSE, ...own(pose, partId) };
        for (const property of POSE_PROPERTIES) {
          add(channelKey.part(elementId, partId, property), {
            type: 'tween', cueId, startFrame, end: startFrame + cue.durationFrames, to: values[property], easing: cue.easing,
          });
        }
      }
    } else if (cue.type === 'expression') {
      const elementId = cue.target.elementId;
      const character = characterOf(elementId);
      const expression = own(character?.expressions, cue.expression);
      if (!character || !expression) continue;
      for (const partId of partDomain(character.expressions)) {
        const variant = own(expression, partId) ?? character.parts.find((p) => p.id === partId)?.defaultVariant;
        if (variant === undefined) continue;
        add(channelKey.part(elementId, partId, 'variant'), { type: 'set', cueId, startFrame, end: startFrame + 1, to: variant });
      }
    } else {
      const key =
        'camera' in target ? channelKey.camera(cue.property)
        : 'planeId' in target ? channelKey.plane(target.planeId, cue.property)
        : 'partId' in target ? channelKey.part(target.elementId, target.partId, cue.property)
        : channelKey.element(target.elementId, cue.property);
      if (cue.type === 'set') add(key, { type: 'set', cueId, startFrame, end: startFrame + 1, to: cue.to });
      else add(key, { type: 'tween', cueId, startFrame, end: startFrame + cue.durationFrames, to: cue.to, easing: cue.easing });
    }
  }

  for (const list of channels.values()) list.sort((a, b) => a.startFrame - b.startFrame || compare(a.cueId, b.cueId));
  return channels;
}

export interface CueConflict {
  /** Cue ids in ascending order. */
  readonly cueIds: readonly [string, string];
  readonly channel: string;
}

/** Overlapping intervals on one channel (section 10.2). Each cue pair is reported once. */
export function findCueConflicts(channels: Channels): CueConflict[] {
  const found = new Map<string, CueConflict>();
  for (const channel of [...channels.keys()].sort(compare)) {
    const list = channels.get(channel)!;
    for (let i = 1; i < list.length; i++) {
      const previous = list[i - 1]!;
      const next = list[i]!;
      if (previous.end <= next.startFrame) continue;
      const cueIds = [previous.cueId, next.cueId].sort(compare) as [string, string];
      const key = cueIds.join('|');
      if (!found.has(key)) found.set(key, { cueIds, channel });
    }
  }
  return [...found.values()];
}
