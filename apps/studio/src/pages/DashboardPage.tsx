/** Overview of what the API holds. Every number here is counted from its lists. */
import { useEffect, useState } from 'react';
import { useList, usePolling } from '../data/useList.js';
import { isActive, request, type Episode, type Job, type PackageRecord, type Project } from '../production/api.js';
import { jobHref, productionHref, projectHref } from '../shell/routes.js';
import { Empty, ErrorNotice, JobStatus, linkClass, Loading, Page, Panel } from '../ui/index.js';
import { CreateProjectForm } from './CreateProjectForm.js';

const RECENT = 5;
interface Source { title: string; href: string }

/** Jobs name only their package record; follow it to the episode for a title and a link. */
function useSources(jobs: Job[]) {
  const [sources, setSources] = useState<Record<string, Source>>({});
  const ids = [...new Set(jobs.map((j) => j.packageRecordId))].join(',');
  useEffect(() => {
    let stale = false;
    for (const id of ids ? ids.split(',') : []) {
      void (async () => {
        const record = await request<PackageRecord>(`/packages/${id}`);
        const episode = await request<Episode>(`/episodes/${record.episodeId}`);
        if (stale) return;
        const source = { title: `${record.title} v${record.packageVersion}`, href: productionHref(episode.projectId, episode.id) };
        setSources((old) => ({ ...old, [id]: source }));
      })().catch(() => { /* The row keeps its fallback name. */ });
    }
    return () => void (stale = true);
  }, [ids]);
  return sources;
}

export function DashboardPage() {
  const projects = useList<Project>('/projects');
  const jobs = useList<Job>('/renders');
  usePolling(jobs.items.some(isActive), jobs.settled, jobs.reload);

  const recentProjects = [...projects.items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, RECENT);
  // The API lists jobs oldest first.
  const recentJobs = jobs.items.slice(-RECENT).reverse();
  const sources = useSources(recentJobs);

  const count = (match: (job: Job) => boolean) => (jobs.loaded ? jobs.items.filter(match).length : '–');
  const stats: [string, number | string][] = [
    ['Projects', projects.loaded ? projects.items.length : '–'],
    ['Renders in progress', count(isActive)],
    ['Renders completed', count((j) => j.status === 'completed')],
    ['Renders failed', count((j) => j.status === 'failed')],
  ];
  const error = projects.error || jobs.error;

  return (
    <Page title="Dashboard">
      <ErrorNotice message={error} onRetry={() => { projects.reload(); jobs.reload(); }} />
      <dl className="grid grid-cols-2 divide-line rounded-md border border-line bg-surface md:grid-cols-4 md:divide-x">
        {stats.map(([label, value]) => (
          <div key={label} className="p-4">
            <dt className="text-sm text-neutral-400">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Recent projects">
          {projects.loading && <Loading />}
          {projects.loaded && projects.items.length === 0 && <Empty>No projects yet. Create one to start.</Empty>}
          <ul className="divide-y divide-line">
            {recentProjects.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">{p.name}</span>
                <a href={projectHref(p.id)} className={linkClass} aria-label={`Open ${p.name}`}>Open</a>
              </li>
            ))}
          </ul>
          <CreateProjectForm onCreated={projects.reload} />
        </Panel>

        <Panel title="Recent renders">
          <a href="#renders" className={`text-sm ${linkClass}`}>All renders and outputs</a>
          {jobs.loading && <Loading />}
          {jobs.loaded && jobs.items.length === 0 && <Empty>No renders yet. Import a package into an episode, then render it.</Empty>}
          <ul className="divide-y divide-line">
            {recentJobs.map((job) => {
              const source = sources[job.packageRecordId];
              return (
                <li key={job.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    {source ? <a href={source.href} className={linkClass}>{source.title}</a> : <span>Render {job.id.slice(0, 8)}</span>}
                    <p className="text-neutral-500">{new Date(job.createdAt).toLocaleString()}</p>
                  </div>
                  <a href={jobHref(job.id)} className={`ml-auto ${linkClass}`}>Details</a>
                  <JobStatus job={job} />
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </Page>
  );
}
