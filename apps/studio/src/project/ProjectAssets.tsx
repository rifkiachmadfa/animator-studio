/** Prompts for Claude, import of its proposal ZIP, and the owner's approval. */
import { useCallback, useEffect, useState } from 'react';
import type { Proposal, ProposalItem, ProposalSummary } from './types.js';
import { useList } from '../data/useList.js';
import { CharacterThumbnail } from '../library/CharacterThumbnail.js';
import { post, request } from '../production/api.js';
import { projectHref } from '../shell/routes.js';
import { Button, buttonClass, Empty, ErrorNotice, linkClass, Page, Panel } from '../ui/index.js';

type Result = Proposal & { failures?: { ordinal: number; message: string }[] };

const copy = (text: string, fail: (message: string) => void) => {
  navigator.clipboard.writeText(text).catch(() => fail('Tidak bisa menyalin ke clipboard.'));
};

function Prompt({ projectId, target, title }: { projectId: string; target: 'characters' | 'world'; title: string }) {
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const query = `projectId=${projectId}&target=${target}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <strong>{title}</strong>
        <a className={buttonClass} href={`/v1/art/prompt/pack?${query}`} download>Unduh ZIP untuk Claude</a>
        <Button onClick={() => {
          setError('');
          request<{ prompt: string }>(`/art/prompt?${query}`).then((r) => setPrompt(r.prompt), (e: Error) => setError(e.message));
        }}>Lihat prompt</Button>
        {prompt && <Button onClick={() => copy(prompt, setError)}>Salin prompt</Button>}
      </div>
      {prompt && <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-neutral-950 p-2 text-xs">{prompt}</pre>}
      <ErrorNotice message={error} />
    </div>
  );
}

const subjectOf = (item: ProposalItem) =>
  String(item.data['assetId'] ?? item.data['characterId'] ?? item.preview.proposed.definition?.id ?? item.classification);

function Item({ item, decide }: { item: ProposalItem; decide: (decision: 'approve' | 'reject') => void }) {
  const { proposed } = item.preview;
  const open = item.status === 'pending' || item.status === 'revision';
  return (
    <li className="space-y-1 rounded border border-line p-2 text-sm">
      <p className="break-all font-medium">{subjectOf(item)}</p>
      <p className="text-neutral-500">{item.classification}, {item.status}</p>
      {proposed.definition
        ? <CharacterThumbnail def={proposed.definition} urls={proposed.assetUrls} height={160} />
        : proposed.files.map((f) => <img key={f.label} src={f.url} alt={f.label} className="h-32 w-full rounded bg-neutral-700 object-contain" />)}
      {item.diagnostics.map((d, i) => <p key={i} className={d.level === 'error' ? 'text-red-400' : 'text-amber-400'}>{d.code}: {d.message}</p>)}
      <div className="flex gap-2">
        {open && <Button primary onClick={() => decide('approve')}>Setujui</Button>}
        {(open || item.status === 'invalid') && <Button onClick={() => decide('reject')}>Tolak</Button>}
      </div>
    </li>
  );
}

function Review({ id, onChange }: { id: string; onChange: () => void }) {
  const [proposal, setProposal] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback((action: () => Promise<Result>) => {
    setBusy(true);
    setError('');
    action().then(setProposal, (e: Error) => setError(e.message)).finally(() => setBusy(false));
  }, []);
  useEffect(() => run(() => request<Result>(`/art/proposals/${id}`)), [id, run]);
  const then = (action: () => Promise<Result>) => run(() => action().then((r) => { onChange(); return r; }));

  if (!proposal) return <ErrorNotice message={error} />;
  const problems = [
    ...proposal.items.flatMap((i) => i.diagnostics.filter((d) => d.level === 'error').map((d) => `${subjectOf(i)}: ${d.code} ${d.message}`)),
    ...(proposal.failures ?? []).map((f) => `item ${f.ordinal + 1}: ${f.message}`),
  ];
  return (
    <Panel title={proposal.title}>
      <div className="flex flex-wrap gap-2">
        <Button primary disabled={busy || !proposal.items.some((i) => i.status === 'pending')}
          onClick={() => then(() => post<Result>(`/art/proposals/${id}/approve-all`, {}))}>Setujui semua</Button>
        {problems.length > 0 && <Button onClick={() => copy(`CAS menolak item berikut, tolong perbaiki:\n${problems.join('\n')}`, setError)}>Salin error untuk Claude</Button>}
      </div>
      <ErrorNotice message={[error, ...(proposal.failures ?? []).map((f) => `Item ${f.ordinal + 1}: ${f.message}`)].filter(Boolean).join('\n')} />
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {proposal.items.map((item) => <Item key={item.ordinal} item={item}
          decide={(decision) => then(() => post<Result>(`/art/proposals/${id}/items/${item.ordinal}`, { decision, comment: '' }))} />)}
      </ul>
    </Panel>
  );
}

export function ProjectAssets({ projectId }: { projectId: string }) {
  const proposals = useList<ProposalSummary>(`/art/proposals?projectId=${projectId}`);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');

  function remove(id: string, title: string) {
    if (!window.confirm(`Hapus impor “${title}” dari daftar? Aset yang sudah disetujui tetap ada di library.`)) return;
    setError('');
    request<void>(`/art/proposals/${id}`, { method: 'DELETE' })
      .then(() => { setSelected((s) => (s === id ? '' : s)); proposals.reload(); }, (e: Error) => setError(e.message));
  }

  function upload(file: File) {
    setError('');
    request<Proposal>(`/art/proposals?projectId=${projectId}`, { method: 'POST', headers: { 'content-type': 'application/zip' }, body: file })
      .then((p) => { setSelected(p.id); proposals.reload(); }, (e: Error) => setError(e.message));
  }

  return (
    <Page title="Aset" actions={<a href={projectHref(projectId)} className={`text-sm ${linkClass}`}>Lanjut ke episode</a>}>
      <Panel title="1. Minta Claude membuat aset">
        <p className="text-sm text-neutral-400">Unggah ZIP ke chat Claude, lalu minta Claude mengikuti PROMPT.md.</p>
        <Prompt projectId={projectId} target="characters" title="Karakter" />
        <Prompt projectId={projectId} target="world" title="Props dan background" />
      </Panel>
      <Panel title="2. Impor hasil Claude">
        <input type="file" accept=".zip" aria-label="ZIP proposal dari Claude"
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) upload(file); }} />
        <ErrorNotice message={error || proposals.error} />
        {proposals.loaded && proposals.items.length === 0 && <Empty>Belum ada impor.</Empty>}
        <ul className="space-y-1">
          {proposals.items.map((p) => (
            <li key={p.id} className="flex flex-wrap gap-2 text-sm">
              <button type="button" className={linkClass} onClick={() => setSelected(p.id)}>{p.title}</button>
              <span className="text-neutral-500">{p.items} item, {p.pending} menunggu, {p.invalid} bermasalah</span>
              <button type="button" className="text-red-400 underline" aria-label={`Hapus ${p.title}`} onClick={() => remove(p.id, p.title)}>Hapus</button>
            </li>
          ))}
        </ul>
      </Panel>
      {selected && <Review key={selected} id={selected} onChange={proposals.reload} />}
    </Page>
  );
}
