/** Proposal import, comparison and the owner's decision. Nothing is approved automatically. */
import { useCallback, useEffect, useState } from 'react';
import { useList } from '../data/useList.js';
import { CharacterThumbnail } from '../library/CharacterThumbnail.js';
import { post, request, type Project } from '../production/api.js';
import { Button, Empty, ErrorNotice, fieldClass, linkClass, Loading, Panel } from '../ui/index.js';
import type { Proposal, ProposalItem, ProposalSummary } from './shared.js';

const TONE = { pass: 'text-emerald-400', warn: 'text-amber-400', info: 'text-neutral-400' };

export function ProposalList() {
  const projects = useList<Project>('/projects');
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState('');
  const proposals = useList<ProposalSummary>(projectId ? `/art/proposals?projectId=${projectId}` : null);

  function upload(file: File) {
    setError('');
    request<Proposal>(`/art/proposals?projectId=${projectId}`, { method: 'POST', headers: { 'content-type': 'application/zip' }, body: file })
      .then((p) => { location.hash = `#art/proposals/${p.id}`; }, (e: Error) => setError(e.message));
  }

  return (
    <Panel title="Proposals from Claude">
      <label className="flex items-center gap-2 text-sm">Series (project)
        <select className={fieldClass} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Choose</option>
          {projects.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {projectId && <label className="block space-y-1 text-sm"><span>Import a proposal ZIP</span>
        <input type="file" accept=".zip" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) upload(file); }} /></label>}
      {projectId && proposals.loaded && proposals.items.length === 0 && <Empty>No proposals for this series.</Empty>}
      <ul className="divide-y divide-line">
        {proposals.items.map((p) => (
          <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
            <a href={`#art/proposals/${p.id}`} className={linkClass}>{p.title}</a>
            <span className="text-neutral-500">{p.items} items, {p.pending} to review, {p.invalid} invalid</span>
          </li>
        ))}
      </ul>
      <ErrorNotice message={error || projects.error || proposals.error} />
    </Panel>
  );
}

function Column({ heading, side }: { heading: string; side: { files: { label: string; url: string }[]; definition?: ProposalItem['preview']['proposed']['definition']; assetUrls?: Record<string, string> } }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{heading}</h3>
      {side.definition && <CharacterThumbnail def={side.definition} urls={side.assetUrls ?? {}} height={240} />}
      <ul className="flex flex-wrap gap-2">
        {side.files.map((f) => (
          <li key={f.label} className="w-28 text-xs">
            <img src={f.url} alt={f.label} className="h-24 w-28 rounded bg-neutral-700 object-contain" />
            <p className="break-all text-neutral-500">{f.label}</p>
          </li>
        ))}
      </ul>
      {!side.definition && side.files.length === 0 && <Empty>No pictures.</Empty>}
    </div>
  );
}

function ItemCard({ item, decide }: { item: ProposalItem; decide: (decision: string, comment: string) => void }) {
  const [comment, setComment] = useState(item.comment);
  const { proposed, current, references, style } = item.preview;
  const open = item.status === 'pending' || item.status === 'revision';
  const subject = String(item.data['assetId'] ?? item.data['characterId'] ?? proposed.definition?.id ?? '');
  return (
    <Panel title={`${item.ordinal + 1}. ${item.classification} ${subject} — ${item.status}`}>
      {typeof item.data['description'] === 'string' && <p className="text-sm">{item.data['description']}</p>}
      {item.diagnostics.map((d, i) => <p key={i} className={`text-sm ${d.level === 'error' ? 'text-red-400' : 'text-amber-400'}`}>{d.code}: {d.message}</p>)}
      <div className="grid gap-4 md:grid-cols-3">
        <Column heading="Proposed" side={proposed} />
        <Column heading={current ? `Current, version ${current.version}` : 'Current'} side={current ?? { files: [] }} />
        <Column heading="Approved references" side={{ files: references.map((r, i) => ({ url: r.url, label: `${i + 1}. ${r.label}` })) }} />
      </div>
      {style.length > 0 && <ul aria-label="Style rule checks" className="text-sm">
        {style.map((c, i) => <li key={i} className={TONE[c.status]}>{c.status}: {c.message}</li>)}
      </ul>}
      {(open || item.status === 'invalid') && (
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Review comment" placeholder="Comment" value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} className={`${fieldClass} grow`} />
          {open && <Button primary onClick={() => decide('approve', comment)}>Approve</Button>}
          {open && <Button onClick={() => decide('revise', comment)}>Request revision</Button>}
          <Button onClick={() => decide('reject', comment)}>Reject</Button>
        </div>
      )}
      {!open && item.status !== 'invalid' && item.comment && <p className="text-sm text-neutral-400">{item.comment}</p>}
    </Panel>
  );
}

export function ProposalDetail({ id }: { id: string }) {
  const [proposal, setProposal] = useState<Proposal>();
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    request<Proposal>(`/art/proposals/${id}`).then(setProposal, (e: Error) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  return (
    <>
      <a href="#art/proposals" className={`text-sm ${linkClass}`}>All proposals</a>
      <ErrorNotice message={error} onRetry={load} />
      {!proposal && !error && <Loading />}
      {proposal?.items.map((item) => <ItemCard key={item.ordinal} item={item} decide={(decision, comment) => {
        setError('');
        post<Proposal>(`/art/proposals/${id}/items/${item.ordinal}`, { decision, comment }).then(setProposal, (e: Error) => setError(e.message));
      }} />)}
    </>
  );
}
