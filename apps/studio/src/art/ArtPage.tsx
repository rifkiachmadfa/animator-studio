/** Art Direction: standards, references, design assets, context export and proposals. */
import { useList } from '../data/useList.js';
import type { Project } from '../production/api.js';
import { ErrorNotice, fieldClass, Page, Panel } from '../ui/index.js';
import { ContextExport } from './ContextExport.js';
import { DesignAssets } from './DesignAssets.js';
import { DocumentEditor } from './DocumentEditor.js';
import { ProposalDetail, ProposalList } from './Proposals.js';
import { ReferenceManager } from './ReferenceManager.js';
import { ASSET_KINDS, CATEGORY_SECTIONS, SERIES_SECTIONS, STUDIO_SECTIONS } from './shared.js';

const TABS = [['', 'Studio guide'], ['series', 'Series bible'], ['standards', 'Asset standards'], ['assets', 'Design assets'], ['context', 'Context pack'], ['proposals', 'Proposals']] as const;

function Series({ id }: { id: string }) {
  const projects = useList<Project>('/projects');
  return (
    <>
      <label className="flex items-center gap-2 text-sm">Series (project)
        <select className={fieldClass} value={id} onChange={(e) => { location.hash = `#art/series/${e.target.value}`; }}>
          <option value="">Choose</option>
          {projects.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <ErrorNotice message={projects.error} onRetry={projects.reload} />
      {id && <>
        <Panel title="Series bible">
          <DocumentEditor key={id} kind="series" subject={id} sections={SERIES_SECTIONS}
            fields={['palette', 'requiredViews', 'requiredParts', 'allowedKinds', 'size']} />
        </Panel>
        <Panel title="Series references"><ReferenceManager key={id} subjectType="series" subjectId={id} /></Panel>
      </>}
    </>
  );
}

export function ArtPage({ section, id }: { section: string; id: string }) {
  return (
    <Page title="Art Direction">
      <nav aria-label="Art Direction" className="flex flex-wrap gap-1">
        {TABS.map(([key, label]) => (
          <a key={key} href={key ? `#art/${key}` : '#art'} aria-current={key === section ? 'page' : undefined}
            className="rounded px-2 py-1 text-sm text-neutral-400 hover:bg-neutral-800 aria-[current=page]:bg-neutral-800 aria-[current=page]:text-accent">{label}</a>
        ))}
        <a href="#characters" className="rounded px-2 py-1 text-sm text-neutral-400 hover:bg-neutral-800">Character standards ↗</a>
      </nav>
      {section === '' && <>
        <Panel title="Global studio style guide">
          <DocumentEditor kind="studio" sections={STUDIO_SECTIONS}
            fields={['palette', 'requiredViews', 'requiredParts', 'allowedKinds', 'size', 'locked']} />
        </Panel>
        <Panel title="Style references"><ReferenceManager subjectType="studio" /></Panel>
      </>}
      {section === 'series' && <Series id={id} />}
      {section === 'standards' && ASSET_KINDS.map((kind) => (
        <details key={kind} className="rounded-md border border-line bg-surface p-3">
          <summary className="cursor-pointer text-sm font-semibold">{kind}</summary>
          <div className="pt-3"><DocumentEditor kind="asset-category" subject={kind} sections={CATEGORY_SECTIONS} fields={['palette', 'requiredViews', 'size']} /></div>
        </details>
      ))}
      {section === 'assets' && <DesignAssets id={id} />}
      {section === 'context' && <ContextExport />}
      {section === 'proposals' && (id ? <ProposalDetail key={id} id={id} /> : <ProposalList />)}
    </Page>
  );
}
