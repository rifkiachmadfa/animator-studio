import { PackageLoadError, type RuntimePackage } from '@cas/scene-runtime';
import { useRef } from 'react';
import { Controls } from './Controls.js';
import { Stage } from './Stage.js';
import { usePlayer, type LoadFiles } from './usePlayer.js';

/** What the package contains that this preview does not output. */
function missingOutput(pkg: RuntimePackage, unsupported: readonly string[]): string[] {
  const hasAudio = (pkg.manifest.audio?.length ?? 0) > 0 || pkg.scenes.some((s) => s.data.audio.length > 0);
  return [...unsupported, ...(hasAudio ? ['audio'] : [])];
}

function LoadError({ error }: { error: unknown }) {
  return (
    <div role="alert" className="rounded-md border border-red-800 bg-red-950 p-4 text-sm">
      <p className="font-medium">The package could not be loaded.</p>
      {error instanceof PackageLoadError ? (
        <ul className="mt-2 list-disc pl-5">
          {error.issues.slice(0, 20).map((issue, i) => (
            <li key={i}>{issue.code} {issue.file}{issue.pointer}: {issue.message}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2">{error instanceof Error ? error.message : String(error)}</p>
      )}
    </div>
  );
}

export function PreviewPage({ loadFiles }: { loadFiles: LoadFiles }) {
  const host = useRef<HTMLDivElement>(null);
  const session = usePlayer(host, loadFiles);
  const ready = session.status === 'ready' ? session : undefined;
  // Until the manifest is read, assume the portrait format.
  const stage = ready?.pkg.manifest.stage ?? { width: 1080, height: 1920 };
  const missing = ready ? missingOutput(ready.pkg, ready.player.unsupported) : [];

  return (
    <main className="mx-auto flex h-full min-h-[560px] max-w-3xl flex-col gap-3 bg-neutral-950 p-4 text-neutral-100">
      <header>
        <h1 className="text-lg font-semibold">{ready?.pkg.manifest.title ?? 'CAS Studio Preview'}</h1>
        {missing.length > 0 && <p className="text-sm text-amber-400">Not in this preview yet: {missing.join(', ')}.</p>}
      </header>
      {session.status === 'loading' && <p role="status" className="text-sm text-neutral-400">Loading package…</p>}
      {session.status === 'error' && <LoadError error={session.error} />}
      <Stage host={host} width={stage.width} height={stage.height} />
      {ready && <Controls pkg={ready.pkg} player={ready.player} state={ready.state} />}
    </main>
  );
}
