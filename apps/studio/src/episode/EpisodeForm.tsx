/** Title, script, narration audio and visual notes of one episode. */
import { useState, type FormEvent } from 'react';
import { toEpisodeWav } from '../audio/convert.js';
import { request, send, type Episode } from '../production/api.js';
import { Button, ErrorNotice, fieldClass, Panel } from '../ui/index.js';

const area = `${fieldClass} mt-1 block w-full`;

export function EpisodeForm({ episode, saved, onDirty }: { episode: Episode; saved: () => void; onDirty: (dirty: boolean) => void }) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const changed = () => { setDone(false); onDirty(true); };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '');
    setBusy(true);
    setError('');
    try {
      // The audio goes first: an unreadable file then changes nothing.
      if (file) {
        const wav = await toEpisodeWav(new Uint8Array(await file.arrayBuffer()));
        await request<Episode>(`/episodes/${episode.id}/audio`,
          { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: new Blob([new Uint8Array(wav)]) });
      }
      await send<Episode>('PATCH', `/episodes/${episode.id}`, { title: value('title').trim(), script: value('script'), visualNotes: value('visualNotes') });
      setFile(undefined);
      setDone(true);
      onDirty(false);
      saved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="1. Data episode">
      <form className="space-y-3 text-sm" onSubmit={(e) => void save(e)} onChange={changed}>
        <label className="block">Judul
          <input name="title" required pattern=".*\S.*" maxLength={200} defaultValue={episode.title} className={area} />
        </label>
        <label className="block">Naskah (satu baris = satu kalimat caption)
          <textarea name="script" rows={8} maxLength={20000} defaultValue={episode.script} className={area} />
        </label>
        <label className="block">Catatan visual
          <textarea name="visualNotes" rows={4} maxLength={8000} defaultValue={episode.visualNotes} className={area} />
        </label>
        <label className="block">Audio narasi (MP3 atau WAV)
          <input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" className="mt-1 block max-w-full" onChange={(e) => setFile(e.target.files?.[0])} />
        </label>
        {episode.hasAudio && !file && <audio controls preload="none" src={`/v1/episodes/${episode.id}/audio?v=${episode.updatedAt}`} className="w-full" />}
        <ErrorNotice message={error} />
        <Button type="submit" primary disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan episode'}</Button>
        {done && <span role="status" className="ml-3 text-emerald-400">Tersimpan</span>}
      </form>
    </Panel>
  );
}
