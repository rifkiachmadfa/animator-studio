/** The frame of both libraries: project choice (kept in the URL), loading and errors. */
import type { ReactNode } from 'react';
import { useList } from '../data/useList.js';
import type { Project } from '../production/api.js';
import { Empty, ErrorNotice, fieldClass, linkClass, Loading, Page } from '../ui/index.js';
import { useProjectLibrary } from './data.js';

interface Props {
  title: string;
  page: 'characters' | 'assets';
  projectId: string;
  children: (data: NonNullable<ReturnType<typeof useProjectLibrary>['data']>) => ReactNode;
}

export function LibraryPage({ title, page, projectId, children }: Props) {
  const projects = useList<Project>('/projects');
  const library = useProjectLibrary(projectId);
  return (
    <Page title={title} actions={<div className="flex flex-wrap items-center gap-3">
      <a href={`#${page}`} className={`text-sm ${linkClass}`}>Back to library</a>
      <label className="flex items-center gap-2 text-sm">
        Project
        <select className={fieldClass} value={projectId} onChange={(e) => { location.hash = `#${page}/from/${e.target.value}`; }}>
          <option value="">Choose a project</option>
          {projects.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    </div>}>
      <ErrorNotice message={projects.error} onRetry={projects.reload} />
      <ErrorNotice message={library.error} onRetry={library.reload} />
      {!projectId && <Empty>Choose a project to see what its imported packages contain.</Empty>}
      {library.loading && <Loading />}
      {library.data && children(library.data)}
    </Page>
  );
}
