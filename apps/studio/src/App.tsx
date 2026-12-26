import { PreviewPage } from './preview/PreviewPage.js';
import { loadSampleFiles } from './sample.js';

export function App() {
  return <PreviewPage loadFiles={loadSampleFiles} />;
}
