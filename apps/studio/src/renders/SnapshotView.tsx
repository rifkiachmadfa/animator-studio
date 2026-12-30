/** Identity, effective configuration, versions and hashes of one package snapshot. */
import type { ReactNode } from 'react';
import type { Snapshot } from './snapshot.js';

const Facts = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-3 gap-y-1">
    {rows.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-neutral-400">{label}</dt>
        <dd className="break-all">{value}</dd>
      </div>
    ))}
  </dl>
);
const Heading = ({ children }: { children: string }) => <h4 className="pt-2 font-semibold">{children}</h4>;

export function SnapshotView({ snapshot }: { snapshot: Snapshot }) {
  const { record, episode, project, documents, assets } = snapshot;
  const { manifest, renderProfile: profile, characters, scenes } = documents;
  const sounds = [...(manifest.audio ?? []), ...scenes.flatMap((s) => s.audio)];
  const soundIds = [...new Set(sounds.map((c) => c.assetId))];
  const asset = (id: string) => assets.find((a) => a.id === id);

  return (
    <div className="space-y-2 text-sm">
      <Heading>Snapshot</Heading>
      <Facts rows={[
        ['Series (project)', `${project.name} (${project.id})`],
        ['Episode', `${episode.number}. ${episode.title} (${episode.id})`],
        ['Package', `${record.title} v${record.packageVersion} (${record.packageId}, schema ${manifest.schemaVersion})`],
        ['Package SHA-256', <code key="h">{record.packageHash}</code>],
        ['Validated by', `validator ${record.validatorVersion} at import, ${new Date(record.createdAt).toLocaleString()}`],
      ]} />

      <Heading>Effective render configuration</Heading>
      <Facts rows={[
        ['Resolution', `${profile.width} × ${profile.height}`],
        ['Frame rate', `${profile.fps} FPS`],
        ['Length', `${record.totalFrames} frames (${(record.totalFrames / record.fps).toFixed(2)} s)`],
        ['Video', `${profile.container.toUpperCase()}, ${profile.video.codec}, ${profile.video.pixelFormat}, CRF ${profile.video.crf}, ${profile.color}`],
        ['Audio', sounds.length === 0 ? 'No audio cues: the video has no audio stream'
          : `${profile.audio.codec}, ${profile.audio.bitrateKbps} kbit/s, ${profile.audio.sampleRate} Hz, ${profile.audio.channels} channels`],
      ]} />
      <p className="text-neutral-500">The configuration comes from the package’s render profile. The API has no per-job settings.</p>

      <Heading>Characters</Heading>
      {characters.length === 0 && <p className="text-neutral-400">None.</p>}
      <ul className="space-y-1">
        {characters.map((c) => <li key={c.id}>{c.name} ({c.id}), design version {c.designVersion}, {c.status}.</li>)}
      </ul>

      <Heading>Audio references</Heading>
      {soundIds.length === 0 && <p className="text-neutral-400">None.</p>}
      <ul>
        {soundIds.map((id) => (
          <li key={id}>{id}: {sounds.filter((c) => c.assetId === id).length} cues{asset(id) ? '' : ' (not in the asset index)'}</li>
        ))}
      </ul>

      <details>
        <summary className="cursor-pointer">{assets.length} assets and their SHA-256</summary>
        <ul className="max-h-60 space-y-1 overflow-auto py-1">
          {assets.map((a) => (
            <li key={a.id} className="break-all">
              {a.id} ({a.type}) <code className="text-neutral-500">{a.sha256}</code>
            </li>
          ))}
        </ul>
      </details>
      {record.warnings.length > 0 && (
        <details className="text-amber-400">
          <summary className="cursor-pointer">{record.warnings.length} package warnings</summary>
          <ul className="list-disc pl-5">{record.warnings.map((w, i) => <li key={i}>{w.code} {w.file}: {w.message}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
