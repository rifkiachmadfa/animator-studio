/**
 * Puts chosen library sounds into a package being built: the file is copied unchanged
 * into the package, so the package never refers to the library.
 */
import { samplesPerFrame } from '@cas/audio';
import type { Asset, Scene } from '@cas/contracts';
import { AuthoringError } from '../errors.js';
import { verifySfx, SfxError, type SfxSound } from './catalog.js';

/** A sound the user placed on a scene. Frames are local to the scene. */
export interface SfxPlacement {
  /** Cue id, unique in the package. */
  id: string;
  sceneId: string;
  sound: SfxSound;
  bytes: Uint8Array;
  startFrame: number;
  /** Default: the whole sound, or for a loop the rest of the scene; cut at the scene end. */
  durationFrames?: number;
  trimStartFrames?: number;
  gainDb?: number;
  fadeInFrames?: number;
  fadeOutFrames?: number;
  loop?: boolean;
}

export interface SfxChange {
  cueId: string;
  sceneId: string;
  assetId: string;
  soundId: string;
  version: number;
  startFrame: number;
  durationFrames: number;
}

export interface SfxTarget {
  fps: number;
  /** With their final durations, after any voice-over extension. */
  scenes: Scene[];
  assets: Asset[];
  files: Map<string, Uint8Array>;
  cueIds: Set<string>;
  audioSources: Readonly<Record<string, { source?: string; license?: string }>>;
  /** Provenance of assets this build adds or completes. */
  added: Map<string, { source?: string; license?: string }>;
  warnings: string[];
}

const ID = /^[a-z][a-z0-9_-]{0,63}$/;

export async function placeSfx(placements: readonly SfxPlacement[], target: SfxTarget): Promise<{ changes: SfxChange[]; attributions: string[] }> {
  const { fps, scenes, assets, files, cueIds, audioSources, added, warnings } = target;
  const spf = samplesPerFrame(fps);
  const changes: SfxChange[] = [];
  const attributions = new Set<string>();

  for (const placement of placements) {
    const { id, sound, bytes, startFrame, trimStartFrames = 0, loop = false } = placement;
    const fail = (message: string) => new AuthoringError('SFX_INVALID', `Sound cue "${id}": ${message}`);
    const scene = scenes.find((s) => s.id === placement.sceneId);
    if (!scene) throw new AuthoringError('SCENE_UNKNOWN', `Unknown scene "${placement.sceneId}"`);
    if (!ID.test(id)) throw fail('the cue id is not a valid id');
    if (cueIds.has(id)) throw new AuthoringError('ID_CONFLICT', `The package already has a cue "${id}"`);
    cueIds.add(id);
    try {
      await verifySfx(sound, bytes);
    } catch (e) {
      if (!(e instanceof SfxError)) throw e;
      throw fail(`${e.code}: ${e.message}`);
    }
    if (!Number.isInteger(startFrame) || startFrame < 0 || startFrame >= scene.durationFrames) {
      throw fail(`start frame must be from 0 to ${scene.durationFrames - 1}`);
    }
    if (!Number.isInteger(trimStartFrames) || trimStartFrames < 0 || trimStartFrames * spf >= sound.durationSamples) {
      throw fail('trim must be a whole number of frames inside the sound');
    }

    const room = scene.durationFrames - startFrame;
    const natural = Math.ceil((sound.durationSamples - trimStartFrames * spf) / spf);
    const durationFrames = placement.durationFrames ?? (loop ? room : Math.min(natural, room));
    if (!Number.isInteger(durationFrames) || durationFrames < 1 || durationFrames > room) {
      throw fail(`length must be from 1 to ${room} frames to end inside ${scene.id}`);
    }
    if (placement.durationFrames === undefined && !loop && natural > room) {
      warnings.push(`${scene.id}: "${sound.name}" is cut at the end of the scene.`);
    }

    const license = sound.license.url ? `${sound.license.name} (${sound.license.url})` : sound.license.name;
    // Identical bytes already in the package are used as they are, not copied twice.
    let asset = assets.find((a) => a.type === 'audio' && a.sha256 === sound.sha256);
    if (asset) {
      const known = added.get(asset.id) ?? audioSources[asset.id];
      added.set(asset.id, { source: known?.source?.trim() || sound.source, license: known?.license?.trim() || license });
    } else {
      const assetId = `${sound.assetId}-v${sound.version}`;
      const path = `audio/${assetId}.wav`;
      if (assets.some((a) => a.id === assetId) || files.has(path)) {
        throw new AuthoringError('ID_CONFLICT', `The package already has a different asset "${assetId}"`);
      }
      files.set(path, new Uint8Array(bytes));
      asset = { id: assetId, type: 'audio', path, sha256: sound.sha256, bytes: sound.bytes, license };
      assets.push(asset);
      added.set(assetId, { source: sound.source, license });
    }
    if (sound.attribution.trim()) attributions.add(sound.attribution.trim());

    const { gainDb, fadeInFrames, fadeOutFrames } = placement;
    scene.audio.push({
      id, assetId: asset.id, bus: 'sfx', startFrame, durationFrames,
      ...(trimStartFrames ? { trimStartFrames } : {}),
      ...(gainDb ? { gainDb } : {}),
      ...(fadeInFrames ? { fadeInFrames } : {}),
      ...(fadeOutFrames ? { fadeOutFrames } : {}),
      ...(loop ? { loop } : {}),
    });
    changes.push({ cueId: id, sceneId: scene.id, assetId: asset.id, soundId: sound.assetId, version: sound.version, startFrame, durationFrames });
  }
  return { changes, attributions: [...attributions].sort() };
}
