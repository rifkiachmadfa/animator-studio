/** The application shell and its screens, chosen by the URL hash. */
import { useSyncExternalStore } from 'react';
import { App } from './App.js';
import { ArtPage } from './art/ArtPage.js';
import { useAuthoring } from './authoring/useAuthoring.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { AssetsPage } from './library/AssetsPage.js';
import { CharactersPage } from './library/CharactersPage.js';
import { ProjectsPage } from './pages/ProjectsPage.js';
import { ProductionPage } from './production/ProductionPage.js';
import { RendersPage } from './renders/RendersPage.js';
import { AppShell } from './shell/AppShell.js';
import { StoryboardPage } from './storyboard/StoryboardPage.js';
import { parseRoute } from './shell/routes.js';

const subscribe = (notify: () => void) => {
  addEventListener('hashchange', notify);
  return () => removeEventListener('hashchange', notify);
};

export function Root() {
  const route = parseRoute(useSyncExternalStore(subscribe, () => location.hash));
  // Held here so that unsaved authoring work outlives a visit to another screen.
  const authoring = useAuthoring();

  return (
    <AppShell current={route.page}>
      {route.page === 'dashboard' && <DashboardPage />}
      {route.page === 'projects' && <ProjectsPage projectId={route.projectId} />}
      {route.page === 'production' && <ProductionPage projectId={route.projectId} episodeId={route.episodeId} />}
      {route.page === 'renders' && <RendersPage jobId={route.jobId} episodeId={route.episodeId} />}
      {route.page === 'storyboard' && <StoryboardPage projectId={route.projectId} episodeId={route.episodeId} />}
      {route.page === 'characters' && <CharactersPage id={route.id} projectId={route.projectId} />}
      {route.page === 'assets' && <AssetsPage id={route.id} projectId={route.projectId} />}
      {route.page === 'art' && <ArtPage section={route.section} id={route.id} />}
      {route.page === 'preview' && <App authoring={authoring} />}
    </AppShell>
  );
}
