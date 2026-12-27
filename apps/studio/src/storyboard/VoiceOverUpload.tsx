/** Uploads a recording to the shared library and puts it on the selected scene (ADR-013). */
import { MAX_WAV_BYTES, parseWav, samplesPerFrame } from '@cas/audio';
import { assetIdFor, type Asset, type LibraryFile } from '@cas/contracts';
import { useState } from 'react';
import { request } from '../production/api.js';
import { Button, ErrorNotice, fieldClass } from '../ui/index.js';
import { toVoiceWav } from '../voiceover/convert.js';
import { addVoiceOver, type Draft } from './model.js';
import { rememberLibraryBytes } from './useDraft.js';

interface Props {
  sceneId: string;
  fps: number;
  assets: readonly Asset[];
  change(edit: (draft: Draft) => Draft): void;
}

export function VoiceOverUpload({ sceneId, fps, assets, change }: Props) {
  const [file, setFile] = useState<File>();
  const [start, setStart] = useState(0);
  const [license, setLicense] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function add() {
    if (!file) return;
    setBusy(true);
    setError('');
    setDone('');
    try {
      if (file.size > MAX_WAV_BYTES) throw new Error('The file is larger than 120 MB.');
      const { bytes } = await toVoiceWav(new Uint8Array(await file.arrayBuffer()));
      const frames = Math.ceil(parseWav(bytes).length / samplesPerFrame(fps));
      const query = new URLSearchParams({
        name: file.name.slice(0, 100), extension: 'wav', license: license.trim(), category: 'voiceover',
      });
      const saved = await request<LibraryFile>(`/library/assets?${query}`, {
        method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array(bytes),
      });
      rememberLibraryBytes(saved.sha256, bytes);
      const id = assetIdFor(assets, `vo-${saved.sha256.slice(0, 12)}`, saved.sha256);
      const { sha256, type, extension, bytes: size, license: terms } = saved;
      const sound = { id, file: { sha256, type, extension, bytes: size, license: terms } };
      change((draft) => addVoiceOver(draft, sceneId, sound, frames, Math.round(start * fps)));
      setDone(`Added to ${sceneId}. Choose Save new version before rendering.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 text-sm" aria-label="Voice-over">
      <h3 className="font-medium">Voice-over</h3>
      <p className="text-xs text-neutral-500">MP3, or 48 kHz PCM WAV. Adds another voice-over clip; existing clips stay in place. A short scene gets longer to fit.</p>
      <label className="block">Recording
        <input type="file" accept=".wav,.mp3,audio/wav,audio/mpeg" className={`${fieldClass} w-full`}
          onChange={(e) => { setFile(e.target.files?.[0]); setDone(''); setError(''); }} />
      </label>
      <label className="block">Starts at (seconds)
        <input type="number" min={0} step={0.1} className={`${fieldClass} w-full`} value={start}
          onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} />
      </label>
      <label className="block">License
        <input className={`${fieldClass} w-full`} value={license} maxLength={500} placeholder="For example: my own recording"
          onChange={(e) => setLicense(e.target.value)} />
      </label>
      <Button primary disabled={!file || !license.trim() || busy} onClick={() => void add()}>
        {busy ? 'Adding…' : 'Add voice-over clip'}
      </Button>
      {done && <p role="status" className="text-accent">{done}</p>}
      <ErrorNotice message={error} />
    </section>
  );
}
