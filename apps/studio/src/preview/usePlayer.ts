import { createPlayer, loadPackage, type AudioState, type PackageFiles, type PlaybackState, type Player, type RuntimePackage } from '@cas/scene-runtime';
import { useEffect, useState, type RefObject } from 'react';

export type LoadFiles = (signal: AbortSignal) => Promise<PackageFiles>;

export type PlayerSession =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; pkg: RuntimePackage; player: Player; state: PlaybackState; audio: AudioState };

/** Loads a package and keeps one player mounted in `host`, at stage size. */
export function usePlayer(host: RefObject<HTMLDivElement | null>, loadFiles: LoadFiles): PlayerSession {
  const [session, setSession] = useState<PlayerSession>({ status: 'loading' });

  useEffect(() => {
    const abort = new AbortController();
    // Each run mounts into its own node, so a run that was cancelled cannot disturb the next.
    const mount = document.createElement('div');
    host.current!.append(mount);
    let player: Player | undefined;
    setSession({ status: 'loading' });

    void (async () => {
      try {
        const pkg = await loadPackage(await loadFiles(abort.signal));
        const created = await createPlayer(mount, pkg, { scale: 1, audio: { signal: abort.signal } });
        if (abort.signal.aborted) {
          created.destroy();
          return;
        }
        player = created;
        const publish = () => setSession({ status: 'ready', pkg, player: created, state: created.getState(), audio: created.audio.getState() });
        created.subscribe(publish);
        created.audio.subscribe(publish);
        publish();
      } catch (error) {
        if (!abort.signal.aborted) setSession({ status: 'error', error });
      }
    })();

    return () => {
      abort.abort();
      player?.destroy();
      mount.remove();
    };
  }, [host, loadFiles]);

  return session;
}
