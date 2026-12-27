import { searchSfx, type Recommendation, type ReviewItem } from '@cas/authoring';
import { useState } from 'react';
import { catalog } from '../sfx/library.js';
import { soundKey, type LibraryPreview } from '../sfx/useLibraryPreview.js';

const field = 'w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 py-2 text-sm';
const small = 'rounded-md bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-400';

const NUMBERS = [
  ['startFrame', 'Start'], ['durationFrames', 'Duration'], ['gainDb', 'Volume (dB)'],
  ['fadeInFrames', 'Fade in'], ['fadeOutFrames', 'Fade out'],
] as const;

interface Props {
  item: ReviewItem;
  busy: boolean;
  playing: boolean;
  preview: LibraryPreview;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onAccept: () => void;
  onReject: () => void;
  onDelete: () => void;
  /** Resolves true when the change was taken. */
  onEdit: (next: Recommendation) => Promise<boolean>;
}

export function RecommendationCard({ item, busy, playing, preview, selected, onSelect, onAccept, onReject, onDelete, onEdit }: Props) {
  const r = item.recommendation;
  const sound = catalog.sounds.find((s) => s.assetId === r.soundId && s.version === r.version);
  const [draft, setDraft] = useState<Recommendation | null>(null);
  const name = sound?.name ?? r.soundId;
  const label = `${name} in ${r.sceneId} at frame ${r.startFrame}`;
  const sounding = sound && preview.state.status !== 'idle' && preview.state.status !== 'failed' && preview.state.key === soundKey(sound);
  const accepted = item.status === 'accepted';

  return (
    <li className="space-y-1 rounded-md border border-neutral-700 p-3">
      <div className="flex items-start justify-between gap-2">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" aria-label={`Choose ${label}`} checked={selected} disabled={accepted} onChange={(e) => onSelect(e.target.checked)} />
          {name}
        </label>
        <span className={accepted ? 'text-sky-400' : item.status === 'rejected' ? 'text-neutral-500' : 'text-amber-400'}>
          {item.state}{item.state === 'Manually Edited' ? (accepted ? ', in the scene' : ', not in the scene') : ''}
        </span>
      </div>
      <p className="text-neutral-400">{sound?.category}, {r.sceneId}, frames {r.startFrame}–{r.startFrame + r.durationFrames - 1}, {r.durationFrames} long{r.untilSceneEnd ? ', to scene end' : ''}</p>
      <p className="text-neutral-400">{r.gainDb} dB, fade {r.fadeInFrames}/{r.fadeOutFrames}, {r.loop ? 'loop' : 'once'}, bus {r.bus}{item.edited ? '' : `, relevance ${r.relevance}/100`}</p>
      <details className="text-neutral-400">
        <summary>Why</summary>
        {item.edited && <p>You changed this suggestion. These reasons describe the original one.</p>}
        {r.reasons.map((reason) => <p key={reason}>{reason}</p>)}
      </details>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={small} disabled={!sound || (!sounding && playing)} aria-label={`${sounding ? 'Stop' : 'Play'} ${label}`}
          onClick={() => (sounding ? preview.stop() : sound && void preview.play(sound))}>{sounding ? 'Stop' : 'Play'}</button>
        <button type="button" className={small} disabled={busy || accepted} aria-label={`Accept ${label}`} onClick={onAccept}>Accept</button>
        <button type="button" className={small} disabled={busy || item.status === 'rejected'} aria-label={`Reject ${label}`} onClick={onReject}>Reject</button>
        <button type="button" className={small} disabled={busy} aria-label={`Edit ${label}`} onClick={() => setDraft(draft ? null : r)}>{draft ? 'Cancel' : 'Edit'}</button>
        <button type="button" className={small} disabled={busy} aria-label={`Delete ${label}`} onClick={onDelete}>Delete</button>
      </div>

      {draft && (
        <div className="space-y-2 border-t border-neutral-700 pt-2">
          <label className="block">Replacement sound
            <select className={field} value={soundKey({ assetId: draft.soundId, version: draft.version })}
              onChange={(e) => {
                const next = catalog.sounds.find((s) => soundKey(s) === e.target.value)!;
                setDraft({ ...draft, soundId: next.assetId, version: next.version });
              }}>
              {searchSfx(catalog.sounds).map((s) => <option key={soundKey(s)} value={soundKey(s)}>{s.name}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {NUMBERS.map(([key, text]) => (
              <label key={key} className="block">{text}
                <input type="number" step={key === 'gainDb' ? 0.5 : 1} className={field} value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value), ...(key === 'durationFrames' ? { untilSceneEnd: false } : {}) })} />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.loop}
              onChange={(e) => setDraft({ ...draft, loop: e.target.checked, ...(e.target.checked ? {} : { untilSceneEnd: false }) })} />Loop
          </label>
          <button type="button" className={small} disabled={busy} onClick={() => void onEdit(draft).then((ok) => { if (ok) setDraft(null); })}>Save changes</button>
        </div>
      )}
    </li>
  );
}
