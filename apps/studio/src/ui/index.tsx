/** Small shared pieces of the workspace. */
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Job } from '../production/api.js';

export const buttonClass = 'inline-flex items-center justify-center rounded border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700 disabled:opacity-40';
export const fieldClass = 'min-w-0 rounded border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-sm';
export const linkClass = 'text-accent underline-offset-2 hover:underline';

export function Button({ primary, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return <button type="button" {...props}
    className={`${buttonClass} ${primary ? '!border-accent !bg-accent font-medium !text-neutral-950 hover:brightness-110' : ''} ${className}`} />;
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        {actions}
      </header>
      {children}
    </main>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="text-sm text-neutral-400">{children}</p>;
export const Loading = () => <p role="status" className="text-sm text-neutral-400">Loading…</p>;

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-800 bg-red-950 p-3 text-sm text-red-200">
      <p className="whitespace-pre-line">{message}</p>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

const TONE: Record<Job['status'], string> = {
  pending: 'text-neutral-300', queued: 'text-neutral-300', running: 'text-accent',
  completed: 'text-emerald-400', failed: 'text-red-400', cancelled: 'text-amber-400',
};

export function JobStatus({ job }: { job: Job }) {
  const cancelling = job.cancelRequested && (job.status === 'pending' || job.status === 'queued' || job.status === 'running');
  return <strong className={`text-sm font-medium ${TONE[job.status]}`}>{cancelling ? 'cancelling' : job.status}</strong>;
}
