/**
 * Scene briefs, rule-based suggestions and their review. A suggestion reaches the scene only
 * when the user accepts it; every change to accepted ones is one new package version.
 */
import {
  buildPackage, reviewItems, suggestSfx, toPlacement, verifySfx,
  type Decision, type Recommendation, type ReviewItem, type SceneBrief, type SfxPlacement, type SfxSound,
} from '@cas/authoring';
import type { RuntimePackage } from '@cas/scene-runtime';
import { useState } from 'react';
import type { Authoring } from '../authoring/useAuthoring.js';
import { catalog, storage } from '../sfx/library.js';
import type { LibraryPreview } from '../sfx/useLibraryPreview.js';
import { BriefEditor } from './BriefEditor.js';
import { RecommendationCard } from './RecommendationCard.js';

const field = 'w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 py-2 text-sm';
const small = 'rounded-md bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-400';
const primary = 'rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40';
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface Props {
  pkg: RuntimePackage | undefined;
  playing: boolean;
  authoring: Authoring;
  preview: LibraryPreview;
}

/** The library sound of a recommendation and its checked bytes. */
async function load(r: Recommendation): Promise<{ sound: SfxSound; bytes: Uint8Array }> {
  const sound = catalog.sounds.find((s) => s.assetId === r.soundId && s.version === r.version);
  if (!sound) throw new Error(`The library has no ${r.soundId} version ${r.version}`);
  const bytes = await storage.read(sound.file);
  await verifySfx(sound, bytes);
  return { sound, bytes };
}

export function HorrorPanel({ pkg, playing, authoring, preview }: Props) {
  const { briefs, decisions, suggestions } = authoring;
  const [sceneId, setSceneId] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  /** Briefs changed since the last run. */
  const [outdated, setOutdated] = useState(false);

  const target = sceneId || pkg?.scenes[0]?.id || '';
  const scene = pkg?.scenes.find((s) => s.id === target);
  const brief: SceneBrief = briefs[target] ?? {};
  const analysis = suggestions?.analyses.find((a) => a.sceneId === target);
  const items = reviewItems(suggestions?.recommendations ?? [], decisions);
  const deleted = [...decisions.values()].filter((d) => d.status === 'deleted');

  async function run(task: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await task();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const generate = (next = briefs, decided = decisions) => run(async () => {
    const usable: SfxSound[] = [];
    for (const s of catalog.sounds) {
      try {
        await verifySfx(s, await storage.read(s.file));
        usable.push(s);
      } catch {
        // The library panel lists why.
      }
    }
    const result = await suggestSfx(authoring.built ?? await authoring.base(), {
      briefs: next, sounds: usable,
      excludeCueIds: new Set(authoring.auto.map((p) => p.id)),
      accepted: [...decided.values()].filter((d) => d.status === 'accepted').map((d) => d.recommendation),
      decidedIds: new Set(decided.keys()),
    });
    authoring.setSuggestions(result);
    setChosen(new Set());
    setOutdated(false);
  });

  /** Stores decisions; if the accepted sounds differ, builds the version that holds them first. */
  const decide = (changes: readonly Decision[]) => run(async () => {
    preview.stop();
    const next = new Map(decisions);
    for (const d of changes) next.set(d.recommendation.id, d);
    const touchesScene = changes.some((d) => d.status === 'accepted' || decisions.get(d.recommendation.id)?.status === 'accepted');
    if (touchesScene) {
      const placements: SfxPlacement[] = [];
      for (const d of next.values()) {
        if (d.status !== 'accepted') continue;
        const { sound, bytes } = await load(d.recommendation);
        placements.push(toPlacement(d.recommendation, sound, bytes));
      }
      const input = await authoring.compose(authoring.voiceOvers, authoring.accepted, authoring.sfx, placements);
      const { files, report } = await buildPackage(input);
      authoring.commit(files, report.packageVersion, authoring.voiceOvers, authoring.accepted, authoring.sfx, placements);
      setNote([`Version ${report.packageVersion} is loaded with ${placements.length} accepted suggestions.`, ...report.warnings].join(' '));
    }
    authoring.setDecisions(next);
    setChosen(new Set());
  });

  const as = (item: ReviewItem, status: Decision['status']): Decision => ({ status, edited: item.edited, recommendation: item.recommendation });

  /** An untouched deleted item becomes an ordinary suggestion again; an edited one keeps the edit. */
  function restore() {
    const next = new Map(decisions);
    for (const d of deleted) {
      if (d.edited) next.set(d.recommendation.id, { ...d, status: 'suggested' });
      else next.delete(d.recommendation.id);
    }
    authoring.setDecisions(next);
    void generate(briefs, next);
  }

  function setBrief(next: SceneBrief) {
    authoring.setBriefs({ ...briefs, [target]: next });
    setOutdated(suggestions !== null);
  }

  async function ignore(key: string, use: boolean) {
    const others = (brief.ignore ?? []).filter((k) => k !== key);
    const next = { ...briefs, [target]: { ...brief, ignore: use ? others : [...others, key] } };
    authoring.setBriefs(next);
    await generate(next);
  }

  const selected = items.filter((i) => chosen.has(i.recommendation.id) && i.status !== 'accepted');

  return (
    <section aria-label="Horror intelligence" className="space-y-3 text-sm">
      <h2 className="text-base font-semibold">Horror intelligence</h2>
      <p className="text-neutral-400">Fixed rules over your scene data. No AI service, nothing random, and nothing is added until you accept it.</p>
      <label className="block">Brief scene
        <select className={field} value={target} disabled={!pkg} onChange={(e) => setSceneId(e.target.value)}>
          {pkg?.scenes.map((s) => <option key={s.id} value={s.id}>{s.id}{briefs[s.id]?.intensity ? ` (intensity ${briefs[s.id]!.intensity})` : ''}</option>)}
        </select>
      </label>
      {scene && <BriefEditor key={target} brief={brief} durationFrames={scene.durationFrames} onChange={setBrief} />}
      <button type="button" className={primary} disabled={busy || !pkg} onClick={() => void generate()}>
        {suggestions ? 'Generate again' : 'Generate suggestions'}
      </button>
      {outdated && <p className="text-amber-400">The briefs changed. Generate again; your decisions are kept.</p>}
      {error && <p role="alert" className="rounded-md border border-red-800 bg-red-950 p-3">{error}</p>}
      {note && <p role="status" className="text-sky-400">{note}</p>}

      {analysis && (
        <details>
          <summary>What was read in {target}: {analysis.events.length} events</summary>
          <ul className="mt-2 space-y-1">
            {[...analysis.events, ...analysis.ignored].map((e) => {
              const ignored = analysis.ignored.includes(e);
              return (
                <li key={e.key}>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" checked={!ignored} disabled={busy || e.evidence.source === 'brief'} onChange={(x) => void ignore(e.key, x.target.checked)} />
                    <span>{e.kind}, frames {e.frame}–{e.endFrame - 1}{e.trigger ? ', trigger' : ''}. <span className="text-neutral-400">{e.evidence.detail}</span></span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="mt-2">Context:</p>
          <ul className="list-disc pl-5 text-neutral-400">
            {analysis.contexts.map((c) => <li key={c.kind}>{c.kind}: {c.evidence.map((x) => `${x.source}, ${x.detail}`).join('; ')}</li>)}
          </ul>
          {analysis.notes.map((n) => <p key={n} className="text-amber-400">{n}</p>)}
        </details>
      )}
      {suggestions && suggestions.skipped.length > 0 && (
        <details className="text-neutral-400">
          <summary>Not suggested ({suggestions.skipped.length})</summary>
          <ul className="list-disc pl-5">{suggestions.skipped.map((s, i) => <li key={i}>{s.sceneId}, {s.rule}: {s.reason}</li>)}</ul>
        </details>
      )}

      {suggestions && items.length === 0 && <p className="text-neutral-400">No suggestions.</p>}
      {selected.length > 0 && (
        <button type="button" className={primary} disabled={busy} onClick={() => void decide(selected.map((i) => as(i, 'accepted')))}>
          Accept selected ({selected.length})
        </button>
      )}
      <ul aria-label="Suggestions" className="space-y-2">
        {items.map((item) => {
          const { id } = item.recommendation;
          return (
            <RecommendationCard key={id} item={item} busy={busy || !pkg} playing={playing} preview={preview}
              selected={chosen.has(id)}
              onSelect={(on) => setChosen((old) => {
                const next = new Set(old);
                if (on) next.add(id);
                else next.delete(id);
                return next;
              })}
              onAccept={() => void decide([as(item, 'accepted')])}
              onReject={() => void decide([as(item, 'rejected')])}
              onDelete={() => void decide([as(item, 'deleted')])}
              onEdit={(recommendation) => decide([{ status: item.status, edited: true, recommendation }])} />
          );
        })}
      </ul>
      {deleted.length > 0 && (
        <button type="button" className={small} disabled={busy} onClick={restore}>
          Restore {deleted.length} deleted
        </button>
      )}
    </section>
  );
}
