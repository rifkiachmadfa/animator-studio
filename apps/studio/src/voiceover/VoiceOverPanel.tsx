/**
 * Voice-over ingestion, entirely in the browser: nothing is uploaded or stored.
 * Every build starts from the source package; the user confirms before it is made.
 */
import { MAX_WAV_BYTES, SAMPLE_RATE } from '@cas/audio';
import { buildPackage, planBuild, type BuildReport } from '@cas/authoring';
import type { RuntimePackage } from '@cas/scene-runtime';
import { useEffect, useRef, useState } from 'react';
import type { Authoring } from '../authoring/useAuthoring.js';
import { toVoiceWav } from './convert.js';

const field = 'w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 py-2 text-sm';
const button = 'rounded-md px-4 py-2 text-sm font-medium disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-400';
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const seconds = (samples: number) => `${(samples / SAMPLE_RATE).toFixed(2)} s`;

interface Props {
  pkg: RuntimePackage | undefined;
  authoring: Authoring;
}

export function VoiceOverPanel({ pkg, authoring }: Props) {
  const [sceneId, setSceneId] = useState('');
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array; converted: boolean } | null>(null);
  const [startFrame, setStartFrame] = useState(0);
  const [source, setSource] = useState('');
  const [license, setLicense] = useState('');
  const applied = authoring.voiceOvers;
  const [confirmReset, setConfirmReset] = useState(false);
  const [plan, setPlan] = useState<BuildReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  /** Decoding takes a while; only the latest choice may be applied. */
  const choice = useRef(0);
  const [converting, setConverting] = useState(false);

  const target = sceneId || pkg?.scenes[0]?.id || '';

  const input = () => {
    const voiceOvers = new Map(applied);
    if (file) voiceOvers.set(target, { bytes: file.bytes, startFrame, source, license });
    return authoring.compose(voiceOvers);
  };

  useEffect(() => {
    let stale = false;
    setPlan(null);
    setError('');
    if (!file || !pkg) return;
    void (async () => {
      try {
        const report = await planBuild(await input());
        if (!stale) setPlan(report);
      } catch (e) {
        if (!stale) setError(message(e));
      }
    })();
    return () => { stale = true; };
    // `input` reads only the values listed here.
  }, [file, target, startFrame, source, license, applied, pkg]);

  async function choose(chosen: File | undefined) {
    const id = ++choice.current;
    setFile(null);
    setConverting(false);
    setDone('');
    setError('');
    if (!chosen) return;
    if (chosen.size > MAX_WAV_BYTES) return setError('The file is larger than 120 MB.');
    setConverting(true);
    try {
      const voice = await toVoiceWav(new Uint8Array(await chosen.arrayBuffer()));
      if (id === choice.current) setFile({ name: chosen.name, ...voice });
    } catch (e) {
      if (id === choice.current) setError(message(e));
    } finally {
      if (id === choice.current) setConverting(false);
    }
  }

  /** The exact bytes CAS uses, for tools outside the tab such as the authoring CLI. */
  function download() {
    if (!file) return;
    const url = URL.createObjectURL(new Blob([new Uint8Array(file.bytes)], { type: 'audio/wav' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name.replace(/\.[^.]*$/, '') + '.wav';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function clear() {
    choice.current++;
    setConverting(false);
    setFile(null);
    setSource('');
    setLicense('');
    setStartFrame(0);
    if (picker.current) picker.current.value = '';
  }

  async function apply() {
    setBusy(true);
    setError('');
    try {
      const next = await input();
      const { files, report } = await buildPackage(next);
      clear();
      setDone(`Version ${report.packageVersion} is loaded. Press Play to hear it.`);
      authoring.commit(files, report.packageVersion, next.voiceOvers, authoring.accepted);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const change = plan?.scenes.find((s) => s.sceneId === target);
  const fps = pkg?.fps ?? 30;

  return (
    <section aria-label="Voice-over" className="space-y-3 text-sm">
      <h2 className="text-base font-semibold">Voice-over</h2>
      <p className="text-neutral-400">MP3, or 48 kHz PCM WAV (16 or 24 bit). MP3 is converted to WAV in this browser. The file stays in this browser tab; reloading discards your changes.</p>
      <label className="block">Voice-over scene
        <select className={field} value={target} disabled={!pkg} onChange={(e) => { setSceneId(e.target.value); clear(); setDone(''); }}>
          {pkg?.scenes.map((s) => <option key={s.id} value={s.id}>{s.id}{applied.has(s.id) ? ' (has voice-over)' : ''}</option>)}
        </select>
      </label>
      <label className="block">Recording
        <input ref={picker} type="file" accept=".wav,.mp3,audio/wav,audio/mpeg" className={field} disabled={!pkg} onChange={(e) => void choose(e.target.files?.[0])} />
      </label>
      <label className="block">Start frame
        <input type="number" min={0} step={1} className={field} value={startFrame} onChange={(e) => setStartFrame(Math.max(0, Math.trunc(Number(e.target.value))))} />
      </label>
      <label className="block">Source
        <input className={field} value={source} placeholder="Who recorded it, or where it came from" onChange={(e) => setSource(e.target.value)} />
      </label>
      <label className="block">License
        <input className={field} value={license} placeholder="The terms you may use it under" onChange={(e) => setLicense(e.target.value)} />
      </label>

      {error && <p role="alert" className="rounded-md border border-red-800 bg-red-950 p-3">{error}</p>}
      {converting && <p role="status" className="text-neutral-400">Reading the recording…</p>}
      {file?.converted && (
        <p className="text-neutral-400">
          Converted to 48 kHz, 16 bit WAV.{' '}
          <button type="button" className="underline" onClick={download}>Download WAV</button>
        </p>
      )}
      {done && <p role="status" className="text-sky-400">{done}</p>}

      {plan && change && (
        <div className="space-y-2 rounded-md border border-neutral-700 p-3">
          <h3 className="font-medium">Proposed version {plan.packageVersion}</h3>
          <p>Recording: {seconds(change.analysis.samples)} ({change.analysis.samples} samples, {change.analysis.frames} frames), {change.analysis.channels === 1 ? 'mono' : 'stereo'}, {change.analysis.bitsPerSample} bit.</p>
          <p>{change.analysis.audible ? `Audible from ${seconds(change.analysis.audible.start)} to ${seconds(change.analysis.audible.end)}.` : 'No audible part found.'} Silences of 200 ms or more: {change.analysis.silences.length === 0 ? 'none' : change.analysis.silences.map((s) => `${seconds(s.start)}–${seconds(s.end)}`).join(', ')}. Nothing is trimmed.</p>
          <p>Scene: {change.baseDurationFrames} → {change.durationFrames} frames ({(change.durationFrames / fps).toFixed(2)} s). {change.heldFrames > 0 ? `The last picture is held for ${change.heldFrames} frames.` : 'The duration stays the same.'}</p>
          <p>Video: {plan.totalFrames.before} → {plan.totalFrames.after} frames.</p>
          {change.fadeOut && change.heldFrames > 0 && <p>Fade-out moves from frame {change.fadeOut.before} to {change.fadeOut.after}.</p>}
          {[...change.extendedCues, ...plan.globalCues].map((c) => (
            <p key={c.id}>{c.id}: start {c.before.startFrame} → {c.after.startFrame}, length {c.before.durationFrames} → {c.after.durationFrames}.</p>
          ))}
          {plan.warnings.map((w) => <p key={w} className="text-amber-400">{w}</p>)}
          {authoring.accepted.has(target) && <p className="text-amber-400">If the recording or start frame changed, the approved captions of this scene are left out until you review them again.</p>}
          {plan.blockers.map((b) => <p key={b} className="text-red-400">{b}</p>)}
          <button type="button" className={`${button} bg-sky-600 text-white hover:bg-sky-500`} disabled={busy || plan.blockers.length > 0} onClick={() => void apply()}>
            Create version {plan.packageVersion}
          </button>
        </div>
      )}

      {(applied.size > 0 || authoring.sfx.length > 0 || authoring.decisions.size > 0 || Object.keys(authoring.briefs).length > 0) && (
        <button type="button" className={`${button} bg-neutral-800 hover:bg-neutral-700`} onClick={() => {
          if (!confirmReset) return setConfirmReset(true);
          setConfirmReset(false);
          authoring.reset();
          clear();
          setDone('');
        }}>
          {confirmReset ? 'Discard all recordings, captions, sounds and reviews' : 'Return to source package'}
        </button>
      )}
    </section>
  );
}
