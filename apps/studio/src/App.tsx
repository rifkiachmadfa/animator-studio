import type { PackageFiles } from '@cas/scene-runtime';
import { useCallback, useState } from 'react';
import { PreviewPage } from './preview/PreviewPage.js';
import { loadSampleFiles } from './sample.js';
import { VoiceOverPanel } from './voiceover/VoiceOverPanel.js';

export function App() {
  /** The generated version being previewed; null shows the source package. */
  const [built, setBuilt] = useState<PackageFiles | null>(null);
  const loadFiles = useCallback(
    (signal: AbortSignal) => (built ? Promise.resolve(built) : loadSampleFiles(signal)),
    [built],
  );
  return <PreviewPage loadFiles={loadFiles} side={(pkg) => <VoiceOverPanel pkg={pkg} onBuilt={setBuilt} />} />;
}
