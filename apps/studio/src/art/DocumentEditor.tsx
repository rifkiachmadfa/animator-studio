/** Editor of one versioned standards document. Saving adds a version. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { request, send } from '../production/api.js';
import { Button, ErrorNotice, fieldClass, Loading } from '../ui/index.js';
import { splitTags } from '../library/shared.js';
import { ASSET_KINDS, PURPOSES, type ArtDocument, type Sections } from './shared.js';

type Field = 'palette' | 'requiredViews' | 'requiredParts' | 'allowedKinds' | 'size' | 'locked';
interface Props { kind: string; subject?: string; sections: Sections; fields: Field[]; versions?: number[] }

function Checks({ legend, name, options, selected }: { legend: string; name: string; options: string[]; selected: string[] }) {
  return (
    <fieldset className="text-sm">
      <legend className="pb-1">{legend}</legend>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {options.map((o) => <label key={o} className="flex items-center gap-1"><input type="checkbox" name={name} value={o} defaultChecked={selected.includes(o)} />{o}</label>)}
      </div>
    </fieldset>
  );
}

export function DocumentEditor({ kind, subject = '', sections, fields, versions }: Props) {
  const path = `/art/documents/${kind}?subject=${encodeURIComponent(subject)}`;
  const [document, setDocument] = useState<ArtDocument>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setError('');
    request<ArtDocument>(path).then(setDocument, (e: Error) => setError(e.message));
  }, [path]);
  useEffect(load, [load]);

  if (!document) return error ? <ErrorNotice message={error} onRetry={load} /> : <Loading />;
  const { content, version } = document;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '');
    const number = (name: string) => (value(name) ? Number(value(name)) : null);
    const next = {
      sections: Object.fromEntries(sections.map(([key]) => [key, value(`section.${key}`).trim()]).filter(([, text]) => text)),
      palette: splitTags(value('palette')),
      requiredViews: form.getAll('requiredViews').map(String),
      requiredParts: splitTags(value('requiredParts')),
      allowedKinds: form.getAll('allowedKinds').map(String),
      locked: form.getAll('locked').map(String),
      width: number('width'),
      height: number('height'),
      approvedVersion: number('approvedVersion'),
    };
    setBusy(true);
    setError('');
    send<ArtDocument>('PUT', path, { baseVersion: version, content: next })
      .then(setDocument, (e: Error) => setError(e.message)).finally(() => setBusy(false));
  }

  const has = (field: Field) => fields.includes(field);
  return (
    <form key={version} className="space-y-3" onSubmit={save}>
      <p className="text-sm text-neutral-500">{version === 0 ? 'Not saved yet' : `Version ${version}`}</p>
      {versions && (
        <label className="flex items-center gap-2 text-sm">Approved design version
          <select name="approvedVersion" defaultValue={content.approvedVersion ?? ''} className={fieldClass}>
            <option value="">None</option>
            {versions.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
      )}
      {sections.map(([key, label]) => (
        <label key={key} className="block space-y-1 text-sm">
          <span>{label}</span>
          <textarea name={`section.${key}`} defaultValue={content.sections[key] ?? ''} rows={3} maxLength={4000} className={`${fieldClass} w-full`} />
        </label>
      ))}
      {has('palette') && <label className="block space-y-1 text-sm"><span>Palette (hex colours, comma separated)</span>
        <input name="palette" defaultValue={content.palette.join(', ')} placeholder="#1a1a2e, #e94560" className={`${fieldClass} w-full`} /></label>}
      {has('requiredViews') && <Checks legend="Required reference views" name="requiredViews" options={PURPOSES} selected={content.requiredViews} />}
      {has('requiredParts') && <label className="block space-y-1 text-sm"><span>Required rig part ids, comma separated</span>
        <input name="requiredParts" defaultValue={content.requiredParts.join(', ')} className={`${fieldClass} w-full`} /></label>}
      {has('allowedKinds') && <Checks legend="Allowed asset categories" name="allowedKinds" options={ASSET_KINDS} selected={content.allowedKinds} />}
      {has('size') && <div className="flex flex-wrap gap-3 text-sm">
        {(['width', 'height'] as const).map((side) => <label key={side} className="flex items-center gap-2">Expected {side}
          <input type="number" name={side} min={1} max={8192} defaultValue={content[side] ?? ''} className={`${fieldClass} w-24`} /></label>)}
      </div>}
      {has('locked') && <Checks legend="Mandatory: a series cannot override these" name="locked"
        options={[...sections.map(([key]) => key), 'palette', 'requiredViews', 'requiredParts', 'allowedKinds', 'width', 'height']} selected={content.locked} />}
      <Button type="submit" primary disabled={busy}>Save</Button>
      <ErrorNotice message={error} onRetry={load} />
    </form>
  );
}
