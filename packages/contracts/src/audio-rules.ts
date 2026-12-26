/** WAV, source length, polyphony and provenance rules (PACKAGE_SPEC sections 5, 11 and 15). */
import { buildTimeline, checkCueSource, findPolyphonyExcess, MAX_PACKAGE_CUES, parseWav, samplesPerFrame, WavError } from '@cas/audio';
import type { IssueList } from './issues.js';
import type { PackageDocuments } from './types.js';

export function checkAudioRules(docs: PackageDocuments, files: ReadonlyMap<string, Uint8Array>, issues: IssueList): void {
  const { manifest, assetIndex, scenes } = docs;
  const assetFile = manifest.assetIndex;

  // Source length of every audio asset that could be parsed. The asset type decides, never the file name.
  const lengths = new Map<string, number>();
  assetIndex.assets.forEach((asset, i) => {
    if (asset.type !== 'audio') return;
    if (!asset.license?.trim()) issues.warn('ASSET_LICENSE_MISSING', assetFile, `/assets/${i}`, `Audio asset "${asset.id}" has no license`);
    const bytes = files.get(asset.path);
    if (!bytes) return; // Reported as REF_FILE_MISSING.
    try {
      lengths.set(asset.id, parseWav(bytes).length);
    } catch (e) {
      if (!(e instanceof WavError)) throw e;
      issues.error(e.code, asset.path, '', e.message);
    }
  });

  const timeline = buildTimeline({ manifest, scenes });
  const spf = samplesPerFrame(manifest.fps);
  const place = ({ scene, index }: (typeof timeline.cues)[number]['origin']) =>
    ({ file: scene === null ? 'manifest.json' : manifest.scenes[scene]!.path, pointer: `/audio/${index}` });

  for (const { cue, origin } of timeline.cues) {
    const length = lengths.get(cue.assetId);
    if (length === undefined) continue;
    const problem = checkCueSource(cue, length, spf);
    if (problem) issues.error(problem.code, place(origin).file, place(origin).pointer, problem.message);
  }

  if (timeline.cues.length > MAX_PACKAGE_CUES) issues.error('LIMIT_AUDIO_CUES', 'manifest.json', '', `More than ${MAX_PACKAGE_CUES} audio cues`);
  const excess = findPolyphonyExcess(timeline.cues.map((c) => c.cue));
  if (excess >= 0) {
    const { file, pointer } = place(timeline.cues[excess]!.origin);
    issues.error('LIMIT_AUDIO_POLYPHONY', file, pointer, 'More than 16 audio cues sound at once');
  }
}
