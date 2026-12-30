/** One episode from form to MP4: data, context export, package import and renders. All state lives in the API. */
import { useState } from 'react';
import { useList, usePolling } from '../data/useList.js';
import { CopyButton } from '../episode/CopyButton.js';
import { EpisodeForm } from '../episode/EpisodeForm.js';
import { ExportPanel } from '../episode/ExportPanel.js';
import { differences, PackageCard } from '../episode/PackageCard.js';
import { useChecks } from '../episode/useChecks.js';
import { OutputPreview } from '../renders/OutputPreview.js';
import { episodeRendersHref, jobHref, productionHref } from '../shell/routes.js';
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

function Workbench({ project, episode, saved }: { project: Project; episode: Episode; saved: () => void }) {
  const episodeId = episode.id;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const packages = useList<PackageRecord>(`/episodes/${episodeId}/packages`);
  const jobs = useList<Job>(`/renders?episodeId=${episodeId}`);
  usePolling(jobs.items.some(isActive), jobs.settled, jobs.reload);
  const checks = useChecks(packages.items.map((p) => p.id), episode.updatedAt);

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

  /** Each file is tried, so one refused ratio does not hide the other. */
  async function upload(files: File[]) {
    const failures: string[] = [];
    for (const file of files) {
      try {
        await importZip(episodeId, file);
      } catch (e) {
        failures.push((e as Error).message);
      }
    }
    packages.reload();
    if (failures.length > 0) throw new Error(failures.join('\n\n'));
  }

  const outdated = (p: PackageRecord) => packages.items.some((o) => o.packageId === p.packageId && o.packageVersion > p.packageVersion);
  const wanted = project.ratio === 'both' ? ['9:16', '16:9'] : [project.ratio];
  // The newest import of each ratio. A difference is never skipped here: it is accepted on the card.
  const newest = wanted.map((ratio) => [...packages.items].reverse().find((p) => {
    const check = checks[p.id];
    return !outdated(p) && check && 'ratio' in check && check.ratio === ratio;
  }));
  const bothReady = wanted.length === 2 && newest.every((p) => p && differences(checks[p.id]).length === 0);

  return (
    <>
      <EpisodeForm episode={episode} saved={saved} onDirty={setDirty} />
      <ExportPanel episode={episode} dirty={dirty} />
      <ErrorNotice message={error} />
      {error.startsWith('CAS menolak') && <CopyButton text={error} />}
      <ErrorNotice message={packages.error || jobs.error} onRetry={() => { packages.reload(); jobs.reload(); }} />

      <Panel title="3. Impor hasil Claude dan render">
        <label className="block text-sm">
          ZIP paket dari Claude{wanted.length === 2 && ' (boleh pilih dua sekaligus)'}
          <input type="file" accept=".zip" multiple disabled={busy} className="mt-1 block max-w-full" onChange={(e) => {
            const files = [...(e.currentTarget.files ?? [])];
            e.currentTarget.value = '';
            if (files.length > 0) void act(() => upload(files));
          }} />
        </label>
        {busy && <p role="status" className="text-sm text-neutral-400">Memproses…</p>}
        {packages.loading && <Loading />}
        {packages.loaded && packages.items.length === 0 && <Empty>Belum ada paket. Impor ZIP dari Claude.</Empty>}
        {wanted.length === 2 && packages.items.length > 0 && (
          <Button primary disabled={busy || !bothReady || jobs.items.some(isActive)} onClick={() => void act(async () => {
            try {
              for (const p of newest) await post<Job>('/renders', { packageRecordId: p!.id });
            } finally {
              jobs.reload();
            }
          })}>Render dua rasio</Button>
        )}
        {wanted.length === 2 && packages.items.length > 0 && !bothReady && (
          <p className="text-sm text-neutral-500">Aktif bila paket 9:16 dan 16:9 sudah ada tanpa perbedaan. Jika ada perbedaan, render per paket.</p>
        )}
        <ul className="divide-y divide-line">
          {packages.items.map((p) => (
            <PackageCard key={`${p.id}:${episode.updatedAt}`} record={p} check={checks[p.id]} outdated={outdated(p)} rendered={jobs.reload} />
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
                {job.error && (
                  <div className="space-y-2">
                    <p className="text-red-400">{job.error.code}: {job.error.message}</p>
                    <CopyButton text={`Render paket ${source?.packageId ?? ''} gagal di CAS. Periksa paketnya:\n- ${job.error.code}: ${job.error.message}`} />
                  </div>
                )}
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
  const project = projects.items.find((p) => p.id === projectId);
  const episode = episodes.items.find((e) => e.id === episodeId);

  return (
    <Page title="Episode" actions={<a href="#projects" className={`text-sm ${linkClass}`}>Manage projects and episodes</a>}>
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
      {episode && (
        <p className="flex gap-4 text-sm">
          <a className={linkClass} href={episodeRendersHref(episodeId)}>Render history of this episode</a>
        </p>
      )}
      {project && episode
        ? <Workbench key={episode.id} project={project} episode={episode} saved={episodes.reload} />
        : <Empty>{episodeId && episodes.loaded ? 'Episode tidak ditemukan. Pilih yang lain.' : 'Pilih proyek dan episode.'}</Empty>}
    </Page>
  );
}
