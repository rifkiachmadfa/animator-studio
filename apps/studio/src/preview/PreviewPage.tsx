import { PackageLoadError, type AudioState, type RuntimePackage } from '@cas/scene-runtime';
import { useRef, type ReactNode } from 'react';
import { Controls } from './Controls.js';
import { Stage } from './Stage.js';
import { usePlayer, type LoadFiles } from './usePlayer.js';

/** Says why nothing can be heard, when something should. */
function soundNotice(audio: AudioState, playing: boolean): string | undefined {
  if (audio.status === 'unavailable') return `The preview is silent: ${audio.reason}`;
  if (audio.status === 'suspended' && playing) return 'Waiting for the browser to allow sound. Press Pause, then Play.';
  return undefined;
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

interface Props {
  loadFiles: LoadFiles;
  /** Authoring tools beside the preview. Receives the loaded package once ready. */
  side?: (pkg: RuntimePackage | undefined, playing: boolean) => ReactNode;
}

export function PreviewPage({ loadFiles, side }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const session = usePlayer(host, loadFiles);
  const ready = session.status === 'ready' ? session : undefined;
  // Until the manifest is read, assume the portrait format.
  const stage = ready?.pkg.manifest.stage ?? { width: 1080, height: 1920 };
  const playing = ready?.state.status === 'playing';
  const notice = ready && soundNotice(ready.audio, playing);

  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col bg-neutral-950 text-neutral-100 lg:h-full lg:flex-row">
    <main className="flex h-[85dvh] min-h-[560px] min-w-0 flex-1 flex-col gap-3 p-4 lg:h-full">
      <header>
        <h1 className="text-lg font-semibold">{ready?.pkg.manifest.title ?? 'CAS Studio Preview'}</h1>
        {notice && <p role="status" className="text-sm text-amber-400">{notice}</p>}
      </header>
      {ready && ready.pkg.warnings.length > 0 && (
        <details className="text-sm text-amber-400">
          <summary>{ready.pkg.warnings.length} package warnings</summary>
          <ul className="max-h-24 overflow-auto pl-5">
            {ready.pkg.warnings.map((w, i) => <li key={i} className="list-disc">{w.code}: {w.message}</li>)}
          </ul>
        </details>
      )}
      {session.status === 'loading' && <p role="status" className="text-sm text-neutral-400">Loading package…</p>}
      {session.status === 'error' && <LoadError error={session.error} />}
      <Stage host={host} width={stage.width} height={stage.height} />
      {ready && <Controls pkg={ready.pkg} player={ready.player} state={ready.state} audio={ready.audio} />}
    </main>
    {side && <aside className="overflow-y-auto p-4 lg:w-96">{side(ready?.pkg, playing)}</aside>}
    </div>
  );
}
