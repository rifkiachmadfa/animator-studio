import { useCallback } from 'react';
import type { Authoring } from './authoring/useAuthoring.js';
import { CaptionPanel } from './captions/CaptionPanel.js';
import { PreviewPage } from './preview/PreviewPage.js';
import { HorrorPanel } from './horror/HorrorPanel.js';
import { loadSampleFiles } from './sample.js';
import { SfxPanel } from './sfx/SfxPanel.js';
import { useLibraryPreview } from './sfx/useLibraryPreview.js';
import { VoiceOverPanel } from './voiceover/VoiceOverPanel.js';

export function App({ authoring }: { authoring: Authoring }) {
  const { built } = authoring;
  const preview = useLibraryPreview();
  const loadFiles = useCallback(
    (signal: AbortSignal) => (built ? Promise.resolve(built) : loadSampleFiles(signal)),
    [built],
  );
  return (
    <PreviewPage loadFiles={loadFiles} side={(pkg, playing) => (
      <div className="space-y-8">
        <VoiceOverPanel pkg={pkg} authoring={authoring} />
        <CaptionPanel authoring={authoring} />
        <SfxPanel pkg={pkg} playing={playing} authoring={authoring} preview={preview} />
        <HorrorPanel pkg={pkg} playing={playing} authoring={authoring} preview={preview} />
      </div>
    )} />
  );
}
