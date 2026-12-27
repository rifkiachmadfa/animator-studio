/** One job: its state from the API, its input snapshot and its video. */
import { isActive, type Job } from '../production/api.js';
import { jobHref, productionHref, storyboardHref } from '../shell/routes.js';
import { Button, ErrorNotice, JobStatus, linkClass, Loading, Panel } from '../ui/index.js';
import { hintFor } from './diagnostics.js';
import { OutputPreview } from './OutputPreview.js';
import { useSnapshot } from './snapshot.js';
import { SnapshotView } from './SnapshotView.js';

const time = (value: string | null) => (value ? new Date(value).toLocaleString() : '–');

export function JobProgress({ job }: { job: Job }) {
  if (job.status !== 'running' || !job.progress) return null;
  const { stage, framesDone, framesTotal } = job.progress;
  return (
    <div className="space-y-1">
      <progress className="h-2 w-full accent-accent" value={framesDone} max={framesTotal} aria-label={`Stage ${stage}`} />
      {/* The count restarts with each stage, so it is not a percentage of the whole job. */}
      <p className="tabular-nums text-neutral-400">Stage {stage}: {framesDone}/{framesTotal} frames</p>
    </div>
  );
}

export function JobDetail({ job, history, busy, cancel, again }: {
  job: Job;
  /** Every job of the same snapshot, oldest first. */
  history: readonly Job[];
  busy: boolean;
  cancel(): void;
  again(): void;
}) {
  const { snapshot, error, reload } = useSnapshot(job.packageRecordId);
  return (
    <Panel title={`Render ${job.id}`}>
      <div className="space-y-2 text-sm">
        <p className="flex flex-wrap items-center justify-between gap-2">
          <JobStatus job={job} />
          <span className="text-neutral-400">Created {time(job.createdAt)}. Started {time(job.startedAt)}. Finished {time(job.finishedAt)}. Attempts: {job.attempt}.</span>
        </p>
        <JobProgress job={job} />
        {job.error && (
          <div className="rounded border border-red-800 bg-red-950 p-2 text-red-200">
            <p className="whitespace-pre-wrap break-words">{job.error.code}: {job.error.message}</p>
            <p>{hintFor(job.error.code)}</p>
          </div>
        )}
        {job.warnings.map((w) => <p key={w} className="text-amber-400">Warning: {w}</p>)}
        <div className="flex flex-wrap gap-2">
          {isActive(job)
            ? <Button disabled={busy || job.cancelRequested} onClick={cancel}>Cancel render</Button>
            : <Button disabled={busy || !snapshot} onClick={again}>Render this snapshot again (new job)</Button>}
        </div>
        {job.status === 'completed' && <OutputPreview jobId={job.id} />}
        {history.length > 1 && (
          <details>
            <summary className="cursor-pointer">{history.length} jobs of this snapshot</summary>
            <ul className="py-1">
              {history.map((h) => (
                <li key={h.id} className="flex gap-3">
                  <a className={linkClass} href={jobHref(h.id)} aria-current={h.id === job.id ? 'true' : undefined}>{time(h.createdAt)}</a>
                  <JobStatus job={h} />
                  {h.error && <span className="text-red-400">{h.error.code}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
        <ErrorNotice message={error && `The input snapshot cannot be read.\n${error}`} onRetry={reload} />
        {!snapshot && !error && <Loading />}
        {snapshot && (
          <>
            <p className="flex flex-wrap gap-3">
              <a className={linkClass} href={storyboardHref(snapshot.project.id, snapshot.episode.id)}>Edit the episode</a>
              <a className={linkClass} href={productionHref(snapshot.project.id, snapshot.episode.id)}>Episode in Production</a>
            </p>
            <SnapshotView snapshot={snapshot} />
          </>
        )}
      </div>
    </Panel>
  );
}
