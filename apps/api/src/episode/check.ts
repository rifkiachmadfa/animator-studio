/**
 * Compares a validated package with what CAS holds for its episode. The validator
 * already proved that each file matches the package's own index; this shows the
 * owner where the index differs from the library. Nothing here blocks or changes data.
 */
import { wavSamples, type PackageDocuments } from '@cas/contracts';
import type { Design } from '../art/design.js';
import type { Proposals } from '../art/proposals.js';
import type { Db } from '../db/database.js';
import type { Library } from '../library.js';
import { captionFonts, episodeMaterial, packageId, RATIOS, repositoryRoot, sfxHashes, sha256, type OutputRatio } from './material.js';

export interface Finding { level: 'diff' | 'info'; code: string; subject: string; message: string }
export interface PackageCheck { ratio: OutputRatio | null; findings: Finding[] }

/** Key order must not make two equal definitions look different. */
const canonical = (value: unknown): string => JSON.stringify(value, (_, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);

export function createPackageCheck(db: Db, library: Library, design: Design, proposals: Proposals) {
  return async (recordId: string): Promise<PackageCheck> => {
    const record = library.getPackage(recordId);
    const episode = library.getEpisode(record.episodeId);
    const project = library.getProject(episode.projectId);
    const docs = await library.documents(recordId);
    const manifest = docs.manifest;
    const characters = docs.characters as PackageDocuments['characters'];
    const index = (docs.assetIndex as PackageDocuments['assetIndex']).assets;
    const material = await episodeMaterial(db, design, proposals, project.id, episode.id);
    const findings: Finding[] = [];
    const diff = (code: string, subject: string, message: string) => void findings.push({ level: 'diff', code, subject, message });
    const info = (code: string, subject: string, message: string) => void findings.push({ level: 'info', code, subject, message });

    const { width, height } = manifest.stage;
    const ratio = (Object.keys(RATIOS) as OutputRatio[]).find((r) => RATIOS[r].width === width && RATIOS[r].height === height) ?? null;
    if (!ratio) diff('RATIO_UNKNOWN', 'stage', `Stage ${width}x${height} bukan 1080x1920 atau 1920x1080.`);
    else if (project.ratio !== 'both' && project.ratio !== ratio) diff('RATIO_MISMATCH', 'stage', `Proyek memakai ${project.ratio}, paket ini ${ratio}.`);
    else if (manifest.packageId !== packageId(project.name, episode.number, ratio)) {
      info('PACKAGE_ID', manifest.packageId, `packageId yang diminta: ${packageId(project.name, episode.number, ratio)}.`);
    }

    /** Ids already compared as part of a character. */
    const seen = new Set<string>();
    for (const definition of characters) {
      const found = material.characters.find((c) => c.record.characterKey === definition.id);
      if (!found) {
        diff('CHARACTER_UNKNOWN', definition.id, 'Karakter ini tidak ada di library proyek.');
        continue;
      }
      if (canonical(definition) !== canonical(found.version.definition)) {
        const other = found.record.versions.find((v) => canonical(definition) === canonical(v.definition));
        diff('CHARACTER_CHANGED', definition.id, other
          ? `Memakai versi ${other.version}, seharusnya versi ${found.version.version}.`
          : `character.json berbeda dari versi ${found.version.version} di library.`);
      }
      for (const [localId, hash] of Object.entries(found.version.assets)) {
        const entry = index.find((a) => a.id === localId);
        if (!entry) continue;
        seen.add(localId);
        if (entry.sha256 !== hash) diff('ASSET_CHANGED', localId, `Gambar part ${definition.id} berbeda dari library.`);
      }
    }

    const narration = episode.hasAudio ? await library.readEpisodeAudio(episode.id) : undefined;
    const narrationHash = narration && sha256(narration);
    const root = repositoryRoot();
    const sfx = sfxHashes(root);
    const fonts = new Set(captionFonts(root).map((f) => f.sha256));
    let narrationId: string | undefined;
    for (const entry of index) {
      if (seen.has(entry.id)) continue;
      const asset = material.assets.find((a) => a.key === entry.id);
      if (entry.sha256 === narrationHash) narrationId = entry.id;
      else if (asset) {
        const version = asset.versions.at(-1)!;
        if (entry.sha256 !== version.sha256) diff('ASSET_CHANGED', entry.id, `Berbeda dari versi ${version.version} di library.`);
      } else if (sfx.has(entry.id)) {
        if (!sfx.get(entry.id)!.has(entry.sha256)) diff('SFX_CHANGED', entry.id, 'File SFX berbeda dari katalog.');
      } else if (entry.type === 'font') {
        if (!fonts.has(entry.sha256)) diff('FONT_CHANGED', entry.id, 'Font ini bukan font caption dari CAS.');
      } else if (entry.type === 'audio') {
        diff(entry.id === 'narration' ? 'NARRATION_CHANGED' : 'AUDIO_UNKNOWN', entry.id,
          entry.id === 'narration' ? 'Narasi berbeda dari audio episode.' : 'Audio ini bukan narasi episode atau SFX katalog.');
      } else if (entry.id.startsWith('new-')) info('ASSET_NEW', entry.id, 'Aset baru buatan Claude, belum ada di library.');
      else diff('ASSET_UNKNOWN', entry.id, 'Tidak ada di library dan ID tidak diawali "new-".');
    }

    if (!narration) info('NARRATION_NOT_STORED', 'narration', 'Episode belum punya audio di CAS, jadi narasi tidak bisa dibandingkan.');
    else {
      const spf = 48_000 / manifest.fps;
      const frames = Math.ceil(wavSamples(narration) / spf);
      const cue = (manifest.audio ?? []).find((c) => c.assetId === (narrationId ?? 'narration'));
      if (!cue || cue.bus !== 'narration' || cue.startFrame !== 0) {
        diff('NARRATION_CUE', 'narration', 'Narasi harus menjadi cue bus "narration" di manifest.audio mulai frame 0.');
      } else if (cue.durationFrames < frames || (cue.trimStartFrames ?? 0) > 0) {
        diff('NARRATION_CUT', 'narration', `Narasi terpotong: butuh ${frames} frame utuh.`);
      }
      if (record.totalFrames < frames) diff('VIDEO_TOO_SHORT', 'narration', `Video ${record.totalFrames} frame, narasi ${frames} frame.`);
    }
    return { ratio, findings };
  };
}
