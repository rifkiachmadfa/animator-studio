/** Project browser: projects on the left, the selected project's episodes on the right. */
import { useState, type FormEvent } from 'react';
import { useList } from '../data/useList.js';
import { post, type Episode, type Project } from '../production/api.js';
import { episodeRendersHref, productionHref, projectHref } from '../shell/routes.js';
import { Button, Empty, ErrorNotice, fieldClass, linkClass, Loading, Page, Panel } from '../ui/index.js';
import { CreateProjectLink } from './CreateProjectForm.js';

function Episodes({ project }: { project: Project }) {
  const episodes = useList<Episode>(`/projects/${project.id}/episodes`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get('title')).trim();
    if (!title) return;
    setBusy(true);
    setError('');
    try {
      const number = Math.max(0, ...episodes.items.map((e) => e.number)) + 1;
      await post<Episode>(`/projects/${project.id}/episodes`, { number, title });
      form.reset();
      episodes.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={`Episodes of ${project.name}`}>
      <p className="flex gap-3 text-sm">
        <a href={`#projects/${project.id}/bible`} className={linkClass}>Series bible dan rasio</a>
        <a href={`#projects/${project.id}/assets`} className={linkClass}>Aset dari Claude</a>
      </p>
      {project.description && <p className="text-sm text-neutral-400">{project.description}</p>}
      <ErrorNotice message={episodes.error} onRetry={episodes.reload} />
      {episodes.loading && <Loading />}
      {episodes.loaded && episodes.items.length === 0 && <Empty>No episodes yet. Add the first one below.</Empty>}
      <ul className="divide-y divide-line">
        {episodes.items.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate">{e.number}. {e.title}</span>
            <a href={episodeRendersHref(e.id)} className={`ml-auto ${linkClass}`} aria-label={`Open renders of ${e.title}`}>Renders</a>
            <a href={productionHref(project.id, e.id)} className={linkClass} aria-label={`Open ${e.title} in production`}>Open in production</a>
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => void create(e)}>
        <input name="title" aria-label="Episode title" placeholder="Episode title" maxLength={200} required className={fieldClass} />
        {/* The next number is taken from the list, so wait until it has been read. */}
        <Button type="submit" disabled={busy || !episodes.loaded}>Create episode</Button>
      </form>
      <ErrorNotice message={error} />
    </Panel>
  );
}

export function ProjectsPage({ projectId }: { projectId: string }) {
  const projects = useList<Project>('/projects');
  const selected = projects.items.find((p) => p.id === projectId);

  return (
    <Page title="Projects" actions={<CreateProjectLink />}>
      <ErrorNotice message={projects.error} onRetry={projects.reload} />
      {projects.loading && <Loading />}
      {projects.loaded && projects.items.length === 0 && <Empty>No projects yet. Start with “Proyek baru”.</Empty>}
      {projects.items.length > 0 && (
        <div className="grid items-start gap-5 md:grid-cols-[16rem_1fr]">
          <ul className="space-y-1">
            {projects.items.map((p) => (
              <li key={p.id}>
                <a href={projectHref(p.id)} aria-current={p.id === projectId ? 'true' : undefined}
                  className="block truncate rounded border border-line px-3 py-2 text-sm hover:bg-neutral-800 aria-[current=true]:border-accent">
                  {p.name}
                </a>
              </li>
            ))}
          </ul>
          {selected
            ? <Episodes key={selected.id} project={selected} />
            : <Empty>{projectId ? 'That project was not found. Choose another.' : 'Choose a project to see its episodes.'}</Empty>}
        </div>
      )}
    </Page>
  );
}
