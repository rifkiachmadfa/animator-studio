/** The context ZIP and the scene prompt given to Claude. */
import { useEffect, useState } from 'react';
import { request, type Episode } from '../production/api.js';
import { Button, ErrorNotice, Panel } from '../ui/index.js';
import { CopyButton } from './CopyButton.js';

async function download(episodeId: string): Promise<void> {
  const response = await fetch(`/v1/episodes/${episodeId}/context`);
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message: string } } | null;
    throw new Error(body?.error?.message ?? `Ekspor gagal (HTTP ${response.status}).`);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'context.zip';
  link.click();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ExportPanel({ episode, dirty }: { episode: Episode; dirty: boolean }) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blocked = dirty ? 'Simpan perubahan episode dulu.'
    : !episode.script.trim() || !episode.hasAudio ? 'Isi naskah dan audio, lalu simpan.' : '';
  // A prompt shown earlier no longer describes a changed episode.
  useEffect(() => setPrompt(''), [episode.updatedAt, dirty]);

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    action().catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
  };

  return (
    <Panel title="2. Ekspor untuk Claude">
      <p className="text-sm text-neutral-400">{blocked || 'Unggah ZIP ke chat Claude baru, lalu minta Claude mengikuti PROMPT.md.'}</p>
      <div className="flex flex-wrap gap-2">
        <Button primary disabled={busy || !!blocked} onClick={() => run(() => download(episode.id))}>Unduh ZIP context</Button>
        <Button disabled={busy || !!blocked} onClick={() => run(async () => {
          setPrompt((await request<{ prompt: string }>(`/episodes/${episode.id}/prompt`)).prompt);
        })}>Lihat prompt</Button>
        {prompt && <CopyButton text={prompt} label="Salin prompt" />}
      </div>
      {prompt && <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-neutral-950 p-2 text-xs">{prompt}</pre>}
      <ErrorNotice message={error} />
    </Panel>
  );
}
