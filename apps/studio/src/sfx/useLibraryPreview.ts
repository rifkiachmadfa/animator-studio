/** The one library preview of the page: starting a sound stops the other, in any panel. */
import type { SfxSound } from '@cas/authoring';
import { createSoundPreview, type SoundPreview, type SoundPreviewState } from '@cas/scene-runtime';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storage } from './library.js';

export const soundKey = (s: Pick<SfxSound, 'assetId' | 'version'>) => `${s.assetId}@${s.version}`;

export function useLibraryPreview() {
  const [state, setState] = useState<SoundPreviewState>({ status: 'idle' });
  const player = useRef<SoundPreview | null>(null);

  useEffect(() => {
    const created = createSoundPreview();
    created.subscribe(setState);
    player.current = created;
    return () => {
      player.current = null;
      created.destroy();
    };
  }, []);

  const play = useCallback((s: SfxSound) => player.current?.play(soundKey(s), () => storage.read(s.file)), []);
  const stop = useCallback(() => player.current?.stop(), []);
  return useMemo(() => ({ state, play, stop }), [state, play, stop]);
}

export type LibraryPreview = ReturnType<typeof useLibraryPreview>;
