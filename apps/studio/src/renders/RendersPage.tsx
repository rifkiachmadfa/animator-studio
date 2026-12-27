/** Render queue, history and outputs across all episodes. Every state comes from the API. */
import { useEffect, useState } from 'react';
import { useList, usePolling } from '../data/useList.js';
import { isActive, post, type Job, type Project } from '../production/api.js';
import { jobHref } from '../shell/routes.js';
import { Button, Empty, ErrorNotice, fieldClass, JobStatus, linkClass, Loading, Page, Panel } from '../ui/index.js';
import { hintFor } from './diagnostics.js';
import { JobDetail, JobProgress } from './JobDetail.js';
import { useSources } from './snapshot.js';

const STATUSES: Job['status'][] = ['pending', 'queued', 'running', 'completed', 'failed', 'cancelled'];
/** A queued job is normally claimed within a second. */
const WORKER_PATIENCE_MS = 15_000;

/** The API does not report worker health, so this only says what can be seen. */
function useWaiting(jobs: readonly Job[]): boolean {
  const oldest = jobs.some((j) => j.status === 'running') ? undefined : jobs.find((j) => j.status === 'queued')?.id;
  const [waiting, setWaiting] = useState('');
  useEffect(() => {
    if (!oldest) return;
    const timer = setTimeout(() => setWaiting(oldest), WORKER_PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [oldest]);
  return oldest !== undefined && waiting === oldest;
}

export function RendersPage({ jobId, episodeId }: { jobId: string; episodeId: string }) {
  const jobs = useList<Job>('/renders');
  const projects = useList<Project>('/projects');
  const [tab, setTab] = useState<'queue' | 'outputs'>('queue');
  const [status, setStatus] = useState('');
  const [projectId, setProjectId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  usePolling(jobs.items.some(isActive), jobs.settled, jobs.reload);
  const { sources, reload: reloadSources } = useSources(jobs.items.map((j) => j.packageRecordId));
  const waiting = useWaiting(jobs.items);

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      jobs.reload();
    }
  }

  const selected = jobs.items.find((j) => j.id === jobId);
  const shown = [...jobs.items].reverse().filter((job) => {
    const source = sources[job.packageRecordId];
    return (tab === 'outputs' ? job.status === 'completed' : !status || job.status === status)
      && (!projectId || source?.project.id === projectId)
      && (!episodeId || source?.episode.id === episodeId);
  });

  return (
    <Page title="Renders">
      <ErrorNotice message={jobs.error && `${jobs.error}\nThe statuses shown may be out of date.`} onRetry={() => { jobs.reload(); projects.reload(); reloadSources(); }} />
      <ErrorNotice message={error} />
      {waiting && (
        <p role="status" className="text-sm text-amber-400">
          No worker has taken the queued job yet. If this continues, run “pnpm build”, restart the API and check its log.
        </p>
      )}

      {jobId && !selected && jobs.loaded && <Empty>That render job was not found. It may have been removed with its episode.</Empty>}
      {selected && (
        <>
          <a className={`text-sm ${linkClass}`} href="#renders">Close details</a>
          <JobDetail key={selected.id} job={selected} busy={busy}
            history={jobs.items.filter((j) => j.packageRecordId === selected.packageRecordId)}
            cancel={() => void act(() => post<Job>(`/renders/${selected.id}/cancel`))}
            again={() => void act(async () => {
              const job = await post<Job>('/renders', { packageRecordId: selected.packageRecordId });
              location.hash = jobHref(job.id);
            })} />
        </>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(['queue', 'outputs'] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}
            className="rounded px-3 py-1.5 text-neutral-400 aria-pressed:bg-neutral-800 aria-pressed:text-accent">
            {t === 'queue' ? 'Queue and history' : 'Outputs'}
          </button>
        ))}
        <select aria-label="Project" className={`ml-auto ${fieldClass}`} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">All projects</option>
          {projects.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {tab === 'queue' && (
          <select aria-label="Status" className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        )}
        <Button onClick={() => { jobs.reload(); reloadSources(); }}>Refresh</Button>
        {episodeId && <a className={linkClass} href="#renders">Show all episodes</a>}
      </div>

      <Panel title={tab === 'queue' ? 'Jobs, newest first' : 'Completed renders'}>
        {jobs.loading && <Loading />}
        {jobs.loaded && shown.length === 0 && (
          <Empty>{jobs.items.length === 0 ? 'No renders yet. Review a package in Production to create one.' : 'Nothing matches these filters.'}</Empty>
        )}
        <ul className="divide-y divide-line text-sm">
          {shown.map((job) => {
            const source = sources[job.packageRecordId];
            return (
              <li key={job.id} className="space-y-1 py-2">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {source ? `${source.project.name} / ${source.episode.number}. ${source.episode.title} / ${source.record.title} v${source.record.packageVersion}` : 'Source not loaded'}
                  </span>
                  <JobStatus job={job} />
                </p>
                <p className="break-all text-neutral-500">
                  Job {job.id}. Created {new Date(job.createdAt).toLocaleString()}
                  {job.startedAt && `, started ${new Date(job.startedAt).toLocaleString()}`}
                  {job.finishedAt && `, finished ${new Date(job.finishedAt).toLocaleString()}`}
                  {tab === 'outputs' && source && `. ${source.record.fps} FPS, ${(source.record.totalFrames / source.record.fps).toFixed(1)} s`}
                </p>
                <JobProgress job={job} />
                {job.error && <p className="text-red-400">{job.error.code}: {job.error.message} {hintFor(job.error.code)}</p>}
                {job.warnings.map((w) => <p key={w} className="text-amber-400">Warning: {w}</p>)}
                <p className="flex flex-wrap items-center gap-3">
                  <a className={linkClass} href={jobHref(job.id)}>{tab === 'outputs' ? 'Preview and download' : 'Details'}</a>
                  {isActive(job) && (
                    <Button disabled={busy || job.cancelRequested} onClick={() => void act(() => post<Job>(`/renders/${job.id}/cancel`))}>Cancel render</Button>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      </Panel>
    </Page>
  );
}
