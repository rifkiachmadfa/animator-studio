/**
 * Transcript import, caption review and approval. No speech recognition runs in the
 * browser and no audio is sent anywhere: whisper.cpp runs through the local CLI.
 */
import {
  addCaption, analyzeVoiceOver, buildPackage, checkCaptions, checkTranscript, createCaptionDoc, deleteCaption, editCaption,
  hasManualEdits, mergeCaptions, packageCaptionContext, segmentTranscript, sha256, splitCaption,
  type CaptionContext, type CaptionDoc, type DraftCaption, type Language, type Transcript,
} from '@cas/authoring';
import { useEffect, useRef, useState } from 'react';
import type { Authoring } from '../authoring/useAuthoring.js';

const field = 'w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 py-2 text-sm';
const small = 'rounded-md bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-400';
const primary = 'rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40';
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface Scene {
  id: string;
  context: CaptionContext;
  audioSha256: string;
  voStartFrame: number;
  durationFrames: number;
  durationMs: number;
}

export function CaptionPanel({ authoring }: { authoring: Authoring }) {
  const ids = [...authoring.voiceOvers.keys()];
  const [chosen, setChosen] = useState('');
  const sceneId = ids.includes(chosen) ? chosen : (ids[0] ?? '');
  const voice = authoring.voiceOvers.get(sceneId);
  const [scene, setScene] = useState<Scene | null>(null);
  const [language, setLanguage] = useState<Language>('id');
  /** A segmentation waiting for permission to replace manual edits. */
  const [pending, setPending] = useState<CaptionDoc | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const cursor = useRef(new Map<number, number>());

  useEffect(() => {
    let stale = false;
    setScene(null);
    setPending(null);
    setError('');
    setNote('');
    if (!voice) return;
    void (async () => {
      try {
        const base = await authoring.base();
        const context = packageCaptionContext(base, sceneId);
        const manifest = JSON.parse(new TextDecoder().decode(base.get('manifest.json'))) as { scenes: { id: string; path: string }[] };
        const path = manifest.scenes.find((s) => s.id === sceneId)!.path;
        const { durationFrames } = JSON.parse(new TextDecoder().decode(base.get(path))) as { durationFrames: number };
        const analysis = analyzeVoiceOver(voice.bytes, context.fps);
        const voStartFrame = voice.startFrame ?? 0;
        const next = {
          id: sceneId, context, voStartFrame, audioSha256: await sha256(voice.bytes),
          durationFrames: Math.max(durationFrames, voStartFrame + analysis.frames), durationMs: Math.ceil(analysis.samples / 48),
        };
        if (!stale) setScene(next);
      } catch (e) {
        if (!stale) setError(message(e));
      }
    })();
    return () => { stale = true; };
  }, [sceneId, voice]);

  const ready = scene?.id === sceneId ? scene : null;
  const stored = authoring.docs.get(sceneId);
  const stale = ready && stored && (stored.audioSha256 !== ready.audioSha256 || stored.voStartFrame !== ready.voStartFrame);
  const doc = stale ? undefined : stored;
  const transcript = authoring.transcripts.get(sceneId);
  const current = transcript && ready && transcript.audioSha256 === ready.audioSha256 ? transcript : undefined;
  const problems = doc && ready ? checkCaptions(doc.captions, ready.context, ready.durationFrames) : [];
  const invalid = problems.some((p) => p.severity === 'error');
  const approved = doc && JSON.stringify(authoring.accepted.get(sceneId)) === JSON.stringify(doc);
  const status = busy ? 'Processing' : error ? 'Failed' : approved ? 'Completed' : doc ? 'Needs review' : 'Waiting';

  /** Replaces the captions, or asks first if that would lose manual work. */
  function offer(next: CaptionDoc) {
    if (stored && hasManualEdits(stored)) setPending(next);
    else authoring.setDoc(next);
  }

  function segment(from: Transcript, at: Scene) {
    offer(createCaptionDoc(at.id, at.audioSha256, at.voStartFrame, segmentTranscript(from, at.context, at.voStartFrame, at.durationFrames)));
  }

  async function importTranscript(file: File | undefined) {
    if (!file || !ready) return;
    setError('');
    setNote('');
    setBusy(true);
    try {
      if (file.size > 4 * 1_048_576) throw new Error('The transcript file is larger than 4 MB.');
      const next = checkTranscript(JSON.parse(await file.text()), ready.durationMs);
      if (next.audioSha256 !== ready.audioSha256) throw new Error('This transcript was made from a different recording.');
      authoring.setTranscript(ready.id, next);
      segment(next, ready);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function build(approve: boolean) {
    if (!doc) return;
    setBusy(true);
    setError('');
    setNote('');
    try {
      const accepted = new Map(authoring.accepted).set(sceneId, doc);
      const input = await authoring.compose(authoring.voiceOvers, accepted);
      const { files, report } = await buildPackage(input);
      if (approve) authoring.commit(files, report.packageVersion, authoring.voiceOvers, accepted);
      else authoring.preview(files);
      setNote(approve
        ? `Version ${report.packageVersion} is loaded. Choose ${sceneId} and press Play.`
        : `Draft on stage, not a version yet. Choose ${sceneId} and press Play.`);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const change = (next: CaptionDoc) => { authoring.setDoc(next); setNote(''); };
  const frameInput = (label: string, value: number, key: keyof Omit<DraftCaption, 'manual' | 'text'>, index: number, fps: number) => (
    <label className="block">{label} frame ({(value / fps).toFixed(2)} s)
      <input type="number" min={0} step={1} className={field} value={value}
        onChange={(e) => change(editCaption(doc!, index, { [key]: Math.trunc(Number(e.target.value)) }))} />
    </label>
  );

  return (
    <section aria-label="Captions" className="space-y-3 text-sm">
      <h2 className="text-base font-semibold">Captions</h2>
      {!voice && <p className="text-neutral-400">Add a voice-over first.</p>}
      {voice && (
        <>
          <p role="status">{status}</p>
          <label className="block">Caption scene
            <select className={field} value={sceneId} onChange={(e) => setChosen(e.target.value)}>
              {ids.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
          <label className="block">Spoken language
            <select className={field} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              <option value="id">Indonesian</option>
              <option value="en">English</option>
              <option value="auto">Detect automatically</option>
            </select>
          </label>
          <div className="space-y-1 text-neutral-400">
            <p>Engine: whisper.cpp on your computer. The browser cannot run it, and no cloud engine is set up, so your audio is not sent anywhere. Run it on your project folder, then import transcripts/{sceneId}.json.</p>
            <code className="block break-all rounded bg-neutral-900 p-2">pnpm --filter @cas/authoring-cli cas transcribe &lt;project&gt; {sceneId} --language {language} --whisper &lt;whisper-cli&gt; --model &lt;model&gt;</code>
          </div>
          <label className="block">Transcript file
            <input key={sceneId} type="file" accept=".json,application/json" className={field} disabled={!ready || busy}
              onChange={(e) => { void importTranscript(e.target.files?.[0]); e.target.value = ''; }} />
          </label>

          {error && <p role="alert" className="rounded-md border border-red-800 bg-red-950 p-3">{error}</p>}
          {stale && <p className="text-amber-400">The recording changed. The captions made for the old one are not used.</p>}
          {pending && (
            <div className="space-y-2 rounded-md border border-amber-700 p-3">
              <p>You edited these captions by hand. Replacing them discards your changes.</p>
              <div className="flex gap-2">
                <button type="button" className={small} onClick={() => { change(pending); setPending(null); }}>Replace my edits</button>
                <button type="button" className={small} onClick={() => setPending(null)}>Keep my edits</button>
              </div>
            </div>
          )}

          {current && (
            <details>
              <summary>{current.provider}, {current.model}: {current.units.length} {current.level === 'word' ? 'words' : 'segments'}{current.language ? `, language ${current.language}` : ''}</summary>
              {current.warnings.map((w) => <p key={w} className="text-amber-400">{w}</p>)}
              <ul className="max-h-40 overflow-auto tabular-nums">
                {current.units.map((u, i) => (
                  <li key={i}>{(u.startMs / 1000).toFixed(2)}–{(u.endMs / 1000).toFixed(2)} {u.text}{u.confidence === undefined ? '' : ` (${Math.round(u.confidence * 100)}%)`}</li>
                ))}
              </ul>
              <button type="button" className={small} onClick={() => ready && segment(current, ready)}>Segment again</button>
            </details>
          )}

          {doc && ready && doc.captions.map((caption, index) => (
            <fieldset key={index} className="space-y-2 rounded-md border border-neutral-700 p-3">
              <legend>Caption {index + 1}{caption.manual ? ', edited' : ''}</legend>
              <textarea aria-label={`Text of caption ${index + 1}`} className={field} rows={Math.max(2, caption.text.split('\n').length)} value={caption.text}
                onSelect={(e) => cursor.current.set(index, e.currentTarget.selectionStart)}
                onChange={(e) => change(editCaption(doc, index, { text: e.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                {frameInput('Start', caption.startFrame, 'startFrame', index, ready.context.fps)}
                {frameInput('End', caption.endFrame, 'endFrame', index, ready.context.fps)}
              </div>
              {problems.filter((p) => p.index === index).map((p) => (
                <p key={p.message} className={p.severity === 'error' ? 'text-red-400' : 'text-amber-400'}>{p.message}</p>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={small} title="Splits at the text cursor, halfway in time"
                  onClick={() => change(splitCaption(doc, index, cursor.current.get(index) ?? Math.floor(caption.text.length / 2), ready.context))}>Split</button>
                <button type="button" className={small} disabled={index === doc.captions.length - 1} onClick={() => change(mergeCaptions(doc, index, ready.context))}>Merge with next</button>
                <button type="button" className={small} onClick={() => change(deleteCaption(doc, index))}>Delete</button>
              </div>
            </fieldset>
          ))}

          {ready && (
            <button type="button" className={small}
              onClick={() => change(addCaption(doc ?? createCaptionDoc(ready.id, ready.audioSha256, ready.voStartFrame), ready.context.fps))}>Add caption</button>
          )}
          {doc && (
            <div className="space-y-2">
              <p className="text-neutral-400">Approving replaces all captions of this scene.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={small} disabled={busy || invalid} onClick={() => void build(false)}>Preview on stage</button>
                <button type="button" className={primary} disabled={busy || invalid || approved} onClick={() => void build(true)}>Approve and create version</button>
              </div>
            </div>
          )}
          {note && <p className="text-sky-400">{note}</p>}
        </>
      )}
    </section>
  );
}
