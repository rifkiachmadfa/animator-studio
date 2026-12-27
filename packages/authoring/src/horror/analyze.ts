/**
 * Scene context from data that exists: the brief, animation cues, element names, captions.
 * Text only ever adds context, never a timed event. Nothing is invented.
 */
import type { Manifest, Scene } from '@cas/contracts';
import { TRIGGER_KINDS, type ContextKind, type Evidence, type SceneAnalysis, type SceneBrief, type SceneEvent } from './model.js';

type Entry = Manifest['scenes'][number];
type Cue = Scene['cues'][number];

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const has = (text: string, list: readonly string[]) => words(text).find((w) => list.includes(w));

const DOOR = ['door', 'pintu', 'gate', 'gerbang'];
const LIGHT = ['light', 'lights', 'lamp', 'lampu', 'glow', 'bulb', 'sconce'];
const FIGURE = ['ghost', 'apparition', 'creature', 'monster', 'figure', 'hantu', 'sosok'];
const STEP = ['step', 'walk', 'run'];
const TEXT: [ContextKind, readonly string[]][] = [
  ['abandoned-location', ['abandoned', 'terbengkalai', 'ditinggalkan', 'kosong']],
  ['empty-hallway', ['hallway', 'corridor', 'lorong', 'koridor']],
];
const OUTDOOR = ['forest', 'hutan', 'outdoor', 'outside', 'woods', 'kebun', 'luar'];
const NIGHT = ['night', 'midnight', 'malam'];

export function analyzeScene(scene: Scene, entry: Entry, fps: number, brief: SceneBrief = {}): SceneAnalysis {
  const D = scene.durationFrames;
  const notes: string[] = [];
  const contexts = new Map<ContextKind, Evidence[]>();
  const add = (kind: ContextKind, evidence: Evidence) => {
    const list = contexts.get(kind) ?? contexts.set(kind, []).get(kind)!;
    if (!list.some((e) => e.source === evidence.source && e.detail === evidence.detail)) list.push(evidence);
  };

  const elements = new Map(scene.planes.flatMap((p) => p.elements).map((e) => [e.id, e]));
  const nameOf = (id: string) => {
    const element = elements.get(id);
    return `${id} ${element?.type === 'image' ? element.assetId : ''}`;
  };
  const span = (c: Cue) => ({ frame: c.startFrame, endFrame: c.startFrame + ('durationFrames' in c ? c.durationFrames : 1) });
  const found: SceneEvent[] = [];
  const event = (kind: SceneEvent['kind'], key: string, frame: number, endFrame: number, detail: string) =>
    found.push({ key: `${kind}:${key}`, kind, frame, endFrame: Math.min(D, endFrame), trigger: false, evidence: { source: 'animation', detail } });

  for (const element of elements.values()) {
    if (element.type === 'character') add('character-presence', { source: 'element', detail: `character "${element.id}"` });
    const hallway = has(element.id, ['hallway', 'corridor', 'lorong', 'koridor']);
    if (hallway) add('empty-hallway', { source: 'element', detail: `element "${element.id}"` });
  }

  /** Runs of cues with at most `gap` frames between them. */
  const runs = (cues: Cue[], gap: number) => {
    const out: Cue[][] = [];
    let end = -Infinity;
    for (const c of [...cues].sort((a, b) => a.startFrame - b.startFrame || (a.id < b.id ? -1 : 1))) {
      if (c.startFrame - end > gap) out.push([]);
      out.at(-1)!.push(c);
      end = Math.max(end, span(c).endFrame);
    }
    return out;
  };

  const steps = new Map<string, Cue[]>();
  const flickers = new Map<string, Cue[]>();
  for (const cue of scene.cues) {
    const target = cue.target as { elementId?: string; planeId?: string; partId?: string };
    const { frame, endFrame } = span(cue);
    if (cue.type === 'pose' && target.elementId && has(cue.pose, STEP)) {
      (steps.get(target.elementId) ?? steps.set(target.elementId, []).get(target.elementId)!).push(cue);
    }
    if ((cue.type !== 'tween' && cue.type !== 'set') || target.partId) continue;
    const id = target.elementId ?? target.planeId;
    if (!id) continue;
    if (cue.type === 'set' && cue.property === 'opacity' && has(nameOf(id), LIGHT)) {
      (flickers.get(id) ?? flickers.set(id, []).get(id)!).push(cue);
    }
    if (!target.elementId) continue;
    if (has(nameOf(id), DOOR) && ['scaleX', 'rotation', 'x', 'visible'].includes(cue.property)) {
      event('door', cue.id, frame, endFrame, `cue "${cue.id}" moves "${id}"`);
    }
    if (has(nameOf(id), FIGURE)) {
      const element = elements.get(id);
      const appears = (cue.property === 'visible' && cue.to === true)
        || (cue.property === 'opacity' && element?.opacity === 0 && Number(cue.to) > 0);
      if (appears) event('presence', cue.id, frame, endFrame, `cue "${cue.id}" makes "${id}" appear`);
    }
  }
  for (const [id, cues] of steps) {
    for (const run of runs(cues, Math.round(fps / 2))) {
      event('footsteps', run[0]!.id, run[0]!.startFrame, Math.max(...run.map((c) => span(c).endFrame)), `walking poses of "${id}" from cue "${run[0]!.id}"`);
    }
  }
  for (const [id, cues] of flickers) {
    for (const run of runs(cues, Math.round(fps / 2))) {
      if (run.length >= 2) event('light-flicker', run[0]!.id, run[0]!.startFrame, run.at(-1)!.startFrame + 1, `"${id}" flickers from cue "${run[0]!.id}"`);
    }
  }

  const texts: [Evidence['source'], string][] = [
    ...(brief.description ? [['description', brief.description] as [Evidence['source'], string]] : []),
    ...scene.captions.map((c): [Evidence['source'], string] => ['caption', c.text]),
  ];
  for (const [source, text] of texts) {
    for (const [kind, list] of TEXT) {
      const word = has(text, list);
      if (word) add(kind, { source, detail: `the word "${word}"` });
    }
  }
  const all = texts.map(([, t]) => t).join(' ');
  if (has(all, OUTDOOR) && has(all, NIGHT)) add('outdoor-night', { source: 'description', detail: `"${has(all, OUTDOOR)}" and "${has(all, NIGHT)}"` });
  for (const [name, t] of [['in', entry.transitionIn], ['out', entry.transitionOut]] as const) {
    if (t?.type === 'fade') add('transition', { source: 'transition', detail: `fade ${name}` });
  }

  const events: SceneEvent[] = [];
  for (const e of brief.events ?? []) {
    if (!Number.isInteger(e.frame) || e.frame < 0 || e.frame >= D) {
      notes.push(`Brief event "${e.id}" is outside the scene and is not used.`);
      continue;
    }
    const length = Number.isInteger(e.durationFrames) && e.durationFrames! > 0 ? e.durationFrames! : fps;
    events.push({
      key: `brief:${e.id}`, kind: e.kind, frame: e.frame, endFrame: Math.min(D, e.frame + length),
      trigger: e.trigger === true && TRIGGER_KINDS.includes(e.kind),
      evidence: { source: 'brief', detail: `brief event "${e.id}"` },
    });
  }
  const ignored = found.filter((e) => brief.ignore?.includes(e.key));
  // A brief event replaces a detected one of the same kind at the same time.
  events.push(...found.filter((e) => !ignored.includes(e)
    && !events.some((b) => b.kind === e.kind && b.frame < e.endFrame && e.frame < b.endFrame)));
  events.sort((a, b) => a.frame - b.frame || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const fromEvent: Partial<Record<SceneEvent['kind'], ContextKind>> = {
    footsteps: 'footsteps', door: 'door-interaction', 'door-burst': 'door-interaction', object: 'object-interaction',
    presence: 'unseen-presence', discovery: 'discovery', chase: 'chase', 'creature-reveal': 'creature-encounter',
    attack: 'sudden-threat', jumpscare: 'sudden-threat',
  };
  for (const e of events) {
    const kind = fromEvent[e.kind];
    if (kind) add(kind, e.evidence);
    if (e.trigger) add('sudden-threat', e.evidence);
  }
  for (const kind of brief.contexts ?? []) add(kind, { source: 'brief', detail: 'chosen in the brief' });

  return {
    sceneId: scene.id, durationFrames: D, intensity: brief.intensity ?? 1, intensitySet: brief.intensity !== undefined,
    contexts: [...contexts].map(([kind, evidence]) => ({ kind, evidence })), events, ignored, notes,
  };
}
