/** The application shell and its screens, chosen by the URL hash. */
import { useSyncExternalStore } from 'react';
import { ArtPage } from './art/ArtPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { AssetsPage } from './library/AssetsPage.js';
import { CharactersPage } from './library/CharactersPage.js';
import { ProjectsPage } from './pages/ProjectsPage.js';
import { PreviewPage } from './preview/PreviewPage.js';
import { ProductionPage } from './production/ProductionPage.js';
import { RendersPage } from './renders/RendersPage.js';
import { ProjectAssets } from './project/ProjectAssets.js';
import { ProjectForm } from './project/ProjectForm.js';
import { loadSampleFiles } from './sample.js';
import { AppShell } from './shell/AppShell.js';
import { parseRoute } from './shell/routes.js';

const subscribe = (notify: () => void) => {
  addEventListener('hashchange', notify);
  return () => removeEventListener('hashchange', notify);
};

export function Root() {
  const route = parseRoute(useSyncExternalStore(subscribe, () => location.hash));

  return (
    <AppShell current={route.page}>
      {route.page === 'dashboard' && <DashboardPage />}
      {route.page === 'projects' && (route.projectId === 'new' ? <ProjectForm />
        : route.section === 'bible' ? <ProjectForm key={route.projectId} projectId={route.projectId} />
        : route.section === 'assets' ? <ProjectAssets key={route.projectId} projectId={route.projectId} />
        : <ProjectsPage projectId={route.projectId} />)}
      {route.page === 'production' && <ProductionPage projectId={route.projectId} episodeId={route.episodeId} />}
      {route.page === 'renders' && <RendersPage jobId={route.jobId} episodeId={route.episodeId} />}
      {route.page === 'characters' && <CharactersPage id={route.id} projectId={route.projectId} />}
      {route.page === 'assets' && <AssetsPage id={route.id} projectId={route.projectId} />}
      {route.page === 'art' && <ArtPage section={route.section} id={route.id} />}
      {route.page === 'preview' && <PreviewPage loadFiles={loadSampleFiles} />}
    </AppShell>
  );
}
