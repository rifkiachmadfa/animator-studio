/** Package import and renders of one episode (Phase 3F). All state lives in the API. */
import { useState } from 'react';
import { useList, usePolling } from '../data/useList.js';
import { OutputPreview } from '../renders/OutputPreview.js';
import { ReviewAndRender } from '../renders/ReviewAndRender.js';
import { episodeRendersHref, jobHref, productionHref, storyboardHref } from '../shell/routes.js';
import { Button, Empty, ErrorNotice, fieldClass, JobStatus, linkClass, Loading, Page, Panel } from '../ui/index.js';
import { importZip, isActive, post, type Episode, type Job, type PackageRecord, type Project } from './api.js';

/** Asks for the file only once the section is opened. */
function Video({ jobId }: { jobId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer">Video</summary>
      {open && <OutputPreview jobId={jobId} />}
    </details>
  );
}

function Workbench({ episodeId }: { episodeId: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState('');
  const packages = useList<PackageRecord>(`/episodes/${episodeId}/packages`);
  const jobs = useList<Job>(`/renders?episodeId=${episodeId}`);
  usePolling(jobs.items.some(isActive), jobs.settled, jobs.reload);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ErrorNotice message={error} />
      <ErrorNotice message={packages.error || jobs.error} onRetry={() => { packages.reload(); jobs.reload(); }} />

      <Panel title="Packages">
        <label className="block text-sm">
          Import a package ZIP{' '}
          <input type="file" accept=".zip" disabled={busy} className="max-w-full file:mr-2 file:rounded file:border file:border-neutral-700 file:bg-neutral-800 file:px-3 file:py-1.5 file:text-neutral-100" onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (file) void act(async () => {
              try {
                await importZip(episodeId, file);
                packages.reload();
              } finally {
                input.value = '';
              }
            });
          }} />
        </label>
        {packages.loading && <Loading />}
        {packages.loaded && packages.items.length === 0 && <Empty>No packages in this episode yet. Import a ZIP to render it.</Empty>}
        <ul className="divide-y divide-line">
          {packages.items.map((p) => (
            <li key={p.id} className="space-y-1 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span>{p.title} v{p.packageVersion} <span className="text-neutral-500">({(p.totalFrames / p.fps).toFixed(1)} s, {p.fps} FPS)</span></span>
                <Button primary aria-expanded={review === p.id} onClick={() => setReview(review === p.id ? '' : p.id)}>
                  {review === p.id ? 'Close review' : 'Review and render'}
                </Button>
              </div>
              {packages.items.some((o) => o.packageId === p.packageId && o.packageVersion > p.packageVersion) && (
                <p className="text-neutral-500">A newer version of this package exists.</p>
              )}
              {review === p.id && <ReviewAndRender recordId={p.id} created={() => { setReview(''); jobs.reload(); }} />}
              {p.warnings.length > 0 && (
                <details className="text-amber-400">
                  <summary className="cursor-pointer">{p.warnings.length} package warnings</summary>
                  <ul className="list-disc pl-5">{p.warnings.map((w, i) => <li key={i}>{w.code} {w.file}: {w.message}</li>)}</ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Renders">
        {jobs.loading && <Loading />}
        {jobs.loaded && jobs.items.length === 0 && <Empty>No renders yet.</Empty>}
        <ul className="space-y-3">
          {[...jobs.items].reverse().map((job) => {
            const source = packages.items.find((p) => p.id === job.packageRecordId);
            return (
              <li key={job.id} className="space-y-2 rounded border border-line p-3 text-sm">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span>{source ? `${source.title} v${source.packageVersion}` : job.id} <span className="text-neutral-500">{new Date(job.createdAt).toLocaleString()}</span></span>
                  <JobStatus job={job} />
                </p>
                {job.status === 'running' && job.progress && (
                  <div className="space-y-1">
                    <progress className="h-2 w-full accent-accent" value={job.progress.framesDone} max={job.progress.framesTotal} />
                    <p className="tabular-nums text-neutral-400">{job.progress.stage} {job.progress.framesDone}/{job.progress.framesTotal}</p>
                  </div>
                )}
                {job.error && <p className="text-red-400">{job.error.code}: {job.error.message}</p>}
                {job.warnings.map((w) => <p key={w} className="text-amber-400">Warning: {w}</p>)}
                {isActive(job) && (
                  <Button disabled={busy || job.cancelRequested} onClick={() => void act(async () => {
                    await post<Job>(`/renders/${job.id}/cancel`);
                    jobs.reload();
                  })}>Cancel render</Button>
                )}
                {job.status === 'completed' && (
                  <Video jobId={job.id} />
                )}
                <a href={jobHref(job.id)} className={linkClass}>Render details</a>
              </li>
            );
          })}
        </ul>
      </Panel>
    </>
  );
}

/** The chosen project and episode are in the URL, so a reload keeps them. */
export function ProductionPage({ projectId, episodeId }: { projectId: string; episodeId: string }) {
  const projects = useList<Project>('/projects');
  const episodes = useList<Episode>(projectId ? `/projects/${projectId}/episodes` : null);
  const known = episodes.items.some((e) => e.id === episodeId);

  return (
    <Page title="Production" actions={<a href="#projects" className={`text-sm ${linkClass}`}>Manage projects and episodes</a>}>
      <ErrorNotice message={projects.error || episodes.error} onRetry={() => { projects.reload(); episodes.reload(); }} />
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          Project
          <select className={fieldClass} value={projectId} onChange={(e) => { location.hash = productionHref(e.target.value); }}>
            <option value="">Choose a project</option>
            {projects.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Episode
          <select className={fieldClass} value={episodeId} disabled={!projectId}
            onChange={(e) => { location.hash = productionHref(projectId, e.target.value); }}>
            <option value="">Choose an episode</option>
            {episodes.items.map((e) => <option key={e.id} value={e.id}>{e.number}. {e.title}</option>)}
          </select>
        </label>
      </div>
      {episodeId && known && (
        <p className="flex gap-4 text-sm">
          <a className={linkClass} href={storyboardHref(projectId, episodeId)}>Edit storyboard</a>
          <a className={linkClass} href={episodeRendersHref(episodeId)}>Render history of this episode</a>
        </p>
      )}
      {episodeId && known
        ? <Workbench key={episodeId} episodeId={episodeId} />
        : <Empty>{episodeId && episodes.loaded ? 'That episode was not found. Choose another.' : 'Choose a project and an episode to import packages and render.'}</Empty>}
    </Page>
  );
}
