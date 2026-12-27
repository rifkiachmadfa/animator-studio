import { useState } from 'react';
import { useList } from '../data/useList.js';
import type { Episode, Project } from '../production/api.js';
import { buttonClass, ErrorNotice, fieldClass, Panel } from '../ui/index.js';

export function ContextExport() {
  const projects = useList<Project>('/projects');
  const [projectId, setProjectId] = useState('');
  const [episodeId, setEpisodeId] = useState('');
  const episodes = useList<Episode>(projectId ? `/projects/${projectId}/episodes` : null);
  const query = new URLSearchParams({ projectId, ...(episodeId ? { episodeId } : {}) });

  return (
    <Panel title="Claude Context Pack">
      <p className="text-sm text-neutral-400">Style guide, series bible, characters, assets, reference pictures and the package contract. Extract the ZIP before adding its files to a Claude Project.</p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">Series (project)
          <select className={fieldClass} value={projectId} onChange={(e) => { setProjectId(e.target.value); setEpisodeId(''); }}>
            <option value="">Choose</option>
            {projects.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">Episode
          <select className={fieldClass} value={episodeId} onChange={(e) => setEpisodeId(e.target.value)}>
            <option value="">None</option>
            {episodes.items.map((e) => <option key={e.id} value={e.id}>{e.number}. {e.title}</option>)}
          </select>
        </label>
        {projectId && <a href={`/v1/art/context?${query}`} download="claude-context.zip" className={buttonClass}>Download</a>}
      </div>
      <ErrorNotice message={projects.error || episodes.error} />
    </Panel>
  );
}
