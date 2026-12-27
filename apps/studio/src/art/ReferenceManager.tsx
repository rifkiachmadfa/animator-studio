/** Reference pictures of one subject, each with its purpose. */
import { useState, type FormEvent } from 'react';
import { useList } from '../data/useList.js';
import { contentUrl, type SharedAsset } from '../library/shared.js';
import { post, send } from '../production/api.js';
import { Button, Empty, ErrorNotice, fieldClass } from '../ui/index.js';
import { PURPOSES, type Reference } from './shared.js';

interface Props {
  subjectType: 'studio' | 'series' | 'character' | 'asset';
  subjectId?: string;
  versions?: number[];
  /** Character pictures recorded before purposes existed (ADR-008). */
  legacy?: string[];
  onRemoveLegacy?: (sha256: string) => void;
}

export function ReferenceManager({ subjectType, subjectId = '', versions, legacy = [], onRemoveLegacy }: Props) {
  const references = useList<Reference>(`/art/references?subjectType=${subjectType}&subjectId=${encodeURIComponent(subjectId)}`);
  const library = useList<SharedAsset>('/library/assets');
  const [error, setError] = useState('');
  const run = (action: Promise<unknown>) => {
    setError('');
    action.then(references.reload, (e: Error) => setError(e.message));
  };

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    run(post('/art/references', {
      subjectType, subjectId, subjectVersion: Number(form.get('version') ?? 0), sha256: String(form.get('sha256')),
      purpose: String(form.get('purpose')), note: String(form.get('note')),
    }).then(() => element.reset()));
  }

  const card = (key: string, sha256: string, caption: string, remove: () => void) => (
    <li key={key} className="w-32 space-y-1 text-xs">
      <a href={contentUrl(sha256)} target="_blank" rel="noreferrer">
        <img src={contentUrl(sha256)} alt={caption} className="h-28 w-32 rounded bg-neutral-700 object-contain" />
      </a>
      <p className="text-neutral-400">{caption}</p>
      <Button onClick={remove}>Remove</Button>
    </li>
  );

  return (
    <div className="space-y-3">
      {references.loaded && references.items.length + legacy.length === 0 && <Empty>No reference pictures yet. Upload pictures in Assets, then add them here.</Empty>}
      <ul className="flex flex-wrap gap-3">
        {references.items.map((r) => card(r.id, r.sha256, `${r.purpose}${r.subjectVersion ? `, version ${r.subjectVersion}` : ''}${r.note ? `: ${r.note}` : ''}`,
          () => run(send('DELETE', `/art/references/${r.id}`))))}
        {legacy.map((sha) => card(sha, sha, 'general', () => onRemoveLegacy?.(sha)))}
      </ul>
      <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={add}>
        <select name="sha256" required aria-label="Picture" defaultValue="" className={`${fieldClass} max-w-48`}>
          <option value="">Choose a picture</option>
          {library.items.filter((a) => a.type === 'svg' || a.type === 'image').map((a) => <option key={a.sha256} value={a.sha256}>{a.name}.{a.extension}</option>)}
        </select>
        <select name="purpose" aria-label="Purpose" className={fieldClass}>{PURPOSES.map((p) => <option key={p}>{p}</option>)}</select>
        {versions && <select name="version" aria-label="Applies to" className={fieldClass}>
          <option value="0">All versions</option>
          {versions.map((v) => <option key={v} value={v}>Version {v}</option>)}
        </select>}
        <input name="note" aria-label="Note" placeholder="Note" maxLength={2000} className={fieldClass} />
        <Button type="submit">Add reference</Button>
      </form>
      <ErrorNotice message={error || references.error || library.error} />
    </div>
  );
}
