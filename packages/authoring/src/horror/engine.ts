/**
 * The rules engine: the same input gives the same output. No random values, clock, network
 * or model. It only proposes new `sfx` cues; it changes no existing cue and no audio.
 *
 * Score: evidence (brief 70, animation 60, intensity alone 50), +10 per matching tag up to
 * 20, -15 over narration. Below 40 nothing is proposed.
 */
import { findPolyphonyExcess, MAX_SOUNDING_CUES, samplesPerFrame } from '@cas/audio';
import { validateDocuments } from '@cas/contracts';
import { AuthoringError } from '../errors.js';
import { sha256 } from '../hash.js';
import type { PackageFiles } from '../build.js';
import { searchSfx, type SfxSound } from '../sfx/catalog.js';
import { analyzeScene } from './analyze.js';
import { INTENSITY_NAMES, type ContextKind, type Recommendation, type SceneAnalysis, type SceneBrief, type SceneEvent, type Skipped } from './model.js';

export const RULES_VERSION = '1.0.0';

export interface SuggestOptions {
  briefs: Readonly<Record<string, SceneBrief>>;
  sounds: readonly SfxSound[];
  /** Breaks ties between equally good sounds. */
  seed?: string;
  /** Cues this engine's accepted suggestions already added; they are read from `accepted`. */
  excludeCueIds?: ReadonlySet<string>;
  /** Accepted suggestions: they count as existing sounds. */
  accepted?: readonly Recommendation[];
  /** Ids the user has decided on. They are not proposed again. */
  decidedIds?: ReadonlySet<string>;
}

export interface Suggestions {
  rulesVersion: string;
  analyses: SceneAnalysis[];
  recommendations: Recommendation[];
  skipped: Skipped[];
}

/** A sound that is or will be on the timeline, in global frames. */
interface Placed {
  start: number;
  end: number;
  loop: boolean;
  bus: string;
  sound: SfxSound | undefined;
}

interface Rule {
  name: string;
  priority: number;
  categories: readonly string[];
  require?: readonly string[];
  exclude?: readonly string[];
  wanted: readonly string[];
  kind: 'loop' | 'spot' | 'stinger';
  /** Peak level aimed for at intensity 3, dBFS. */
  peak: number;
  /** A spot that may move a little to stay clear of narration. */
  flexible?: boolean;
  /** Lowest intensity at which the sound is wanted. Default 1. */
  from?: number;
}

interface Request {
  rule: Rule;
  scene: number;
  analysis: SceneAnalysis;
  event: SceneEvent | undefined;
  /** Local frame. */
  start: number;
  reason: string;
}

const MAX_SPOTS = [1, 2, 3, 4, 4] as const;
const MAX_LOOPS = [1, 1, 2, 2, 2] as const;
const MAX_TOGETHER = [3, 4, 5, 6, 8] as const;
/** Seconds between the starts of atmospheric extras. */
const MIN_GAP = [1.5, 1.5, 1, 0.5, 0.5] as const;

const BED: Rule = { name: 'tension-bed', priority: 60, categories: ['atmosphere'], wanted: ['drone', 'tension', 'dark'], kind: 'loop', peak: -20 };
const AMBIENCE: Rule = { name: 'ambience', priority: 40, categories: ['ambience', 'nature'], wanted: [], kind: 'loop', peak: -26 };
const HEART: Rule = { name: 'heartbeat', priority: 50, categories: ['human'], require: ['heartbeat'], wanted: ['tension'], kind: 'loop', peak: -12 };
const STINGER: Rule = { name: 'stinger', priority: 100, categories: ['stinger'], wanted: ['shock', 'hit'], kind: 'stinger', peak: -6 };
const IMPACT: Rule = { name: 'impact', priority: 90, categories: ['impact'], wanted: ['hit'], kind: 'spot', peak: -6 };
const CREATURE: Rule = { name: 'creature', priority: 85, categories: ['creature'], wanted: [], kind: 'spot', peak: -10 };
const FOOTSTEPS: Rule = { name: 'footsteps', priority: 80, categories: ['footsteps', 'movement'], wanted: ['walk', 'steps'], kind: 'spot', peak: -12 };
const DOOR: Rule = { name: 'door', priority: 80, categories: ['object'], require: ['door'], wanted: ['creak'], kind: 'spot', peak: -9 };
const OBJECT: Rule = { name: 'object', priority: 75, categories: ['object'], exclude: ['door'], wanted: [], kind: 'spot', peak: -10 };
const PRESENCE: Rule = { name: 'presence', priority: 70, categories: ['horror'], wanted: ['whisper', 'eerie'], kind: 'spot', peak: -14, flexible: true, from: 2 };
const LIGHT: Rule = { name: 'light', priority: 65, categories: ['mechanical'], require: ['electric'], wanted: ['lamp', 'buzz'], kind: 'spot', peak: -24, flexible: true };

/** What each event may call for. A missing kind calls for nothing. */
const FOR_EVENT: Partial<Record<SceneEvent['kind'], readonly Rule[]>> = {
  footsteps: [FOOTSTEPS], chase: [FOOTSTEPS], door: [DOOR], 'door-burst': [IMPACT], object: [OBJECT],
  presence: [PRESENCE], 'light-flicker': [LIGHT], attack: [IMPACT], 'creature-reveal': [CREATURE],
};
const LOCATIONS: readonly ContextKind[] = ['abandoned-location', 'empty-hallway', 'outdoor-night'];
const THREATS: readonly ContextKind[] = ['unseen-presence', 'creature-encounter', 'chase', 'sudden-threat'];

function requests(scene: number, analysis: SceneAnalysis, skipped: Skipped[]): Request[] {
  const { sceneId, intensity, contexts, events } = analysis;
  const out: Request[] = [];
  const skip = (rule: string, reason: string) => skipped.push({ sceneId, rule, reason });
  const found = (list: readonly ContextKind[]) => contexts.filter((c) => list.includes(c.kind)).map((c) => c.kind);
  const level = `${INTENSITY_NAMES[intensity]} (${intensity})`;
  const ask = (rule: Rule, start: number, reason: string, event?: SceneEvent) => out.push({ rule, scene, analysis, event, start, reason });

  for (const event of events) {
    for (const rule of FOR_EVENT[event.kind] ?? []) {
      if (intensity < (rule.from ?? 1)) skip(rule.name, `The ${event.kind} at frame ${event.frame} calls for this sound from intensity ${rule.from}; this scene is ${level}.`);
      else ask(rule, event.frame, `${event.kind} at frame ${event.frame}: ${event.evidence.detail}. Intensity ${level}.`, event);
    }
    if (event.trigger) {
      if (intensity >= 4) ask(STINGER, event.frame, `Explicit trigger "${event.kind}" at frame ${event.frame} (${event.evidence.detail}). Intensity ${level}.`, event);
      else skip(STINGER.name, `The trigger at frame ${event.frame} needs intensity 4 or 5 for a stinger; this scene is ${level}.`);
    }
  }
  if (!analysis.intensitySet) {
    skip('atmosphere', 'No intensity is set, so only sounds tied to a visible or briefed event are proposed.');
    return out;
  }
  if (intensity === 5 && !events.some((e) => e.trigger)) skip(STINGER.name, 'Shock without an explicit trigger event: no stinger.');
  const places = found(LOCATIONS);
  if (places.length > 0 && intensity <= 3) ask({ ...AMBIENCE, wanted: places.includes('outdoor-night') ? ['night', 'forest', 'wind'] : ['interior', 'room'] }, 0, `Location context: ${places.join(', ')}. Intensity ${level}.`);
  else if (places.length === 0 && intensity === 1) skip(AMBIENCE.name, 'The location is not clear from the scene data, so no ambience is proposed.');
  if (intensity >= 2) ask(BED, 0, `The brief sets intensity ${level}, which calls for a low bed.`);
  const threats = found(THREATS);
  if (intensity >= 4 && threats.length > 0 && found(['character-presence']).length > 0) {
    const first = events.find((e) => e.trigger || e.kind === 'presence' || e.kind === 'chase')?.frame ?? 0;
    ask(HEART, first, `A character faces ${threats.join(', ')} at intensity ${level}.`);
  }
  return out;
}

export async function suggestSfx(files: PackageFiles, options: SuggestOptions): Promise<Suggestions> {
  const validation = validateDocuments(files);
  if (!validation.valid) throw new AuthoringError('BASE_INVALID', 'The package is invalid', validation.errors);
  const { manifest, assetIndex, scenes } = validation.documents;
  const { briefs, sounds, seed = 'cas', excludeCueIds = new Set<string>(), accepted = [], decidedIds = new Set<string>() } = options;
  const fps = manifest.fps;
  const spf = samplesPerFrame(fps);
  const library = searchSfx(sounds);
  const skipped: Skipped[] = [];

  const offsets: number[] = [];
  let total = 0;
  for (const scene of scenes) {
    offsets.push(total);
    total += scene.durationFrames;
  }

  // An existing cue is recognised by the hash of its file, never by a name.
  const hashes = new Map(assetIndex.assets.map((a) => [a.id, a.sha256]));
  const known = (assetId: string) => sounds.find((s) => s.sha256 === hashes.get(assetId));
  const placed: Placed[] = [];
  const narration: { start: number; end: number }[] = [];
  const existing = [
    ...(manifest.audio ?? []).map((cue) => ({ cue, offset: 0 })),
    ...scenes.flatMap((s, i) => s.audio.map((cue) => ({ cue, offset: offsets[i]! }))),
  ];
  for (const { cue, offset } of existing) {
    if (excludeCueIds.has(cue.id)) continue;
    const start = offset + cue.startFrame;
    const item = { start, end: start + cue.durationFrames, loop: cue.loop ?? false, bus: cue.bus, sound: known(cue.assetId) };
    placed.push(item);
    if (cue.bus === 'narration') narration.push(item);
  }
  for (const rec of accepted) {
    const index = scenes.findIndex((s) => s.id === rec.sceneId);
    if (index < 0) continue;
    const start = offsets[index]! + rec.startFrame;
    const sound = sounds.find((s) => s.assetId === rec.soundId && s.version === rec.version);
    placed.push({ start, end: start + rec.durationFrames, loop: rec.loop, bus: 'sfx', sound });
  }

  const analyses = scenes.map((scene, i) => analyzeScene(scene, manifest.scenes[i]!, fps, briefs[scene.id]));
  const wanted = analyses.flatMap((a, i) => requests(i, a, skipped))
    .sort((a, b) => b.rule.priority - a.rule.priority || a.scene - b.scene || a.start - b.start || (a.rule.name < b.rule.name ? -1 : 1));

  const recommendations: Recommendation[] = [];
  const counts = new Map<string, { spot: number; loop: number }>();
  const overlaps = (a: { start: number; end: number }, start: number, end: number) => a.start < end && start < a.end;

  for (const request of wanted) {
    const { rule, analysis, event } = request;
    const { sceneId, intensity, durationFrames: D } = analysis;
    const offset = offsets[request.scene]!;
    const level = intensity - 1;
    const eventKey = event?.key ?? 'scene';
    const id = `h-${rule.name}-${(await sha256(new TextEncoder().encode(`${sceneId}|${rule.name}|${eventKey}`))).slice(0, 12)}`;
    if (decidedIds.has(id)) continue;
    const skip = (reason: string) => skipped.push({ sceneId, rule: rule.name, reason });
    const loop = rule.kind === 'loop';

    const fits = library.filter((s) => rule.categories.includes(s.category)
      && (rule.require ?? []).every((t) => s.tags.includes(t))
      && !(rule.exclude ?? []).some((t) => s.tags.includes(t))
      && (loop ? s.role === 'loop' || s.role === 'ambient' : rule.kind === 'stinger' ? s.role === 'stinger' : s.role === 'spot'));
    if (fits.length === 0) {
      skip(`The library has no ${loop ? 'looping ' : ''}${rule.categories.join(' or ')} sound${rule.require ? ` tagged ${rule.require.join(', ')}` : ''}.`);
      continue;
    }

    // Already covered: a bed for half the scene, or the same kind of sound at the same time.
    const here = { start: offset + request.start, end: offset + (loop ? D : event?.endFrame ?? request.start + 1) };
    const margin = Math.round(fps / 2);
    const covered = rule === BED
      ? placed.some((p) => p.loop && (p.sound ? p.sound.category === 'atmosphere' : p.bus === 'music')
        && Math.min(p.end, offset + D) - Math.max(p.start, offset) >= D / 2)
      : placed.some((p) => p.sound && rule.categories.includes(p.sound.category)
        && (rule.require ?? []).every((t) => p.sound!.tags.includes(t))
        && overlaps(p, here.start - margin, here.end + margin));
    if (covered) {
      skip(rule === BED ? 'A tension bed already covers this scene.' : `A sound of category ${rule.categories.join(' or ')} is already there around frame ${request.start}.`);
      continue;
    }

    const count = counts.get(sceneId) ?? counts.set(sceneId, { spot: 0, loop: 0 }).get(sceneId)!;
    const already = accepted.filter((r) => r.sceneId === sceneId && r.loop === loop).length;
    const limit = loop ? MAX_LOOPS[level]! : MAX_SPOTS[level]!;
    if (rule.kind !== 'stinger' && (loop ? count.loop : count.spot) + already >= limit) {
      skip(`Density limit for intensity ${intensity}: ${limit} new ${loop ? 'loops' : 'one-shots'} per scene.`);
      continue;
    }

    const ranked = await Promise.all(fits.map(async (sound) => ({
      sound,
      matches: rule.wanted.filter((t) => sound.tags.includes(t) || sound.description.toLowerCase().includes(t)).length,
      uses: placed.filter((p) => p.sound?.assetId === sound.assetId).length,
      tie: await sha256(new TextEncoder().encode(`${seed}|${sceneId}|${rule.name}|${eventKey}|${sound.assetId}|${sound.version}`)),
    })));
    ranked.sort((a, b) => b.matches - a.matches || a.uses - b.uses || (a.tie < b.tie ? -1 : 1));
    const { sound, matches } = ranked[0]!;

    const natural = Math.ceil(sound.durationSamples / spf);
    const span = event ? event.endFrame - event.frame : 0;
    const lengthAt = (start: number) => {
      const room = D - start;
      if (loop) return room;
      if (rule === FOOTSTEPS) return Math.min(natural, room, Math.max(span, 1));
      if (rule === LIGHT) return Math.min(natural, room, Math.max(span, fps));
      return Math.min(natural, room);
    };
    let start = request.start;
    let duration = lengthAt(start);
    const overVoice = (from: number, length: number) => narration.filter((v) => overlaps(v, offset + from, offset + from + length));
    let voice = overVoice(start, duration);
    const reasons = [request.reason];

    if (voice.length > 0 && rule.flexible) {
      const after = Math.max(...voice.map((v) => v.end)) - offset;
      if (after < D && after - request.start <= 2 * fps && overVoice(after, lengthAt(after)).length === 0) {
        start = after;
        duration = lengthAt(start);
        voice = [];
        reasons.push(`Moved to frame ${start} so it follows the narration.`);
      } else if (sound.tags.includes('voice-like')) {
        skip('A voice-like sound would cover the narration and cannot be moved clear of it.');
        continue;
      }
    }

    const end = offset + start + duration;
    const extra = !event?.trigger && rule.flexible;
    if (extra && placed.some((p) => !p.loop && p.bus !== 'narration' && Math.abs(p.start - (offset + start)) < MIN_GAP[level]! * fps)) {
      skip(`Another one-shot starts within ${MIN_GAP[level]} s of frame ${start}.`);
      continue;
    }
    const together = [...placed.map((p) => ({ startFrame: p.start, durationFrames: p.end - p.start })), { startFrame: offset + start, durationFrames: duration }]
      .filter((c) => c.startFrame < end && offset + start < c.startFrame + c.durationFrames)
      .map((c) => {
        const from = Math.max(c.startFrame, offset + start);
        return { startFrame: from, durationFrames: Math.min(c.startFrame + c.durationFrames, end) - from };
      });
    const events = together.flatMap((c) => [[c.startFrame, 1], [c.startFrame + c.durationFrames, -1]] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let now = 0;
    const peakCount = Math.max(0, ...events.map(([, d]) => (now += d)));
    const cap = Math.min(MAX_SOUNDING_CUES, MAX_TOGETHER[level]!);
    const whole = [...placed.map((p) => ({ startFrame: p.start, durationFrames: p.end - p.start })), { startFrame: offset + start, durationFrames: duration }];
    if (peakCount > cap || findPolyphonyExcess(whole) >= 0) {
      skip(`Too dense: more than ${cap} sounds would play together at intensity ${intensity}.`);
      continue;
    }

    const relevance = Math.min(100, (event ? (event.evidence.source === 'brief' ? 70 : 60) : 50) + Math.min(20, matches * 10) - (voice.length > 0 ? 15 : 0));
    if (relevance < 40) {
      skip('Relevance is too low.');
      continue;
    }
    // Aim the file's own peak at the target; only ever turn it down.
    const target = rule.peak + (intensity - 3) * 2;
    let gainDb = Math.max(-60, Math.min(0, Math.round(target - (sound.peakDbfs ?? 0))));
    if (voice.length > 0) {
      const lower = rule.kind === 'stinger' ? 4 : 6;
      gainDb = Math.max(-60, gainDb - lower);
      reasons.push(`Plays over narration, so its own volume is ${lower} dB lower. The narration is not changed and nothing is ducked.`);
    }
    reasons.push(`Chosen: "${sound.name}" (${sound.category}), ${matches} matching tags.`);

    const fadeIn = loop ? Math.min(fps, Math.floor(duration / 3)) : 0;
    const fadeOut = loop ? fadeIn : duration < natural ? Math.min(6, Math.floor(duration / 4)) : 0;
    recommendations.push({
      id, sceneId, rule: rule.name, eventKey, soundId: sound.assetId, version: sound.version, bus: 'sfx',
      startFrame: start, durationFrames: duration, untilSceneEnd: loop, gainDb, fadeInFrames: fadeIn, fadeOutFrames: fadeOut, loop, relevance, reasons,
    });
    placed.push({ start: offset + start, end, loop, bus: 'sfx', sound });
    count[loop ? 'loop' : 'spot']++;
  }

  const order = new Map(scenes.map((s, i) => [s.id, i]));
  recommendations.sort((a, b) => order.get(a.sceneId)! - order.get(b.sceneId)! || a.startFrame - b.startFrame || (a.id < b.id ? -1 : 1));
  return { rulesVersion: RULES_VERSION, analyses, recommendations, skipped };
}
