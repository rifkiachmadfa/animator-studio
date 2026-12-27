/** Projects, episodes, package import and renders (Phase 3F). All state lives in the API. */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { all, importZip, outputUrl, post, type Episode, type Job, type PackageRecord, type Project } from './api.js';

const POLL_MS = 1_000;
const button = 'rounded border border-current/30 px-3 py-1 disabled:opacity-40';
const field = 'rounded border border-current/30 bg-transparent px-2 py-1';
const active = (job: Job) => job.status === 'pending' || job.status === 'queued' || job.status === 'running';

/** A list from the API, reloaded on demand. An answer for an earlier path is ignored. */
function useList<T>(path: string | null, onError: (message: string) => void) {
  const [result, setResult] = useState<{ path: string; items: T[] }>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let stale = false;
    all<T>(path).then(
      (items) => !stale && setResult({ path, items }),
      (e: Error) => !stale && onError(e.message),
    );
    return () => void (stale = true);
  }, [path, version, onError]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { items: result && result.path === path ? result.items : [], reload };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-2"><h2 className="font-semibold">{title}</h2>{children}</section>;
}

function Choice<T extends { id: string }>({ items, selected, label, onSelect }:
  { items: T[]; selected: string; label: (item: T) => string; onSelect: (id: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" aria-pressed={item.id === selected} className={`${button} aria-pressed:font-bold aria-pressed:underline`}
            onClick={() => onSelect(item.id)}>{label(item)}</button>
        </li>
      ))}
    </ul>
  );
}

export function ProductionPage() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [episodeId, setEpisodeId] = useState('');

  const projects = useList<Project>('/projects', setError);
  const episodes = useList<Episode>(projectId ? `/projects/${projectId}/episodes` : null, setError);
  const packages = useList<PackageRecord>(episodeId ? `/episodes/${episodeId}/packages` : null, setError);
  const jobs = useList<Job>(episodeId ? `/renders?episodeId=${episodeId}` : null, setError);

  const polling = jobs.items.some(active);
  const reloadJobs = jobs.reload;
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(reloadJobs, POLL_MS);
    return () => clearInterval(timer);
  }, [polling, reloadJobs]);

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

  function submit(event: FormEvent<HTMLFormElement>, action: (text: string) => Promise<void>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get('text')).trim();
    if (text) void act(async () => {
      await action(text);
      form.reset();
    });
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="flex justify-between">
        <h1 className="text-xl font-bold">CAS Production</h1>
        <a href="#" className="underline">Preview</a>
      </header>
      {error && <p role="alert" className="whitespace-pre-line rounded border border-red-500 p-3 text-red-500">{error}</p>}

      <Section title="Projects">
        <Choice items={projects.items} selected={projectId} label={(p) => p.name}
          onSelect={(id) => { setProjectId(id); setEpisodeId(''); }} />
        <form className="flex gap-2" onSubmit={(e) => submit(e, async (name) => {
          const created = await post<Project>('/projects', { name });
          projects.reload();
          setProjectId(created.id);
          setEpisodeId('');
        })}>
          <input name="text" aria-label="Project name" placeholder="Project name" maxLength={200} required className={field} />
          <button className={button} disabled={busy}>Create project</button>
        </form>
      </Section>

      {projectId && (
        <Section title="Episodes">
          <Choice items={episodes.items} selected={episodeId} label={(e) => `${e.number}. ${e.title}`} onSelect={setEpisodeId} />
          <form className="flex gap-2" onSubmit={(e) => submit(e, async (title) => {
            const number = Math.max(0, ...episodes.items.map((item) => item.number)) + 1;
            const created = await post<Episode>(`/projects/${projectId}/episodes`, { number, title });
            episodes.reload();
            setEpisodeId(created.id);
          })}>
            <input name="text" aria-label="Episode title" placeholder="Episode title" maxLength={200} required className={field} />
            <button className={button} disabled={busy}>Create episode</button>
          </form>
        </Section>
      )}

      {episodeId && (
        <>
          <Section title="Packages">
            <label className="block">
              Import a package ZIP{' '}
              <input type="file" accept=".zip" disabled={busy} onChange={(e) => {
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
            <ul className="space-y-2">
              {packages.items.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2">
                  <span>{p.title} v{p.packageVersion} ({(p.totalFrames / p.fps).toFixed(1)} s)</span>
                  <button type="button" className={button} disabled={busy} onClick={() => void act(async () => {
                    await post<Job>('/renders', { packageRecordId: p.id });
                    jobs.reload();
                  })}>Render</button>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Renders">
            <ul className="space-y-3">
              {[...jobs.items].reverse().map((job) => {
                const source = packages.items.find((p) => p.id === job.packageRecordId);
                return (
                  <li key={job.id} className="space-y-1 rounded border border-current/20 p-3">
                    <p>
                      {source ? `${source.title} v${source.packageVersion}` : job.id} · {new Date(job.createdAt).toLocaleString()} ·{' '}
                      <strong>{job.cancelRequested && active(job) ? 'cancelling' : job.status}</strong>
                    </p>
                    {job.status === 'running' && job.progress && (
                      <p>
                        <progress value={job.progress.framesDone} max={job.progress.framesTotal} />{' '}
                        {job.progress.stage} {job.progress.framesDone}/{job.progress.framesTotal}
                      </p>
                    )}
                    {job.error && <p className="text-red-500">{job.error.code}: {job.error.message}</p>}
                    {job.warnings.map((w) => <p key={w}>Warning: {w}</p>)}
                    {active(job) && (
                      <button type="button" className={button} disabled={busy || job.cancelRequested} onClick={() => void act(async () => {
                        await post<Job>(`/renders/${job.id}/cancel`);
                        jobs.reload();
                      })}>Cancel</button>
                    )}
                    {job.status === 'completed' && (
                      <details>
                        <summary className="cursor-pointer">Video</summary>
                        <video controls preload="metadata" src={outputUrl(job.id)} className="max-h-96" />
                        <a href={outputUrl(job.id)} download={`cas-${job.id}.mp4`} className="underline">Download MP4</a>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        </>
      )}
    </main>
  );
}
