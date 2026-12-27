/**
 * Data of the Horror Intelligence rules engine (ADR-004 section 9). A scene brief has no
 * Package 1.0 field; it lives in the project file.
 */
export type Intensity = 1 | 2 | 3 | 4 | 5;

export const INTENSITY_NAMES: Record<Intensity, string> = { 1: 'Calm', 2: 'Uneasy', 3: 'Suspense', 4: 'High Tension', 5: 'Shock' };

export const CONTEXT_KINDS = [
  'abandoned-location', 'empty-hallway', 'outdoor-night', 'footsteps', 'door-interaction', 'object-interaction',
  'character-presence', 'unseen-presence', 'creature-encounter', 'chase', 'discovery', 'sudden-threat', 'transition',
] as const;
export type ContextKind = (typeof CONTEXT_KINDS)[number];

export const EVENT_KINDS = [
  'footsteps', 'door', 'object', 'light-flicker', 'presence', 'discovery', 'chase',
  'creature-reveal', 'attack', 'door-burst', 'jumpscare',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Only these, marked as a trigger in the brief, may bring a stinger. */
export const TRIGGER_KINDS: readonly EventKind[] = ['creature-reveal', 'attack', 'door-burst', 'jumpscare'];

export interface BriefEvent {
  id: string;
  kind: EventKind;
  /** Local to the scene. */
  frame: number;
  durationFrames?: number;
  /** Explicit: never inferred from intensity, animation or text. */
  trigger?: boolean;
}

export interface SceneBrief {
  intensity?: Intensity;
  description?: string;
  contexts?: ContextKind[];
  events?: BriefEvent[];
  /** Keys of detected events the user says are not there. */
  ignore?: string[];
}

export interface Evidence {
  source: 'brief' | 'animation' | 'element' | 'caption' | 'description' | 'transition';
  detail: string;
}

export interface SceneEvent {
  key: string;
  kind: EventKind;
  frame: number;
  /** Exclusive. */
  endFrame: number;
  trigger: boolean;
  evidence: Evidence;
}

export interface SceneAnalysis {
  sceneId: string;
  durationFrames: number;
  /** 1 when the brief sets none. */
  intensity: Intensity;
  intensitySet: boolean;
  contexts: { kind: ContextKind; evidence: Evidence[] }[];
  events: SceneEvent[];
  /** Detected events left out because the brief says so. */
  ignored: SceneEvent[];
  notes: string[];
}

export interface Recommendation {
  /** Stable for the same scene, rule and event; also the cue id once accepted. */
  id: string;
  sceneId: string;
  rule: string;
  eventKey: string;
  soundId: string;
  version: number;
  bus: 'sfx';
  startFrame: number;
  durationFrames: number;
  /** Follows the scene end if the scene later grows. */
  untilSceneEnd: boolean;
  gainDb: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  loop: boolean;
  /** 0 to 100, from the fixed score in engine.ts. Not a probability. */
  relevance: number;
  reasons: string[];
}

export interface Skipped {
  sceneId: string;
  rule: string;
  reason: string;
}
