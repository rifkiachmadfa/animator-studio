/** A rig definition and the library SVG behind each of its asset ids. Saving never alters a saved version. */
import { useState } from 'react';
import { useList } from '../data/useList.js';
import { Button, ErrorNotice, fieldClass, linkClass } from '../ui/index.js';
import type { CharacterDef } from './data.js';
import type { SharedAsset, Version } from './shared.js';

function assetIds(text: string): string[] {
  try {
    const def = JSON.parse(text) as CharacterDef;
    return [...new Set(def.parts.flatMap((p) => Object.values(p.variants)))];
  } catch {
    return [];
  }
}

interface Props {
  initial?: Version;
  submitLabel: string;
  onSave: (input: { definition: unknown; assets: Record<string, string>; note: string }) => Promise<void>;
}

export function CharacterEditor({ initial, submitLabel, onSave }: Props) {
  const library = useList<SharedAsset>('/library/assets');
  const svgs = library.items.filter((a) => a.type === 'svg');
  const [text, setText] = useState(initial ? JSON.stringify(initial.definition, null, 2) : '');
  const [chosen, setChosen] = useState<Record<string, string>>(initial?.assets ?? {});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ids = assetIds(text);
  let characterId = '';
  try { characterId = (JSON.parse(text) as CharacterDef).id; } catch { /* Not JSON yet. */ }
  /** An id such as "sari-torso" matches a file uploaded as "torso" or "sari-torso". */
  const guess = (id: string) => svgs.find((a) => a.name === id || `${characterId}-${a.name}` === id)?.sha256 ?? '';
  const assets = Object.fromEntries(ids.map((id) => [id, chosen[id] ?? guess(id)]));

  async function save() {
    setBusy(true);
    setError('');
    try {
      const missing = ids.filter((id) => !assets[id]);
      if (missing.length > 0) throw new Error(`Choose an SVG for: ${missing.join(', ')}`);
      await onSave({ definition: JSON.parse(text) as unknown, assets, note });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <label className="block space-y-1">
        <span>Rig definition (a Package 1.0 character.json)</span>
        <input type="file" accept=".json" className="block" onChange={(e) => {
          void e.target.files?.[0]?.text().then(setText);
        }} />
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} spellCheck={false} className={`${fieldClass} w-full font-mono`} />
      </label>
      {ids.length > 0 && (
        <fieldset className="space-y-1">
          <legend>Art for each part. Upload missing SVG files in <a href="#assets" className={linkClass}>Assets</a>.</legend>
          {ids.map((id) => (
            <label key={id} className="flex flex-wrap items-center justify-between gap-2">
              {id}
              <select className={fieldClass} value={assets[id]} onChange={(e) => setChosen({ ...chosen, [id]: e.target.value })}>
                <option value="">Choose an SVG</option>
                {svgs.map((a) => <option key={a.sha256} value={a.sha256}>{a.name} ({a.sha256.slice(0, 6)})</option>)}
              </select>
            </label>
          ))}
        </fieldset>
      )}
      <input aria-label="Version note" placeholder="What changed" value={note} onChange={(e) => setNote(e.target.value)} className={`${fieldClass} w-full`} />
      <ErrorNotice message={error || library.error} />
      <Button primary disabled={busy || ids.length === 0} onClick={() => void save()}>{submitLabel}</Button>
    </div>
  );
}
