import { expandCues, type Channels, type Character, type CharacterPart, Issue, Manifest, PackageDocuments, Plane, RenderProfile, Scene, SceneElement } from '@cas/contracts';
import type { AssetResolver } from './assets.js';
import { RuntimeError } from './errors.js';

export type Transition = NonNullable<Manifest['scenes'][number]['transitionIn']>;

export interface ElementRef {
  readonly plane: Plane;
  readonly element: SceneElement;
}

export interface RuntimeScene {
  readonly id: string;
  readonly index: number;
  /** Global frame of local frame 0. */
  readonly startFrame: number;
  readonly durationFrames: number;
  readonly transitionIn: Transition;
  readonly transitionOut: Transition;
  readonly data: Scene;
  readonly elements: ReadonlyMap<string, ElementRef>;
  /** Cues expanded and sorted per channel. */
  readonly channels: Channels;
}

export interface RuntimeCharacter {
  readonly id: string;
  readonly data: Character;
  readonly root: CharacterPart;
  readonly parts: ReadonlyMap<string, CharacterPart>;
  /** Every parent comes before its children. Use for transforms. */
  readonly hierarchyOrder: readonly CharacterPart[];
  /** Back to front. Use for painting. */
  readonly drawOrder: readonly CharacterPart[];
}

export interface RuntimePackage {
  readonly manifest: Manifest;
  readonly renderProfile: RenderProfile;
  readonly fps: number;
  readonly totalFrames: number;
  readonly scenes: readonly RuntimeScene[];
  readonly characters: ReadonlyMap<string, RuntimeCharacter>;
  readonly assets: AssetResolver;
  readonly warnings: readonly Issue[];
  scene(id: string): RuntimeScene;
  character(id: string): RuntimeCharacter;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function buildCharacter(data: Character): RuntimeCharacter {
  const root = data.parts.find((p) => p.parentId === null)!;
  const hierarchyOrder = [root];
  for (let i = 0; i < hierarchyOrder.length; i++) {
    const parent = hierarchyOrder[i]!;
    hierarchyOrder.push(...data.parts.filter((p) => p.parentId === parent.id));
  }
  return Object.freeze({
    id: data.id,
    data,
    root,
    parts: new Map(data.parts.map((p) => [p.id, p])),
    hierarchyOrder: Object.freeze(hierarchyOrder),
    drawOrder: Object.freeze([...data.parts].sort((a, b) => a.drawOrder - b.drawOrder)),
  });
}

/** Expects documents that already passed validateDocuments. */
export function buildModel(documents: PackageDocuments, assets: AssetResolver, warnings: readonly Issue[]): RuntimePackage {
  const { manifest, renderProfile } = deepFreeze(documents);
  const characters = new Map(documents.characters.map((c) => [c.id, buildCharacter(c)]));
  let startFrame = 0;
  const scenes = documents.scenes.map((data, index): RuntimeScene => {
    const entry = manifest.scenes[index]!;
    const elements = new Map(data.planes.flatMap((plane) => plane.elements.map((element) => [element.id, { plane, element }] as const)));
    const channels = expandCues(data.cues, (id) => {
      const element = elements.get(id)?.element;
      return element?.type === 'character' ? characters.get(element.characterId)?.data : undefined;
    });
    const scene = Object.freeze({
      id: data.id,
      index,
      startFrame,
      durationFrames: data.durationFrames,
      transitionIn: entry.transitionIn ?? { type: 'cut' as const },
      transitionOut: entry.transitionOut ?? { type: 'cut' as const },
      data,
      elements,
      channels,
    });
    startFrame += data.durationFrames;
    return scene;
  });
  const sceneById = new Map(scenes.map((s) => [s.id, s]));

  return Object.freeze({
    manifest,
    renderProfile,
    fps: manifest.fps,
    totalFrames: startFrame,
    scenes: Object.freeze(scenes),
    characters,
    assets,
    warnings: deepFreeze([...warnings]),
    scene(id: string) {
      const found = sceneById.get(id);
      if (!found) throw new RuntimeError('SCENE_NOT_FOUND', `Unknown scene "${id}"`);
      return found;
    },
    character(id: string) {
      const found = characters.get(id);
      if (!found) throw new RuntimeError('CHARACTER_NOT_FOUND', `Unknown character "${id}"`);
      return found;
    },
  });
}
