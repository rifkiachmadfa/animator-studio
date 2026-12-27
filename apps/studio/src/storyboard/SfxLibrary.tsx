/** Puts a sound of the SFX library on the selected scene of an episode package. */
import { searchSfx, verifySfx, type SfxSound } from '@cas/authoring';
import { samplesPerFrame } from '@cas/audio';
import { assetIdFor, type Asset, type LibraryFile } from '@cas/contracts';
import { useState } from 'react';
import { request } from '../production/api.js';
import { catalog, storage } from '../sfx/library.js';
import { soundKey, useLibraryPreview } from '../sfx/useLibraryPreview.js';
import { Button, ErrorNotice, fieldClass } from '../ui/index.js';
import { addSfx, type Draft } from './model.js';
import { rememberLibraryBytes } from './useDraft.js';

interface Props {
  sceneId: string;
  fps: number;
  /** Length of the selected scene. */
  frames: number;
  assets: readonly Asset[];
  change(edit: (draft: Draft) => Draft): void;
}

export function SfxLibrary({ sceneId, fps, frames, assets, change }: Props) {
  const preview = useLibraryPreview();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<SfxSound>();
  const [start, setStart] = useState(0);
  const [gain, setGain] = useState(0);
  const [loop, setLoop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const startFrame = Math.round(start * fps);
  const late = startFrame >= frames;

  async function add() {
    if (!chosen) return;
    preview.stop();
    setBusy(true);
    setError('');
    setDone('');
    try {
      const bytes = await storage.read(chosen.file);
      await verifySfx(chosen, bytes);
      const license = chosen.license.url ? `${chosen.license.name} (${chosen.license.url})` : chosen.license.name;
      const query = new URLSearchParams({
        name: chosen.name.slice(0, 100), extension: 'wav', license: `${license}. ${chosen.source}`.slice(0, 500), category: 'sfx',
      });
      const saved = await request<LibraryFile>(`/library/assets?${query}`, {
        method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array(bytes),
      });
      rememberLibraryBytes(saved.sha256, bytes);
      const id = assetIdFor(assets, `${chosen.assetId}-v${chosen.version}`, saved.sha256);
      const { sha256, type, extension, bytes: size, license: terms } = saved;
      const sound = { id, file: { sha256, type, extension, bytes: size, license: terms } };
      const length = Math.ceil(chosen.durationSamples / samplesPerFrame(fps));
      change((draft) => addSfx(draft, sceneId, sound, length, startFrame, gain, loop));
      setDone(`Added to ${sceneId}. Choose Save new version before rendering.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 text-sm" aria-label="Sound library">
      <h3 className="font-medium">Sound library</h3>
      <label className="block">Search
        <input className={`${fieldClass} w-full`} value={query} placeholder="footstep, door, key" onChange={(e) => setQuery(e.target.value)} />
      </label>
      <ul aria-label="Sounds" className="max-h-48 space-y-1 overflow-auto">
        {searchSfx(catalog.sounds, { query }).map((s) => {
          const playing = preview.state.status !== 'idle' && 'key' in preview.state && preview.state.key === soundKey(s);
          return (
            <li key={soundKey(s)} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
              <Button aria-label={`${playing ? 'Stop' : 'Play'} ${s.name}`} onClick={() => (playing ? preview.stop() : void preview.play(s))}>
                {playing ? 'Stop' : 'Play'}
              </Button>
              <Button aria-label={`Select ${s.name}`} aria-pressed={chosen?.assetId === s.assetId}
                onClick={() => { setChosen(s); setLoop(s.role === 'loop' || s.role === 'ambient'); setDone(''); setError(''); }}>
                {chosen?.assetId === s.assetId ? 'Selected' : 'Select'}
              </Button>
            </li>
          );
        })}
      </ul>
      <label className="block">Starts at (seconds)
        <input type="number" min={0} step={0.1} className={`${fieldClass} w-full`} value={start}
          onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} />
      </label>
      <label className="block">Volume (dB)
        <input type="number" min={-60} max={12} step={1} className={`${fieldClass} w-full`} value={gain}
          onChange={(e) => setGain(Math.min(12, Math.max(-60, Number(e.target.value) || 0)))} />
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />Loop</label>
      {late && <p className="text-amber-400">This scene is {(frames / fps).toFixed(1)} s long. Choose an earlier start.</p>}
      <Button primary disabled={!chosen || late || busy} onClick={() => void add()}>{busy ? 'Adding…' : 'Add to scene'}</Button>
      {done && <p role="status" className="text-accent">{done}</p>}
      <ErrorNotice message={error} />
    </section>
  );
}
