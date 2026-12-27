/** The scene brief: what only the user knows about a scene. Nothing here enters the package. */
import {
  CONTEXT_KINDS, EVENT_KINDS, INTENSITY_NAMES, TRIGGER_KINDS,
  type ContextKind, type EventKind, type Intensity, type SceneBrief,
} from '@cas/authoring';
import { useState } from 'react';

const field = 'w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 py-2 text-sm';
const small = 'rounded-md bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-400';

interface Props {
  brief: SceneBrief;
  durationFrames: number;
  onChange: (brief: SceneBrief) => void;
}

export function BriefEditor({ brief, durationFrames, onChange }: Props) {
  const [kind, setKind] = useState<EventKind>('footsteps');
  const [frame, setFrame] = useState('0');
  const [length, setLength] = useState('');
  const [trigger, setTrigger] = useState(false);
  const events = brief.events ?? [];
  const contexts = brief.contexts ?? [];
  const canTrigger = TRIGGER_KINDS.includes(kind);
  const at = Number(frame);
  const valid = Number.isInteger(at) && at >= 0 && at < durationFrames;

  function addEvent() {
    let n = 1;
    while (events.some((e) => e.id === `event-${n}`)) n++;
    const duration = Math.trunc(Number(length));
    onChange({
      ...brief,
      events: [...events, { id: `event-${n}`, kind, frame: at, ...(duration > 0 ? { durationFrames: duration } : {}), ...(canTrigger && trigger ? { trigger: true } : {}) }],
    });
  }

  function intensity(value: string) {
    const { intensity: _, ...rest } = brief;
    onChange(value ? { ...rest, intensity: Number(value) as Intensity } : rest);
  }

  return (
    <div className="space-y-2">
      <label className="block">Horror intensity
        <select className={field} value={brief.intensity ?? ''} onChange={(e) => intensity(e.target.value)}>
          <option value="">Not set</option>
          {([1, 2, 3, 4, 5] as const).map((n) => <option key={n} value={n}>{n}. {INTENSITY_NAMES[n]}</option>)}
        </select>
      </label>
      <label className="block">Scene description
        <textarea className={field} rows={2} value={brief.description ?? ''} placeholder="Where it is and what happens"
          onChange={(e) => onChange({ ...brief, description: e.target.value })} />
      </label>
      <details>
        <summary>Context ({contexts.length} chosen)</summary>
        <div className="mt-2 grid grid-cols-2 gap-1">
          {CONTEXT_KINDS.map((c: ContextKind) => (
            <label key={c} className="flex items-center gap-2">
              <input type="checkbox" checked={contexts.includes(c)}
                onChange={(e) => onChange({ ...brief, contexts: e.target.checked ? [...contexts, c] : contexts.filter((x) => x !== c) })} />
              {c}
            </label>
          ))}
        </div>
      </details>
      <details>
        <summary>Events ({events.length})</summary>
        <div className="mt-2 space-y-2">
          <label className="block">Event kind
            <select className={field} value={kind} onChange={(e) => setKind(e.target.value as EventKind)}>
              {EVENT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">Event frame
              <input type="number" min={0} max={durationFrames - 1} className={field} value={frame} onChange={(e) => setFrame(e.target.value)} />
            </label>
            <label className="block">Event length
              <input type="number" min={1} className={field} value={length} placeholder="1 second" onChange={(e) => setLength(e.target.value)} />
            </label>
          </div>
          {canTrigger && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={trigger} onChange={(e) => setTrigger(e.target.checked)} />
              Explicit trigger (allows a stinger at intensity 4 or 5)
            </label>
          )}
          <button type="button" className={small} disabled={!valid} onClick={addEvent}>Add event</button>
          <ul className="space-y-1">
            {events.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2">
                <span>{e.kind}, frame {e.frame}{e.trigger ? ', trigger' : ''}</span>
                <button type="button" className={small} aria-label={`Delete event ${e.id}`}
                  onClick={() => onChange({ ...brief, events: events.filter((x) => x.id !== e.id) })}>Delete</button>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
}
