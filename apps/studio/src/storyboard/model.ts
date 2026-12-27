/** Pure edits of a storyboard draft. Every function returns new data. */
import type {
  AssetAddition, AudioCue, Character, CharacterAddition, PackageDocuments, Scene, SceneDraft, StoryboardNote,
  SoundAddition,
} from '@cas/contracts';

export interface Draft {
  scenes: SceneDraft[];
  audio: AudioCue[];
  storyboard: Record<string, StoryboardNote>;
  characters: CharacterAddition[];
  assets: AssetAddition[];
  sounds: SoundAddition[];
}
export type Plane = Scene['planes'][number];
export type Element = Plane['elements'][number];
export type Role = Plane['role'];
export type Stage = PackageDocuments['manifest']['stage'];

const ROLES: Role[] = ['background', 'far', 'mid', 'character', 'foreground', 'overlay'];
const PARALLAX: Record<Role, number> = { background: 0.2, far: 0.5, mid: 0.8, character: 1, foreground: 1.3, overlay: 0 };

/** Array.prototype.splice on a copy. */
function spliced<T>(list: readonly T[], start: number, remove: number, ...add: T[]): T[] {
  const copy = [...list];
  copy.splice(start, remove, ...add);
  return copy;
}

export function uniqueId(wanted: string, used: ReadonlySet<string>): string {
  const base = wanted.slice(0, 56);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

export const elementsOf = (scene: Scene): Element[] => scene.planes.flatMap((p) => p.elements);
export const totalFrames = (scenes: readonly SceneDraft[]) => scenes.reduce((sum, s) => sum + s.data.durationFrames, 0);

export function updateScene(draft: Draft, id: string, change: (scene: Scene) => Scene): Draft {
  return { ...draft, scenes: draft.scenes.map((s) => (s.data.id === id ? { ...s, data: change(s.data) } : s)) };
}

export function updateElement(scene: Scene, id: string, change: (element: Element) => Element): Scene {
  return { ...scene, planes: scene.planes.map((p) => ({ ...p, elements: p.elements.map((e) => (e.id === id ? change(e) : e)) })) };
}

export function addScene(draft: Draft, stage: Stage, fps: number, after: string): { draft: Draft; id: string } {
  const id = uniqueId('scene', new Set(draft.scenes.map((s) => s.data.id)));
  const data: Scene = {
    schemaVersion: '1.0.0', id, durationFrames: 3 * fps, backgroundColor: '#101418',
    camera: { x: stage.width / 2, y: stage.height / 2, zoom: 1 },
    planes: (['background', 'character', 'foreground'] as const).map((role) => ({ id: role, role, parallax: PARALLAX[role], elements: [] })),
    cues: [], captions: [], audio: [],
  };
  const at = draft.scenes.findIndex((s) => s.data.id === after);
  return { id, draft: { ...draft, scenes: spliced(draft.scenes, at < 0 ? draft.scenes.length : at + 1, 0, { data }) } };
}

export function duplicateScene(draft: Draft, sceneId: string): { draft: Draft; id: string } {
  const at = draft.scenes.findIndex((s) => s.data.id === sceneId);
  const source = draft.scenes[at]!;
  const id = uniqueId(`${sceneId}-copy`, new Set(draft.scenes.map((s) => s.data.id)));
  const copy = structuredClone(source);
  copy.data.id = id;
  // Audio cue ids are unique across the whole package.
  const used = new Set([...draft.audio, ...draft.scenes.flatMap((s) => s.data.audio)].map((a) => a.id));
  copy.data.audio = copy.data.audio.map((cue) => {
    const next = uniqueId(`${cue.id}-copy`, used);
    used.add(next);
    return { ...cue, id: next };
  });
  const note = draft.storyboard[sceneId];
  return {
    id,
    draft: {
      ...draft,
      scenes: spliced(draft.scenes, at + 1, 0, copy),
      storyboard: { ...draft.storyboard, [id]: { title: `${note?.title || sceneId} copy`.slice(0, 200), description: note?.description ?? '' } },
    },
  };
}

export function deleteScene(draft: Draft, sceneId: string): Draft {
  const { [sceneId]: _, ...storyboard } = draft.storyboard;
  return { ...draft, storyboard, scenes: draft.scenes.filter((s) => s.data.id !== sceneId) };
}

export function moveScene(draft: Draft, from: number, to: number): Draft {
  if (to < 0 || to >= draft.scenes.length || from === to) return draft;
  const scene = draft.scenes[from]!;
  return { ...draft, scenes: spliced(spliced(draft.scenes, from, 1), to, 0, scene) };
}

export function setTransition(draft: Draft, sceneId: string, side: 'transitionIn' | 'transitionOut', frames: number): Draft {
  return {
    ...draft,
    scenes: draft.scenes.map((s) => (s.data.id === sceneId
      ? { ...s, [side]: frames > 0 ? { type: 'fade', durationFrames: frames } : { type: 'cut' } }
      : s)),
  };
}

/** Adds an element to the plane of `role`, creating that plane if the scene has none. */
export function addElement(scene: Scene, role: Role, element: Element): Scene {
  let planes = scene.planes;
  let target = planes.find((p) => p.role === role);
  if (!target) {
    target = { id: uniqueId(role, new Set(planes.map((p) => p.id))), role, parallax: PARALLAX[role], elements: [] };
    const at = planes.findIndex((p) => ROLES.indexOf(p.role) > ROLES.indexOf(role));
    planes = spliced(planes, at < 0 ? planes.length : at, 0, target);
  }
  const id = target.id;
  return { ...scene, planes: planes.map((p) => (p.id === id ? { ...p, elements: [...p.elements, element] } : p)) };
}

export const newElementId = (scene: Scene, wanted: string) => uniqueId(wanted, new Set(elementsOf(scene).map((e) => e.id)));

export const cuesOf = (scene: Scene, elementId: string): Scene['cues'] =>
  scene.cues.filter((c) => 'elementId' in c.target && c.target.elementId === elementId);

export function removeElement(scene: Scene, id: string): Scene {
  return {
    ...scene,
    planes: scene.planes.map((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) })),
    cues: scene.cues.filter((c) => !('elementId' in c.target && c.target.elementId === id)),
  };
}

/** Paint order inside a plane: later is in front. */
export function reorderElement(scene: Scene, id: string, step: 1 | -1): Scene {
  return {
    ...scene,
    planes: scene.planes.map((p) => {
      const at = p.elements.findIndex((e) => e.id === id);
      const to = at + step;
      if (at < 0 || to < 0 || to >= p.elements.length) return p;
      return { ...p, elements: spliced(spliced(p.elements, at, 1), to, 0, p.elements[at]!) };
    }),
  };
}

export function moveToPlane(scene: Scene, id: string, planeId: string): Scene {
  const element = elementsOf(scene).find((e) => e.id === id);
  if (!element) return scene;
  return {
    ...scene,
    planes: scene.planes.map((p) => {
      const others = p.elements.filter((e) => e.id !== id);
      return { ...p, elements: p.id === planeId ? [...others, element] : others };
    }),
  };
}

const startCue = (scene: Scene, elementId: string, partId: string) => scene.cues.find((c) =>
  c.type === 'set' && c.property === 'variant' && c.startFrame === 0 && c.target.elementId === elementId && c.target.partId === partId);

export function startVariant(scene: Scene, elementId: string, partId: string): string {
  const cue = startCue(scene, elementId, partId);
  return cue?.type === 'set' ? String(cue.to) : '';
}

/** A costume or part variant for this instance only: a `set variant` cue at frame 0. */
export function setStartVariant(scene: Scene, elementId: string, partId: string, variant: string): Scene {
  const old = startCue(scene, elementId, partId);
  const cues = scene.cues.filter((c) => c !== old);
  if (variant) {
    const id = old?.id ?? uniqueId(`start-${partId}`, new Set(scene.cues.map((c) => c.id)));
    cues.push({ id, type: 'set', target: { elementId, partId }, property: 'variant', startFrame: 0, to: variant });
  }
  return { ...scene, cues };
}

/** Timed items that reach past the end of the scene. */
export function overflowing(scene: Scene): number {
  const D = scene.durationFrames;
  return [...scene.cues, ...scene.captions, ...scene.audio]
    .filter((c) => c.startFrame >= D || c.startFrame + ('durationFrames' in c ? c.durationFrames : 0) > D).length;
}

export function fitAudio(cues: readonly AudioCue[], limit: number): AudioCue[] {
  return cues.filter((c) => c.startFrame < limit).map((c) => {
    if (c.startFrame + c.durationFrames <= limit) return c;
    const durationFrames = limit - c.startFrame;
    const fadeInFrames = Math.min(c.fadeInFrames ?? 0, durationFrames);
    const fadeOutFrames = Math.min(c.fadeOutFrames ?? 0, durationFrames - fadeInFrames);
    return {
      ...c, durationFrames,
      ...(c.fadeInFrames === undefined ? {} : { fadeInFrames }),
      ...(c.fadeOutFrames === undefined ? {} : { fadeOutFrames }),
    };
  });
}

/** Removes or shortens what lies past the end. Only run when the user asks. */
export function trimScene(scene: Scene): Scene {
  const D = scene.durationFrames;
  const fit = <T extends { startFrame: number; durationFrames?: number }>(list: T[]): T[] => list
    .filter((c) => c.startFrame < D)
    .map((c) => (c.durationFrames !== undefined && c.startFrame + c.durationFrames > D ? { ...c, durationFrames: D - c.startFrame } : c));
  return { ...scene, cues: fit(scene.cues), captions: fit(scene.captions), audio: fitAudio(scene.audio, D) };
}

const canonical = (value: unknown): string => JSON.stringify(value, (_, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);

/** Whether a package character is exactly this library version: same definition and same art. */
export function sameAsLibrary(
  inPackage: Character, packageHashes: ReadonlyMap<string, string>, definition: Character, libraryHashes: Record<string, string>,
): boolean {
  const byContent = (c: Character, hash: (id: string) => string | undefined) => canonical({
    ...c,
    parts: c.parts.map((p) => ({ ...p, variants: Object.fromEntries(Object.entries(p.variants).map(([name, id]) => [name, hash(id) ?? id])) })),
  });
  return byContent(inPackage, (id) => packageHashes.get(id)) === byContent(definition, (id) => libraryHashes[id]);
}

/**
 * Adds a recording as another voice-over clip on a scene (ADR-013). Existing narration
 * clips are preserved. A scene that is too short gets longer; it is never shortened.
 * Looping sounds that lasted to the end of the scene or episode keep doing so.
 */
export function addVoiceOver(draft: Draft, sceneId: string, sound: SoundAddition, frames: number, startFrame: number): Draft {
  const scene = draft.scenes.find((s) => s.data.id === sceneId)?.data;
  if (!scene) return draft;
  const before = scene.durationFrames;
  const durationFrames = Math.max(before, startFrame + frames);
  const total = totalFrames(draft.scenes);
  const stretch = (cue: AudioCue, end: number, by: number): AudioCue =>
    (cue.loop && cue.startFrame + cue.durationFrames === end ? { ...cue, durationFrames: cue.durationFrames + by } : cue);

  const used = new Set([...draft.audio, ...draft.scenes.flatMap((s) => s.data.audio)].map((a) => a.id));
  const cue: AudioCue = {
    id: uniqueId(`vo-${sceneId}`, used), assetId: sound.id, bus: 'narration', startFrame, durationFrames: frames,
  };
  const next = updateScene(draft, sceneId, (s) => ({
    ...s,
    durationFrames,
    audio: [...s.audio.map((a) => stretch(a, before, durationFrames - before)), cue],
  }));
  return {
    ...next,
    audio: next.audio.map((a) => stretch(a, total, durationFrames - before)),
    sounds: [...next.sounds.filter((s) => s.id !== sound.id), sound],
  };
}

/**
 * Adds a library sound as a cue on the sfx bus. The scene keeps its length: a sound
 * that is too long is cut at the end, and a loop fills the rest of the scene.
 */
export function addSfx(
  draft: Draft, sceneId: string, sound: SoundAddition, frames: number, startFrame: number, gainDb: number, loop: boolean,
): Draft {
  const scene = draft.scenes.find((s) => s.data.id === sceneId)?.data;
  if (!scene || startFrame < 0 || startFrame >= scene.durationFrames) return draft;
  const room = scene.durationFrames - startFrame;
  const used = new Set([...draft.audio, ...draft.scenes.flatMap((s) => s.data.audio)].map((a) => a.id));
  const cue: AudioCue = {
    id: uniqueId(`sfx-${sceneId}`, used), assetId: sound.id, bus: 'sfx', startFrame,
    durationFrames: loop ? room : Math.min(frames, room),
    ...(gainDb ? { gainDb } : {}),
    ...(loop ? { loop } : {}),
  };
  const next = updateScene(draft, sceneId, (s) => ({ ...s, audio: [...s.audio, cue] }));
  return { ...next, sounds: [...next.sounds.filter((s) => s.id !== sound.id), sound] };
}
