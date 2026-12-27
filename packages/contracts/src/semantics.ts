/** Cross-document rules (PACKAGE_SPEC sections 1, 3-7, 11-13). */
import { checkAudioRules } from './audio-rules.js';
import { expandCues, findCueConflicts } from './channels.js';
import type { IssueList } from './issues.js';
import type { AssetType, Character, PackageDocuments, Scene } from './types.js';

const PATH = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*){0,5}$/;
const EXTENSIONS: Record<AssetType, readonly string[]> = { svg: ['svg'], image: ['png', 'webp'], audio: ['wav'], font: ['woff2'] };

type AudioCue = Scene['audio'][number];

export function checkSemantics(docs: PackageDocuments, files: ReadonlyMap<string, Uint8Array>, issues: IssueList): void {
  const { manifest, assetIndex, renderProfile, scenes, characters } = docs;
  const assetFile = manifest.assetIndex;

  function unique(items: readonly { id: string }[], file: string, pointer: string, seen = new Set<string>()): void {
    items.forEach(({ id }, i) => {
      if (seen.has(id)) issues.error('REF_DUPLICATE_ID', file, `${pointer}/${i}/id`, `Duplicate id "${id}"`);
      seen.add(id);
    });
  }

  // Files
  const lower = new Set<string>();
  for (const path of files.keys()) {
    if (path !== 'README.md' && (path.length > 180 || !PATH.test(path))) issues.error('PATH_INVALID', path, '', 'Path is not allowed');
    if (lower.has(path.toLowerCase())) issues.error('PATH_DUPLICATE', path, '', 'Duplicate path');
    lower.add(path.toLowerCase());
  }
  const referenced = new Set(['manifest.json', assetFile, manifest.renderProfile, ...manifest.scenes.map((s) => s.path), ...manifest.characters.map((c) => c.path)]);
  const listed = new Set<string>();
  unique(assetIndex.assets, assetFile, '/assets');
  assetIndex.assets.forEach((asset, i) => {
    const pointer = `/assets/${i}`;
    if (listed.has(asset.path)) issues.error('ASSET_PATH_DUPLICATE', assetFile, `${pointer}/path`, `Path "${asset.path}" is listed twice`);
    listed.add(asset.path);
    if (!files.has(asset.path)) issues.error('REF_FILE_MISSING', assetFile, `${pointer}/path`, `Missing file "${asset.path}"`);
    if (!EXTENSIONS[asset.type].some((x) => asset.path.endsWith(`.${x}`))) {
      issues.error('ASSET_TYPE_MISMATCH', assetFile, `${pointer}/type`, `Extension does not match type "${asset.type}"`);
    }
  });
  for (const path of files.keys()) {
    if (path === 'README.md' || /^reports\/.+\.(json|md)$/.test(path)) continue;
    if (path.endsWith('.json')) {
      if (!referenced.has(path)) issues.error('REF_UNREFERENCED_FILE', path, '', 'JSON file is not referenced by the manifest');
    } else if (!listed.has(path)) {
      issues.error('ASSET_UNLISTED', path, '', 'Media file is not listed in the asset index');
    }
  }

  const assets = new Map(assetIndex.assets.map((a) => [a.id, a]));
  const characterById = new Map(characters.map((c) => [c.id, c]));
  const usedAssets = new Set<string>();
  const usedCharacters = new Set<string>();

  function asset(id: string, types: readonly AssetType[], file: string, pointer: string): void {
    usedAssets.add(id);
    const found = assets.get(id);
    if (!found) issues.error('REF_ASSET_MISSING', file, pointer, `Unknown asset "${id}"`);
    else if (!types.includes(found.type)) issues.error('REF_ASSET_TYPE', file, pointer, `Asset "${id}" must be ${types.join(' or ')}`);
  }

  // Manifest, profile, timing totals
  unique(manifest.scenes, 'manifest.json', '/scenes');
  unique(manifest.characters, 'manifest.json', '/characters');
  manifest.characters.forEach((entry, i) => {
    if (characters[i]?.id !== entry.id) issues.error('REF_ID_MISMATCH', entry.path, '/id', `Expected id "${entry.id}"`);
  });
  let total = 0;
  manifest.scenes.forEach((entry, i) => {
    const scene = scenes[i] as Scene;
    if (scene.id !== entry.id) issues.error('REF_ID_MISMATCH', entry.path, '/id', `Expected id "${entry.id}"`);
    const fadeIn = entry.transitionIn?.type === 'fade' ? entry.transitionIn.durationFrames : 0;
    const fadeOut = entry.transitionOut?.type === 'fade' ? entry.transitionOut.durationFrames : 0;
    if (fadeIn + fadeOut > scene.durationFrames) issues.error('TIMING_TRANSITION', 'manifest.json', `/scenes/${i}`, 'Fades are longer than the scene');
    total += scene.durationFrames;
  });
  if (total > 600 * manifest.fps) issues.error('LIMIT_DURATION', 'manifest.json', '/scenes', 'Total duration exceeds 10 minutes');

  const profile = manifest.renderProfile;
  if (renderProfile.fps !== manifest.fps) issues.error('TIMING_FPS_MISMATCH', profile, '/fps', 'Profile fps differs from manifest fps');
  if (renderProfile.width % 2 || renderProfile.height % 2) issues.error('SCHEMA_PROFILE_SIZE', profile, '', 'Profile size must be even');
  if (renderProfile.width * manifest.stage.height !== renderProfile.height * manifest.stage.width) {
    issues.error('SCHEMA_PROFILE_ASPECT', profile, '', 'Profile aspect ratio differs from the stage');
  }

  function interval(c: { startFrame: number; durationFrames?: number }, limit: number, file: string, pointer: string): void {
    if (c.startFrame >= limit || c.startFrame + (c.durationFrames ?? 0) > limit) {
      issues.error('TIMING_OUT_OF_RANGE', file, pointer, `Interval must lie within ${limit} frames`);
    }
  }
  function audio(list: readonly AudioCue[], limit: number, file: string): void {
    list.forEach((cue, i) => {
      asset(cue.assetId, ['audio'], file, `/audio/${i}/assetId`);
      interval(cue, limit, file, `/audio/${i}`);
      if ((cue.fadeInFrames ?? 0) + (cue.fadeOutFrames ?? 0) > cue.durationFrames) {
        issues.error('TIMING_AUDIO_FADE', file, `/audio/${i}`, 'Audio fades are longer than the cue');
      }
    });
  }
  const audioIds = new Set<string>();
  unique(manifest.audio ?? [], 'manifest.json', '/audio', audioIds);
  audio(manifest.audio ?? [], total, 'manifest.json');

  characters.forEach((c, i) => checkCharacter(c, manifest.characters[i]!.path, issues, asset));

  scenes.forEach((scene, i) => checkScene(scene, manifest.scenes[i]!.path));

  function checkScene(scene: Scene, file: string): void {
    const D = scene.durationFrames;
    const planeIds = new Set(scene.planes.map((p) => p.id));
    unique(scene.planes, file, '/planes');
    unique(scene.cues, file, '/cues');
    unique(scene.audio, file, '/audio', audioIds);
    const elementIds = new Set<string>();
    const elementCharacters = new Map<string, Character>();
    scene.planes.forEach((plane, p) => {
      unique(plane.elements, file, `/planes/${p}/elements`, elementIds);
      plane.elements.forEach((element, e) => {
        const pointer = `/planes/${p}/elements/${e}`;
        if (element.type === 'image') asset(element.assetId, ['svg', 'image'], file, `${pointer}/assetId`);
        if (element.type === 'fill' && element.paint.type !== 'solid') {
          const { paint } = element;
          if (paint.type === 'linear' && paint.from.x === paint.to.x && paint.from.y === paint.to.y) issues.error('SCHEMA_GRADIENT', file, `${pointer}/paint`, 'from and to must differ');
          if (paint.stops.some((s, n) => n > 0 && s.offset < paint.stops[n - 1]!.offset)) issues.error('SCHEMA_GRADIENT', file, `${pointer}/paint/stops`, 'Stop offsets must not decrease');
        }
        if (element.type !== 'character') return;
        usedCharacters.add(element.characterId);
        const character = characterById.get(element.characterId);
        if (!character) return issues.error('REF_CHARACTER_MISSING', file, `${pointer}/characterId`, `Unknown character "${element.characterId}"`);
        elementCharacters.set(element.id, character);
        if (element.pose !== undefined && !Object.hasOwn(character.poses, element.pose)) issues.error('REF_POSE_MISSING', file, `${pointer}/pose`, 'Unknown pose');
        if (element.expression !== undefined && !Object.hasOwn(character.expressions, element.expression)) issues.error('REF_EXPRESSION_MISSING', file, `${pointer}/expression`, 'Unknown expression');
      });
    });

    scene.cues.forEach((cue, i) => {
      const pointer = `/cues/${i}`;
      interval(cue, D, file, pointer);
      const target = cue.target;
      if ('planeId' in target && !planeIds.has(target.planeId)) issues.error('REF_PLANE_MISSING', file, `${pointer}/target`, `Unknown plane "${target.planeId}"`);
      if (!('elementId' in target)) return;
      if (!elementIds.has(target.elementId)) return issues.error('REF_ELEMENT_MISSING', file, `${pointer}/target`, `Unknown element "${target.elementId}"`);
      const character = elementCharacters.get(target.elementId);
      if (cue.type === 'pose' || cue.type === 'expression' || 'partId' in target) {
        if (!character) return issues.error('REF_NOT_A_CHARACTER', file, `${pointer}/target`, 'Target must be a character element');
      }
      if (cue.type === 'pose' && !Object.hasOwn(character!.poses, cue.pose)) issues.error('REF_POSE_MISSING', file, `${pointer}/pose`, 'Unknown pose');
      if (cue.type === 'expression' && !Object.hasOwn(character!.expressions, cue.expression)) issues.error('REF_EXPRESSION_MISSING', file, `${pointer}/expression`, 'Unknown expression');
      if ('partId' in target) {
        const part = character!.parts.find((p) => p.id === target.partId);
        if (!part) issues.error('REF_PART_MISSING', file, `${pointer}/target/partId`, `Unknown part "${target.partId}"`);
        else if (cue.type === 'set' && cue.property === 'variant' && !Object.hasOwn(part.variants, String(cue.to))) issues.error('REF_VARIANT_MISSING', file, `${pointer}/to`, 'Unknown variant');
      }
    });

    for (const { cueIds, channel } of findCueConflicts(expandCues(scene.cues, (id) => elementCharacters.get(id)))) {
      issues.error('TIMING_CUE_CONFLICT', file, '/cues', `Cues "${cueIds[0]}" and "${cueIds[1]}" overlap on ${channel}`);
    }
    for (const cue of scene.cues) {
      if ('durationFrames' in cue && cue.startFrame + cue.durationFrames === D) {
        issues.warn('TIMING_ENDPOINT_NOT_SHOWN', file, '/cues', `Cue "${cue.id}" ends at the scene end; its target value is never shown`);
      }
    }

    scene.captions.forEach((caption, i) => {
      interval(caption, D, file, `/captions/${i}`);
      asset(caption.fontAssetId, ['font'], file, `/captions/${i}/fontAssetId`);
      if (caption.outlineColor !== undefined && [caption.color, caption.outlineColor].some((c) => c.length === 9 && !/ff$/i.test(c))) {
        issues.error('SCHEMA_CAPTION_COLOR', file, `/captions/${i}`, 'Colors must be opaque when an outline is used');
      }
    });
    audio(scene.audio, D, file);
  }

  checkAudioRules(docs, files, issues);

  for (const a of assetIndex.assets) if (!usedAssets.has(a.id)) issues.warn('REF_UNUSED_ASSET', assetFile, '', `Asset "${a.id}" is not used`);
  for (const c of characters) if (!usedCharacters.has(c.id)) issues.warn('REF_UNUSED_CHARACTER', 'manifest.json', '/characters', `Character "${c.id}" is not used`);
}

/** Rig rules of one character. `asset` checks a referenced asset id; the character library uses this too. */
export function checkCharacter(
  character: Character, file: string, issues: IssueList,
  asset: (id: string, types: readonly AssetType[], file: string, pointer: string) => void,
): void {
  function unique(items: readonly { id: string }[], file: string, pointer: string): void {
    const seen = new Set<string>();
    items.forEach(({ id }, i) => {
      if (seen.has(id)) issues.error('REF_DUPLICATE_ID', file, `${pointer}/${i}/id`, `Duplicate id "${id}"`);
      seen.add(id);
    });
  }
  unique(character.parts, file, '/parts');
  unique(character.anchors, file, '/anchors');
  const parts = new Map(character.parts.map((p) => [p.id, p]));
  const drawOrders = new Set<number>();
  character.parts.forEach((part, i) => {
    const pointer = `/parts/${i}`;
    if (drawOrders.has(part.drawOrder)) issues.error('REF_DRAW_ORDER', file, `${pointer}/drawOrder`, 'drawOrder must be unique');
    drawOrders.add(part.drawOrder);
    if (part.parentId !== null && !parts.has(part.parentId)) issues.error('REF_PART_MISSING', file, `${pointer}/parentId`, `Unknown part "${part.parentId}"`);
    if (!Object.hasOwn(part.variants, part.defaultVariant)) issues.error('REF_VARIANT_MISSING', file, `${pointer}/defaultVariant`, 'Unknown variant');
    for (const [name, id] of Object.entries(part.variants)) asset(id, ['svg'], file, `${pointer}/variants/${name}`);
    // A chain longer than the part count can only be a cycle.
    let current = part.parentId;
    for (let steps = 0; current !== null && parts.has(current); steps++) {
      if (steps > parts.size) {
        issues.error('REF_PART_CYCLE', file, `${pointer}/parentId`, 'Part hierarchy has a cycle');
        break;
      }
      current = parts.get(current)!.parentId;
    }
  });
  if (character.parts.filter((p) => p.parentId === null).length !== 1) issues.error('REF_PART_ROOT', file, '/parts', 'Exactly one root part is required');
  character.anchors.forEach((a, i) => {
    if (!parts.has(a.partId)) issues.error('REF_PART_MISSING', file, `/anchors/${i}/partId`, `Unknown part "${a.partId}"`);
  });
  for (const [group, entries] of [['poses', character.poses], ['expressions', character.expressions]] as const) {
    for (const [name, record] of Object.entries(entries)) {
      for (const [partId, value] of Object.entries(record)) {
        const part = parts.get(partId);
        const pointer = `/${group}/${name}/${partId}`;
        if (!part) issues.error('REF_PART_MISSING', file, pointer, `Unknown part "${partId}"`);
        else if (typeof value === 'string' && !Object.hasOwn(part.variants, value)) issues.error('REF_VARIANT_MISSING', file, pointer, `Unknown variant "${value}"`);
      }
    }
  }
}
