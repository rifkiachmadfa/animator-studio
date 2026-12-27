/** Storyboard and scene editor of one episode. */
import type { RuntimePackage } from '@cas/scene-runtime';
import { useCallback, useEffect, useState } from 'react';
import { useList } from '../data/useList.js';
import type { Episode, PackageRecord, Project } from '../production/api.js';
import { request } from '../production/api.js';
import type { PlayerSession } from '../preview/usePlayer.js';
import { episodeRendersHref, productionHref, storyboardHref } from '../shell/routes.js';
import { Button, Empty, ErrorNotice, fieldClass, linkClass, Loading } from '../ui/index.js';
import { Canvas } from './Canvas.js';
import { Inspector } from './Inspector.js';
import { LibraryPicker } from './LibraryPicker.js';
import { VoiceOverUpload } from './VoiceOverUpload.js';
import { fitAudio, totalFrames, updateElement, updateScene } from './model.js';
import { SceneList } from './SceneList.js';
import { SfxLibrary } from './SfxLibrary.js';
import { CueInspector } from './timeline/CueInspector.js';
import type { ItemRef } from './timeline/model.js';
import { Timeline } from './timeline/Timeline.js';
import { useDraft } from './useDraft.js';

/** Says which library content in the package cannot be found on this computer. */
function useMissingPins(lock: { characters: { libraryId: string; characterKey: string; version: number }[] } | undefined): string {
  const [missing, setMissing] = useState('');
  useEffect(() => {
    if (!lock) return;
    let stale = false;
    void Promise.all(lock.characters.map((c) => request<{ versions: { version: number }[] }>(`/library/characters/${encodeURIComponent(c.libraryId)}`)
      .then((r) => (r.versions.some((v) => v.version === c.version) ? '' : `${c.characterKey} version ${c.version}`), () => `${c.characterKey} version ${c.version}`)))
      .then((names) => {
        if (stale) return;
        const list = names.filter(Boolean).join(', ');
        setMissing(list && `Not available in this library: ${list}. The copy inside the package is used; nothing is substituted.`);
      });
    return () => void (stale = true);
  }, [lock]);
  return missing;
}

function Editor({ projectId, record, saved }: { projectId: string; record: PackageRecord; saved(record: PackageRecord): void }) {
  const { base, draft, composed, change, save, discard, undo, redo, audioFrames, dirty, checked, saving, saveError, error, retry } = useDraft(record.id);
  const [cue, setCue] = useState<ItemRef>();
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<'board' | 'scene'>('board');
  const [sceneId, setSceneId] = useState('');
  const [elementId, setElementId] = useState('');
  // Kept while the player is rebuilt, so that thumbnails do not go blank.
  const [pkg, setPkg] = useState<RuntimePackage>();
  const missing = useMissingPins(base?.lock);
  const onSession = useCallback((next: PlayerSession) => { if (next.status === 'ready') setPkg(next.pkg); }, []);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      // Text fields keep their own undo.
      if (saving || !(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest?.('input, textarea, select')) return;
      const key = e.key.toLowerCase();
      const action = key === 'y' || (key === 'z' && e.shiftKey) ? redo : key === 'z' ? undo : undefined;
      if (!action) return;
      e.preventDefault();
      action();
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, [undo, redo, saving]);

  if (error) return <ErrorNotice message={error} onRetry={retry} />;
  if (!base || !draft || !composed) return <Loading />;

  const { stage, fps } = composed.documents.manifest;
  const selected = draft.scenes.find((s) => s.data.id === sceneId)?.data.id ?? draft.scenes[0]!.data.id;
  const selectScene = (id: string) => { setSceneId(id); setElementId(''); setCue(undefined); };
  const selectElement = (id: string) => { setElementId(id); setCue(undefined); };
  const selectCue = (ref: ItemRef | undefined) => { setCue(ref); if (ref) setElementId(''); };
  const assets = composed.documents.assetIndex.assets;
  const open = (id: string) => { selectScene(id); setView('scene'); };
  const total = totalFrames(draft.scenes);
  const lateAudio = draft.audio.filter((a) => a.startFrame + a.durationFrames > total).length;

  const pinLabel = (characterId: string) => {
    const pin = composed.lock.characters.find((c) => c.characterKey === characterId);
    return pin ? `library version ${pin.version}, pinned` : 'copy inside the package, not linked to a library version';
  };

  const list = (layout: 'board' | 'rail') => (
    <SceneList layout={layout} draft={draft} pkg={pkg} stage={stage} fps={fps} selected={selected} change={change} select={selectScene} open={open} />
  );

  const canvas = checked.files && (
    <Canvas files={checked.files} sceneId={selected} selected={elementId} select={selectElement} onSession={onSession}
      dock={dock} timeline={(frame, seek) => (
        <Timeline key={selected} draft={draft} sceneId={selected} fps={fps} stageHeight={stage.height} characters={composed.documents.characters}
          assets={assets} audioFrames={audioFrames} frame={frame} seek={seek} selected={cue} select={selectCue} change={change} undo={undo} redo={redo} />
      )}
      move={(id, dx, dy) => change((d) => updateScene(d, selected, (s) => updateElement(s, id, (e) => ({ ...e, x: e.x + dx, y: e.y + dy }))))} />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2" inert={saving}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(['board', 'scene'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
            className="rounded px-3 py-1.5 text-neutral-400 aria-pressed:bg-neutral-800 aria-pressed:text-accent">
            {v === 'board' ? 'Storyboard' : 'Scene editor'}
          </button>
        ))}
        <span className="tabular-nums text-neutral-500">{draft.scenes.length} scenes, {(total / fps).toFixed(1)} s</span>
        <span role="status" className={`ml-auto ${dirty ? 'text-amber-400' : 'text-neutral-500'}`}>
          {saving ? 'Saving…' : dirty ? 'Unsaved changes (not in any render)' : `Saved as version ${record.packageVersion}`}
        </span>
        <Button disabled={!dirty || saving} onClick={() => confirm('Discard all unsaved changes to this package?') && discard()}>Discard</Button>
        <Button primary disabled={!dirty || saving || checked.pending || checked.errors.length > 0}
          onClick={() => void save().then((r) => r && saved(r))}>Save new version</Button>
      </div>

      <ErrorNotice message={saveError && `Save failed. Your changes are still here.\n${saveError}`} />
      {missing && <p className="text-sm text-amber-400">{missing}</p>}
      {draft.audio.length > 0 && dirty && (
        <p className="text-sm text-amber-400">
          Episode-wide audio stays at its original time when scenes move or change length.
          {lateAudio > 0 && (
            <>{' '}{lateAudio} sounds now pass the end.{' '}
              <Button onClick={() => confirm('Remove or shorten episode audio past the end?') && change((d) => ({ ...d, audio: fitAudio(d.audio, totalFrames(d.scenes)) }))}>Trim episode audio</Button>
            </>
          )}
        </p>
      )}
      {checked.errors.length > 0 && (
        <details open className="rounded border border-red-800 bg-red-950 p-2 text-sm text-red-200">
          <summary>{checked.errors.length} problems block saving. The preview shows the last valid state.</summary>
          <ul className="list-disc pl-5">{checked.errors.slice(0, 10).map((e, i) => <li key={i}>{e.file} {e.pointer}: {e.message}</li>)}</ul>
        </details>
      )}
      {checked.warnings.length > 0 && (
        <details className="text-sm text-amber-400">
          <summary className="cursor-pointer">{checked.warnings.length} package warnings</summary>
          <ul className="list-disc pl-5">{checked.warnings.map((w, i) => <li key={i}>{w.code} {w.file}: {w.message}</li>)}</ul>
        </details>
      )}

      {view === 'board' ? (
        <div className="min-h-0 flex-1 overflow-auto">
          {/* The player behind the thumbnails; it is not shown on the board. */}
          <div className="hidden">{canvas}</div>
          {list('board')}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
        <div className="grid min-h-[24rem] flex-1 gap-3 overflow-auto lg:overflow-hidden lg:grid-cols-[13rem_minmax(0,1fr)_19rem]">
          <aside aria-label="Scenes" className="min-h-0 overflow-auto">{list('rail')}</aside>
          <section aria-label="Canvas" className="flex min-h-[24rem] flex-col">{canvas ?? <Loading />}</section>
          <aside aria-label="Properties" className="min-h-0 space-y-4 overflow-auto rounded-md border border-line bg-surface p-3">
            <LibraryPicker projectId={projectId} sceneId={selected} stage={stage} composed={composed} change={change} select={selectElement} />
            <hr className="border-line" />
            <VoiceOverUpload key={selected} sceneId={selected} fps={fps} assets={assets} change={change} />
            <hr className="border-line" />
            <SfxLibrary sceneId={selected} fps={fps} frames={draft.scenes.find((x) => x.data.id === selected)!.data.durationFrames}
              assets={assets} change={change} />
            <hr className="border-line" />
            {cue ? (
              <CueInspector key={`${selected}/${cue.list}/${cue.id}`} draft={draft} sceneId={selected} item={cue} fps={fps}
                characters={composed.documents.characters} assets={assets} audioFrames={audioFrames} pinLabel={pinLabel}
                change={change} close={() => setCue(undefined)} />
            ) : (
              <Inspector key={`${selected}/${elementId}`} draft={draft} sceneId={selected} selected={elementId} fps={fps}
                characters={composed.documents.characters} pinLabel={pinLabel} change={change} select={selectElement} />
            )}
          </aside>
        </div>
        <div ref={setDock} className="h-72 min-h-48 shrink-0 resize-y overflow-hidden" />
        </div>
      )}
    </div>
  );
}

export function StoryboardPage({ projectId, episodeId }: { projectId: string; episodeId: string }) {
  const projects = useList<Project>('/projects');
  const episodes = useList<Episode>(projectId ? `/projects/${projectId}/episodes` : null);
  const known = episodes.items.some((e) => e.id === episodeId);
  const packages = useList<PackageRecord>(known ? `/episodes/${episodeId}/packages` : null);
  const [picked, setPicked] = useState<PackageRecord>();
  // The newest import or save, unless another was picked for this episode.
  const record = picked?.episodeId === episodeId ? picked : packages.items.at(-1);
  const options = record && !packages.items.some((p) => p.id === record.id) ? [...packages.items, record] : packages.items;

  return (
    <main className="flex h-full min-h-0 flex-col gap-3 p-3">
      <header className="flex flex-wrap items-center gap-3 text-sm">
        <h1 className="mr-2 text-xl font-semibold">Storyboard</h1>
        <select aria-label="Project" className={fieldClass} value={projectId} onChange={(e) => { location.hash = storyboardHref(e.target.value); }}>
          <option value="">Choose a project</option>
          {projects.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="Episode" className={fieldClass} value={episodeId} disabled={!projectId}
          onChange={(e) => { location.hash = storyboardHref(projectId, e.target.value); }}>
          <option value="">Choose an episode</option>
          {episodes.items.map((e) => <option key={e.id} value={e.id}>{e.number}. {e.title}</option>)}
        </select>
        {known && options.length > 0 && (
          <select aria-label="Package version" className={fieldClass} value={record?.id}
            onChange={(e) => setPicked(options.find((p) => p.id === e.target.value))}>
            {options.map((p) => <option key={p.id} value={p.id}>{p.title} v{p.packageVersion}</option>)}
          </select>
        )}
        {known && (
          <span className="ml-auto flex gap-3">
            <a className={linkClass} href={productionHref(projectId, episodeId)}>Review and render</a>
            <a className={linkClass} href={episodeRendersHref(episodeId)}>Renders</a>
          </span>
        )}
      </header>
      <ErrorNotice message={projects.error || episodes.error || packages.error} onRetry={() => { projects.reload(); episodes.reload(); packages.reload(); }} />
      {!known && <Empty>Choose a project and an episode to open its storyboard.</Empty>}
      {known && packages.loading && <Loading />}
      {known && packages.loaded && !record && (
        <Empty>This episode has no package yet. <a className={linkClass} href={productionHref(projectId, episodeId)}>Import a package ZIP</a> to start its storyboard.</Empty>
      )}
      {known && record && (
        <Editor key={record.id} projectId={projectId} record={record} saved={(r) => { setPicked(r); packages.reload(); }} />
      )}
    </main>
  );
}
