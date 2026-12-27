import type { ReactNode } from 'react';
import type { Route } from './routes.js';

const ICONS: Record<Route['page'], string> = {
  dashboard: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  projects: 'M3 6h6l2 2h10v11H3z',
  characters: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 20c1-4 4-6 8-6s7 2 8 6',
  assets: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  production: 'M4 5h16v14H4zM10 9l5 3-5 3z',
  renders: 'M4 6h16M4 12h16M4 18h10',
  storyboard: 'M3 5h8v6H3zM13 5h8v6h-8zM3 13h8v6H3zM13 13h8v6h-8z',
  art: 'M12 3a9 9 0 1 0 0 18c2 0 1-3 3-3h3a3 3 0 0 0 3-3c0-7-4-12-9-12zM7 11h.01M10 7h.01M15 7h.01',
  preview: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
};

const MAIN = [
  ['dashboard', 'Dashboard'], ['projects', 'Projects'], ['characters', 'Characters'], ['assets', 'Assets'], ['art', 'Art Direction'], ['storyboard', 'Storyboard'], ['production', 'Production'], ['renders', 'Renders'],
] as const;

function Item({ page, label, current }: { page: Route['page']; label: string; current: Route['page'] }) {
  return (
    <li>
      <a href={`#${page}`} aria-current={page === current ? 'page' : undefined}
        className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100 aria-[current=page]:bg-neutral-800 aria-[current=page]:text-accent">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path d={ICONS[page]} />
        </svg>
        {label}
      </a>
    </li>
  );
}

/** Sidebar on wide screens, a wrapping top bar below that. Pages render their own <main>. */
export function AppShell({ current, children }: { current: Route['page']; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col lg:flex-row">
      <nav aria-label="Studio" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-surface p-2 lg:w-52 lg:flex-col lg:flex-nowrap lg:items-stretch lg:border-b-0 lg:border-r lg:p-3">
        <p className="px-2 text-sm font-semibold tracking-tight lg:pb-3">CAS Studio</p>
        <ul className="flex flex-wrap gap-1 lg:flex-col">
          {MAIN.map(([page, label]) => <Item key={page} page={page} label={label} current={current} />)}
        </ul>
        <ul className="lg:mt-auto">
          <Item page="preview" label="Sample preview" current={current} />
        </ul>
      </nav>
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">{children}</div>
    </div>
  );
}
