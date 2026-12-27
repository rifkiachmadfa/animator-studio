/**
 * ADR-005. A build is a pure function of the base package and the voice-over inputs.
 * It always starts from the base, so durations never accumulate across versions.
 */
import { validateDocuments, type Asset, type Issue, type Manifest, type PackageDocuments, type Scene } from '@cas/contracts';
import { analyzeVoiceOver, type VoiceOverAnalysis } from './analyze.js';
import { captionContext, checkCaptions, type CaptionContext, type CaptionStyle, type DraftCaption } from './captions.js';
import { AuthoringError } from './errors.js';
import { sha256 } from './hash.js';
import { placeSfx, type SfxChange, type SfxPlacement } from './sfx/place.js';

export type PackageFiles = ReadonlyMap<string, Uint8Array>;
type Cue = Scene['audio'][number];

export interface Provenance {
  source?: string;
  license?: string;
}

export interface VoiceOverInput extends Provenance {
  bytes: Uint8Array;
  /** Local frame at which the recording starts. Default 0. */
  startFrame?: number;
}

export interface BuildInput {
  base: PackageFiles;
  /** One recording per scene id. */
  voiceOvers: ReadonlyMap<string, VoiceOverInput>;
  /** Provenance of audio assets already in the base, by asset id. */
  audioSources?: Readonly<Record<string, Provenance>>;
  /** Accepted caption sets by scene id. Each replaces that scene's captions (ADR-005). */
  captions?: ReadonlyMap<string, readonly DraftCaption[]>;
  /** Library sounds placed on scenes, each a new `sfx` cue. */
  sfx?: readonly SfxPlacement[];
  /** Default: base version + 1. Must be greater than the base version. */
  packageVersion?: number;
}

export interface CueChange {
  id: string;
  before: { startFrame: number; durationFrames: number };
  after: { startFrame: number; durationFrames: number };
}

export interface SceneChange {
  sceneId: string;
  analysis: VoiceOverAnalysis;
  voStartFrame: number;
  baseDurationFrames: number;
  durationFrames: number;
  /** Frames on which the last picture is held. */
  heldFrames: number;
  extendedCues: CueChange[];
  /** Local frame where the fade-out starts, before and after, if the scene has one. */
  fadeOut?: { before: number; after: number; durationFrames: number };
}

export interface BuildReport {
  packageVersion: number;
  fps: number;
  totalFrames: { before: number; after: number };
  scenes: SceneChange[];
  globalCues: CueChange[];
  sfx: SfxChange[];
  warnings: string[];
  /** Reasons the new version cannot be exported yet. */
  blockers: string[];
}

const json = (value: unknown) => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);
const timing = ({ startFrame, durationFrames }: Cue) => ({ startFrame, durationFrames });
const cell = (text: string) => text.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');

function validate(files: PackageFiles, code: 'BASE_INVALID' | 'RESULT_INVALID'): { documents: PackageDocuments; warnings: Issue[] } {
  const result = validateDocuments(files);
  if (result.valid) return result;
  const first = result.errors[0];
  throw new AuthoringError(code, `${code === 'BASE_INVALID' ? 'The source package is invalid' : 'The change would break Package 1.0'}: ${first?.code} ${first?.message}`, result.errors);
}

/** Style of the scene's first caption, else the package's, else a default with its first font. */
function contextFor(files: PackageFiles, documents: PackageDocuments, sceneId: string): CaptionContext {
  const { manifest, assetIndex, scenes } = documents;
  const scene = scenes.find((s) => s.id === sceneId);
  if (!scene) throw new AuthoringError('SCENE_UNKNOWN', `Unknown scene "${sceneId}"`);
  const found = scene.captions[0] ?? scenes.flatMap((s) => s.captions)[0];
  const fontAssetId = found?.fontAssetId ?? assetIndex.assets.find((a) => a.type === 'font')?.id;
  const font = assetIndex.assets.find((a) => a.id === fontAssetId);
  if (!fontAssetId || !font) throw new AuthoringError('CAPTIONS_INVALID', 'The package has no font for captions');
  const style: CaptionStyle = found
    ? { fontAssetId, fontSize: found.fontSize, color: found.color, y: found.y, ...(found.outlineColor === undefined ? {} : { outlineColor: found.outlineColor }) }
    : { fontAssetId, fontSize: 58, color: '#ffffff', outlineColor: '#000000', y: Math.round(manifest.stage.height * 0.75) };
  return captionContext(files.get(font.path)!, style, manifest.fps, manifest.stage);
}

export function packageCaptionContext(base: PackageFiles, sceneId: string): CaptionContext {
  return contextFor(base, validate(base, 'BASE_INVALID').documents, sceneId);
}

async function compose({ base, voiceOvers, captions = new Map(), audioSources = {}, sfx = [], packageVersion }: BuildInput): Promise<{ files: Map<string, Uint8Array>; report: BuildReport }> {
  // validateDocuments parses fresh objects, so editing them cannot touch the base.
  const { documents } = validate(base, 'BASE_INVALID');
  const { manifest, assetIndex, scenes } = documents;
  for (const asset of assetIndex.assets) {
    const bytes = base.get(asset.path)!;
    if (bytes.byteLength !== asset.bytes || (await sha256(bytes)) !== asset.sha256) {
      throw new AuthoringError('BASE_INVALID', `Asset "${asset.id}" does not match its declared size and hash`);
    }
  }
  for (const sceneId of voiceOvers.keys()) {
    if (!scenes.some((s) => s.id === sceneId)) throw new AuthoringError('SCENE_UNKNOWN', `Unknown scene "${sceneId}"`);
  }
  for (const sceneId of captions.keys()) {
    if (!voiceOvers.has(sceneId)) throw new AuthoringError('CAPTIONS_INVALID', `Captions for "${sceneId}" need a voice-over in the same build`);
  }
  const version = packageVersion ?? manifest.packageVersion + 1;
  if (!Number.isInteger(version) || version <= manifest.packageVersion) {
    throw new AuthoringError('ID_CONFLICT', `packageVersion must be greater than ${manifest.packageVersion}`);
  }

  const files = new Map(base);
  const fps = manifest.fps;
  const assets: Asset[] = assetIndex.assets;
  const cueIds = new Set([...(manifest.audio ?? []), ...scenes.flatMap((s) => s.audio)].map((c) => c.id));
  const warnings: string[] = [];
  const changes: SceneChange[] = [];
  const insertions: { point: number; delta: number }[] = [];
  /** Provenance of the recordings added by this build. */
  const added = new Map<string, Provenance>();
  let offset = 0;

  for (const [index, scene] of scenes.entries()) {
    const baseDuration = scene.durationFrames;
    const end = offset + baseDuration;
    offset = end;
    const input = voiceOvers.get(scene.id);
    if (!input) continue;

    const analysis = analyzeVoiceOver(input.bytes, fps);
    const voStart = input.startFrame ?? 0;
    if (!Number.isInteger(voStart) || voStart < 0) throw new AuthoringError('VO_INVALID', 'Start frame must be a whole number, 0 or more');
    const duration = Math.max(baseDuration, voStart + analysis.frames);
    if (duration > 36_000) throw new AuthoringError('LIMIT_DURATION', `Scene "${scene.id}" would exceed 36000 frames`);
    const delta = duration - baseDuration;

    const hash = await sha256(input.bytes);
    const assetId = `vo-${hash.slice(0, 16)}`;
    const path = `audio/${assetId}.wav`;
    const source = input.source?.trim() ?? '';
    const license = input.license?.trim() ?? '';
    const existing = assets.find((a) => a.id === assetId);
    if (existing) {
      const previous = added.get(assetId);
      if (existing.sha256 !== hash || !previous) throw new AuthoringError('ID_CONFLICT', `The source package already uses asset id "${assetId}"`);
      if (previous.source !== source || previous.license !== license) throw new AuthoringError('ID_CONFLICT', 'The same recording has two different source or license entries');
    } else {
      if (files.has(path)) throw new AuthoringError('ID_CONFLICT', `The source package already has a file at ${path}`);
      files.set(path, new Uint8Array(input.bytes));
      assets.push({ id: assetId, type: 'audio', path, sha256: hash, bytes: input.bytes.byteLength, ...(license ? { license } : {}) });
      added.set(assetId, { source, license });
    }

    const cueId = `vo-${scene.id}`.length <= 64 ? `vo-${scene.id}` : `vo-scene-${index + 1}`;
    if (cueIds.has(cueId)) throw new AuthoringError('ID_CONFLICT', `The source package already has a cue "${cueId}". Build from the original package instead.`);
    cueIds.add(cueId);

    const extendedCues: CueChange[] = [];
    for (const cue of scene.audio) {
      if (delta > 0 && cue.loop && cue.startFrame + cue.durationFrames === baseDuration) {
        const before = timing(cue);
        cue.durationFrames += delta;
        extendedCues.push({ id: cue.id, before, after: timing(cue) });
      }
    }
    scene.audio.push({ id: cueId, assetId, bus: 'narration', startFrame: voStart, durationFrames: analysis.frames });

    const transition = manifest.scenes[index]!.transitionOut;
    const fade = transition?.type === 'fade' ? transition.durationFrames : 0;
    const accepted = captions.get(scene.id);
    if (accepted) {
      const context = contextFor(base, documents, scene.id);
      const problem = checkCaptions(accepted, context, duration).find((p) => p.severity === 'error');
      if (problem) throw new AuthoringError('CAPTIONS_INVALID', `${scene.id}, caption ${problem.index + 1}: ${problem.message}`);
      scene.captions = accepted.map((c, n) => ({
        id: `tc-${n + 1}`, startFrame: c.startFrame, durationFrames: c.endFrame - c.startFrame, text: c.text, ...context.style,
      }));
    }

    const change: SceneChange = {
      sceneId: scene.id, analysis, voStartFrame: voStart, baseDurationFrames: baseDuration,
      durationFrames: duration, heldFrames: delta, extendedCues,
      ...(fade ? { fadeOut: { before: baseDuration - fade, after: duration - fade, durationFrames: fade } } : {}),
    };
    changes.push(change);

    if (fade && voStart + analysis.frames > duration - fade) warnings.push(`${scene.id}: the end of the voice-over is heard during the fade to black.`);
    if (!analysis.audible) warnings.push(`${scene.id}: the recording is silent below ${-50} dBFS.`);
    if (delta > 0) {
      scene.durationFrames = duration;
      insertions.push({ point: end, delta });
      for (const cue of scene.cues) {
        if ('durationFrames' in cue && cue.startFrame + cue.durationFrames === baseDuration) {
          warnings.push(`${scene.id}: animation cue "${cue.id}" reaches its target on the first held frame.`);
        }
      }
    }
  }

  // After the voice-overs, so a sound can use the frames they added.
  const placed = await placeSfx(sfx, { fps, scenes, assets, files, cueIds, audioSources, added, warnings });

  // Global cues: all comparisons use positions in the base timeline.
  const shift = (frame: number) => insertions.reduce((sum, i) => (i.point <= frame ? sum + i.delta : sum), 0);
  const globalCues: CueChange[] = [];
  for (const cue of manifest.audio ?? []) {
    const before = timing(cue);
    const end = before.startFrame + before.durationFrames;
    const start = before.startFrame + shift(before.startFrame);
    const duration = cue.loop ? end + shift(end) - start : before.durationFrames;
    if (!cue.loop && insertions.some((i) => before.startFrame < i.point && end > i.point)) {
      warnings.push(`Global cue "${cue.id}" keeps its length, so it now ends earlier relative to later scenes.`);
    }
    cue.startFrame = start;
    cue.durationFrames = duration;
    if (start !== before.startFrame || duration !== before.durationFrames) globalCues.push({ id: cue.id, before, after: timing(cue) });
  }

  const totalBefore = offset;
  const totalAfter = totalBefore + insertions.reduce((sum, i) => sum + i.delta, 0);
  if (totalAfter > 600 * fps) throw new AuthoringError('LIMIT_DURATION', 'The video would be longer than 10 minutes');

  // ADR-004 section 7: every audio asset in use needs a source and a license.
  const used = new Set([...(manifest.audio ?? []), ...scenes.flatMap((s) => s.audio)].map((c) => c.assetId));
  const blockers: string[] = [];
  const rows: string[] = [];
  for (const asset of assets) {
    if (asset.type !== 'audio' || !used.has(asset.id)) continue;
    const known = added.get(asset.id) ?? audioSources[asset.id];
    const source = known?.source?.trim() ?? '';
    let license = asset.license?.trim() ?? '';
    if (!license && known?.license?.trim()) asset.license = license = known.license.trim();
    if (!source) blockers.push(`Audio "${asset.id}" has no source.`);
    if (!license) blockers.push(`Audio "${asset.id}" has no license.`);
    rows.push(`| ${asset.id} | ${asset.path} | ${asset.sha256} | ${cell(source)} | ${cell(license)} |`);
  }

  const next: Manifest = { ...manifest, packageVersion: version };
  files.set('manifest.json', json(next));
  files.set(manifest.assetIndex, json(assetIndex));
  scenes.forEach((scene, i) => {
    if (voiceOvers.has(scene.id) || sfx.some((s) => s.sceneId === scene.id)) files.set(manifest.scenes[i]!.path, json(scene));
  });
  files.set('reports/audio-provenance.md', new TextEncoder().encode(
    `# Audio provenance\n\n| Asset | Path | SHA-256 | Source | License |\n|---|---|---|---|---|\n${rows.join('\n')}\n${placed.attributions.length ? `\n## Attribution\n\n${placed.attributions.map((a) => `- ${cell(a)}`).join('\n')}\n` : ''}`,
  ));
  validate(files, 'RESULT_INVALID');

  return {
    files,
    report: { packageVersion: version, fps, totalFrames: { before: totalBefore, after: totalAfter }, scenes: changes, globalCues, sfx: placed.changes, warnings, blockers },
  };
}

/** What a build would change. Nothing is produced. */
export async function planBuild(input: BuildInput): Promise<BuildReport> {
  return (await compose(input)).report;
}

/** All or nothing: returns a complete, validated new package or throws. The base is not changed. */
export async function buildPackage(input: BuildInput): Promise<{ files: Map<string, Uint8Array>; report: BuildReport }> {
  const result = await compose(input);
  if (result.report.blockers.length > 0) {
    throw new AuthoringError('METADATA_MISSING', `A new version cannot be exported: ${result.report.blockers.join(' ')}`);
  }
  return result;
}
