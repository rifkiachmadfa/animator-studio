import { useCallback } from 'react';
import { useAuthoring } from './authoring/useAuthoring.js';
import { CaptionPanel } from './captions/CaptionPanel.js';
import { PreviewPage } from './preview/PreviewPage.js';
import { loadSampleFiles } from './sample.js';
import { SfxPanel } from './sfx/SfxPanel.js';
import { VoiceOverPanel } from './voiceover/VoiceOverPanel.js';

export function App() {
  const authoring = useAuthoring();
  const { built } = authoring;
  const loadFiles = useCallback(
    (signal: AbortSignal) => (built ? Promise.resolve(built) : loadSampleFiles(signal)),
    [built],
  );
  return (
    <PreviewPage loadFiles={loadFiles} side={(pkg, playing) => (
      <div className="space-y-8">
        <VoiceOverPanel pkg={pkg} authoring={authoring} />
        <CaptionPanel authoring={authoring} />
        <SfxPanel pkg={pkg} playing={playing} authoring={authoring} />
      </div>
    )} />
  );
}
