/**
 * Browse, audition and place library sounds. Placing one builds a new package version
 * that carries its own copy of the file.
 */
import { buildPackage, searchSfx, verifySfx, type SfxPlacement, type SfxSound } from '@cas/authoring';
import { createSoundPreview, type RuntimePackage, type SoundPreview, type SoundPreviewState } from '@cas/scene-runtime';
import { useEffect, useRef, useState } from 'react';
import type { Authoring } from '../authoring/useAuthoring.js';
import { catalog, storage } from './library.js';

const field = 'w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 py-2 text-sm';
const small = 'rounded-md bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-400';
const primary = 'rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40';
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const key = (s: SfxSound) => `${s.assetId}@${s.version}`;
const categoryName = (id: string) => catalog.categories.find((c) => c.id === id)?.name ?? id;

interface Props {
  pkg: RuntimePackage | undefined;
  /** The scene is playing; auditioning waits so two things never sound at once. */
  playing: boolean;
  authoring: Authoring;
}

const EMPTY = { startFrame: '0', durationFrames: '', gainDb: '0', fadeInFrames: '0', fadeOutFrames: '0', trimStartFrames: '0' };
type Form = typeof EMPTY;
const LABELS: Record<keyof Form, string> = {
  startFrame: 'Start frame', durationFrames: 'Length (frames)', gainDb: 'Volume (dB)',
  fadeInFrames: 'Fade in (frames)', fadeOutFrames: 'Fade out (frames)', trimStartFrames: 'Trim start (frames)',
};

export function SfxPanel({ pkg, playing, authoring }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState<readonly string[]>([]);
  /** Null until every file has been checked; then the reasons for those that failed. */
  const [broken, setBroken] = useState<ReadonlyMap<string, string> | null>(null);
  const [chosen, setChosen] = useState<SfxSound | null>(null);
  const [sceneId, setSceneId] = useState('');
  const [form, setForm] = useState<Form>(EMPTY);
  const [loop, setLoop] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState<SoundPreviewState>({ status: 'idle' });
  const preview = useRef<SoundPreview | null>(null);

  useEffect(() => {
    const created = createSoundPreview();
    created.subscribe(setSound);
    preview.current = created;
    return () => {
      preview.current = null;
      created.destroy();
    };
  }, []);

  useEffect(() => { if (playing) preview.current?.stop(); }, [playing]);

  useEffect(() => {
    let stale = false;
    void (async () => {
      const failed = new Map<string, string>();
      for (const s of catalog.sounds) {
        try {
          await verifySfx(s, await storage.read(s.file));
        } catch (e) {
          failed.set(key(s), message(e));
        }
      }
      if (!stale) setBroken(failed);
    })();
    return () => { stale = true; };
  }, []);

  const found = searchSfx(catalog.sounds, { query, category, tags });
  const allTags = [...new Set(catalog.sounds.flatMap((s) => s.tags))].sort();
  const target = sceneId || pkg?.scenes[0]?.id || '';
  const problems = [
    ...catalog.rejected.map((r) => `${r.assetId}${r.version === null ? '' : ` v${r.version}`}: ${r.message}`),
    ...[...(broken ?? [])].map(([id, why]) => `${id}: ${why}`),
  ];

  function choose(s: SfxSound) {
    preview.current?.stop();
    setChosen(s);
    setForm(EMPTY);
    setLoop(s.role === 'loop' || s.role === 'ambient');
    setError('');
    setNote('');
  }

  async function commit(placements: readonly SfxPlacement[], done: (version: number) => string) {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const input = await authoring.compose(authoring.voiceOvers, authoring.accepted, placements);
      const { files, report } = await buildPackage(input);
      authoring.commit(files, report.packageVersion, authoring.voiceOvers, authoring.accepted, placements);
      setNote([done(report.packageVersion), ...report.warnings].join(' '));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!chosen) return;
    preview.current?.stop();
    let n = 1;
    const used = new Set(authoring.sfx.map((p) => p.id));
    while (used.has(`sfx-cue-${n}`)) n++;
    const number = (name: keyof Form) => (form[name].trim() === '' ? 0 : Number(form[name]));
    try {
      const placement: SfxPlacement = {
        id: `sfx-cue-${n}`, sceneId: target, sound: chosen, bytes: await storage.read(chosen.file), loop,
        startFrame: number('startFrame'), gainDb: number('gainDb'), trimStartFrames: number('trimStartFrames'),
        fadeInFrames: number('fadeInFrames'), fadeOutFrames: number('fadeOutFrames'),
        ...(form.durationFrames.trim() === '' ? {} : { durationFrames: number('durationFrames') }),
      };
      await commit([...authoring.sfx, placement], (version) => `Added to ${target} in version ${version}. Press Play to hear it.`);
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <section aria-label="Sound library" className="space-y-3 text-sm">
      <h2 className="text-base font-semibold">Sound library</h2>
      <label className="block">Search sounds
        <input type="search" className={field} value={query} placeholder="Name, category or tag" onChange={(e) => setQuery(e.target.value)} />
      </label>
      <label className="block">Category
        <select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {catalog.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {allTags.length > 0 && (
        <details>
          <summary>Tags{tags.length > 0 ? ` (${tags.length} chosen)` : ''}</summary>
          <div className="mt-2 flex flex-wrap gap-1">
            {allTags.map((tag) => (
              <button key={tag} type="button" aria-pressed={tags.includes(tag)} className={`${small} aria-pressed:bg-sky-700`}
                onClick={() => setTags(tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag])}>{tag}</button>
            ))}
          </div>
        </details>
      )}

      {playing && <p className="text-neutral-400">Sound preview is off while the scene plays.</p>}
      {sound.status === 'failed' && <p role="alert" className="text-red-400">Cannot play the preview: {sound.reason}</p>}
      {problems.length > 0 && (
        <details className="text-amber-400">
          <summary>{problems.length} library entries rejected</summary>
          <ul className="list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </details>
      )}

      {found.length === 0 && (
        <p className="text-neutral-400">{catalog.sounds.length === 0 ? 'The sound library has no sounds yet.' : 'No sounds match these filters.'}</p>
      )}
      <ul aria-label="Sounds" className="max-h-96 space-y-2 overflow-auto">
        {found.map((s) => {
          const current = sound.status !== 'idle' && sound.status !== 'failed' && sound.key === key(s);
          const usable = broken !== null && !broken.has(key(s));
          return (
            <li key={key(s)} className={`space-y-1 rounded-md border p-3 ${chosen && key(chosen) === key(s) ? 'border-sky-500' : 'border-neutral-700'}`}>
              <h3 className="font-medium">{s.name}</h3>
              <p className="text-neutral-400">{categoryName(s.category)}, {s.duration.toFixed(2)} s, {s.audioFormat.channels === 1 ? 'mono' : 'stereo'} {s.audioFormat.bitDepth} bit, version {s.version}</p>
              <p>{s.description}</p>
              <p className="text-neutral-400">{s.tags.join(', ')}</p>
              <details className="text-neutral-400">
                <summary>Source and license</summary>
                <p>Source: {s.source}</p>
                <p>License: {s.license.name}{s.license.url ? ` (${s.license.url})` : ''}</p>
                <p>Commercial use: allowed. Attribution: {s.license.attributionRequired ? s.attribution : 'not required'}.</p>
                <p className="break-all">{s.assetId}, SHA-256 {s.sha256}</p>
              </details>
              <div className="flex gap-2">
                <button type="button" className={small} disabled={!current && (playing || !usable)} aria-label={`${current ? 'Stop' : 'Play'} ${s.name}`}
                  onClick={() => (current ? preview.current?.stop() : void preview.current?.play(key(s), () => storage.read(s.file)))}>
                  {current ? 'Stop' : 'Play'}
                </button>
                <button type="button" className={small} disabled={!usable} aria-label={`Select ${s.name}`} onClick={() => choose(s)}>Select</button>
              </div>
            </li>
          );
        })}
      </ul>

      {chosen && (
        <fieldset className="space-y-2 rounded-md border border-neutral-700 p-3">
          <legend>Add {chosen.name}</legend>
          <label className="block">Sound scene
            <select className={field} value={target} onChange={(e) => setSceneId(e.target.value)}>
              {pkg?.scenes.map((s) => <option key={s.id} value={s.id}>{s.id} ({s.durationFrames} frames)</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(LABELS) as (keyof Form)[]).map((name) => (
              <label key={name} className="block">{LABELS[name]}
                <input type="number" step={name === 'gainDb' ? 0.5 : 1} min={name === 'gainDb' ? -60 : 0} max={name === 'gainDb' ? 12 : undefined}
                  className={field} value={form[name]} placeholder={name === 'durationFrames' ? (loop ? 'to scene end' : 'whole sound') : undefined}
                  onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />Loop</label>
          <button type="button" className={primary} disabled={busy || !pkg} onClick={() => void add()}>Add to scene</button>
        </fieldset>
      )}

      {error && <p role="alert" className="rounded-md border border-red-800 bg-red-950 p-3">{error}</p>}
      {note && <p role="status" className="text-sky-400">{note}</p>}

      {authoring.sfx.length > 0 && (
        <ul aria-label="Added sounds" className="space-y-1">
          {authoring.sfx.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span>{p.sound.name}, {p.sceneId}, frame {p.startFrame}</span>
              <button type="button" className={small} disabled={busy} aria-label={`Remove ${p.sound.name} from ${p.sceneId}`}
                onClick={() => void commit(authoring.sfx.filter((other) => other.id !== p.id), (version) => `Removed in version ${version}.`)}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
