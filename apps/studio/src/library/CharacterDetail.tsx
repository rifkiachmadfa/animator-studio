import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useList } from '../data/useList.js';
import { post, request, send, type Episode, type Project } from '../production/api.js';
import { Button, Empty, ErrorNotice, fieldClass, linkClass, Loading, Page, Panel } from '../ui/index.js';
import { CharacterEditor } from './CharacterEditor.js';
import { CharacterThumbnail } from './CharacterThumbnail.js';
import { contentUrl, splitTags, urlsOf, type CharacterRecord, type SharedAsset } from './shared.js';

type Act = (action: () => Promise<CharacterRecord>) => void;

function Picker({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      {label}
      <select className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

function EpisodeUse({ record, act, reload }: { record: CharacterRecord; act: Act; reload: () => void }) {
  const [projectId, setProjectId] = useState('');
  const [episodeId, setEpisodeId] = useState('');
  const [version, setVersion] = useState(String(record.versions.at(-1)!.version));
  const [error, setError] = useState('');
  const projects = useList<Project>('/projects');
  const episodes = useList<Episode>(projectId ? `/projects/${projectId}/episodes` : null);

  return (
    <Panel title="Episodes using this character">
      <p className="text-sm text-neutral-400">Each episode keeps the version chosen here. This is a record only: a video draws the character inside its package.</p>
      {record.episodes.length === 0 && <Empty>No episode refers to this character.</Empty>}
      <ul className="divide-y divide-line">
        {record.episodes.map((e) => (
          <li key={e.episodeId} className="flex items-center justify-between gap-2 py-2 text-sm">
            <span>{e.projectName}: {e.number}. {e.title}, version {e.version}</span>
            <Button onClick={() => {
              send('DELETE', `/episodes/${e.episodeId}/characters/${record.id}`).then(reload, (x: Error) => setError(x.message));
            }}>Remove</Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Picker label="Project" value={projectId} onChange={(v) => { setProjectId(v); setEpisodeId(''); }}
          options={[['', 'Choose'], ...projects.items.map((p): [string, string] => [p.id, p.name])]} />
        <Picker label="Episode" value={episodeId} onChange={setEpisodeId}
          options={[['', 'Choose'], ...episodes.items.map((e): [string, string] => [e.id, `${e.number}. ${e.title}`])]} />
        <Picker label="Version" value={version} onChange={setVersion}
          options={record.versions.map((v): [string, string] => [String(v.version), String(v.version)])} />
        <Button disabled={!episodeId} onClick={() => act(() => send<CharacterRecord>('PUT', `/episodes/${episodeId}/characters/${record.id}`, { version: Number(version) }))}>
          Use in episode
        </Button>
      </div>
      <ErrorNotice message={error || projects.error || episodes.error} />
    </Panel>
  );
}

function Loaded({ record, act, reload }: { record: CharacterRecord; act: Act; reload: () => void }) {
  const [shown, setShown] = useState(0);
  const [pose, setPose] = useState('');
  const [expression, setExpression] = useState('');
  const [editing, setEditing] = useState(false);
  const library = useList<SharedAsset>('/library/assets');
  const version = record.versions.find((v) => v.version === shown) ?? record.versions.at(-1)!;
  const { definition } = version;
  const names = (items?: Record<string, unknown>): [string, string][] => [['', 'Default'], ...Object.keys(items ?? {}).map((n): [string, string] => [n, n])];
  const setReferences = (references: string[]) => act(() => send<CharacterRecord>('PATCH', `/library/characters/${record.id}`, { references }));

  function saveIdentity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    act(() => send<CharacterRecord>('PATCH', `/library/characters/${record.id}`, {
      name: String(form.get('name')), description: String(form.get('description')), tags: splitTags(String(form.get('tags'))),
    }));
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Panel title={`Version ${version.version} of ${record.versions.length}`}>
        <CharacterThumbnail def={definition} urls={urlsOf(version.assets)} height={380} pose={pose} expression={expression} />
        <div className="flex flex-wrap gap-3">
          <Picker label="Version" value={String(version.version)} onChange={(v) => setShown(Number(v))}
            options={record.versions.map((v): [string, string] => [String(v.version), `${v.version}${v.note ? `: ${v.note}` : ''}`])} />
          <Picker label="Pose" value={pose} onChange={setPose} options={names(definition.poses)} />
          <Picker label="Expression" value={expression} onChange={setExpression} options={names(definition.expressions)} />
        </div>
        <ul aria-label="Art in this version" className="flex flex-wrap gap-2">
          {Object.entries(version.assets).map(([id, sha]) => (
            <li key={id}><a href={contentUrl(sha)} target="_blank" rel="noreferrer" title={id}>
              <img src={contentUrl(sha)} alt={id} className="size-14 rounded bg-neutral-700 object-contain" />
            </a></li>
          ))}
        </ul>
        <Button onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit as a new version'}</Button>
        {editing && <CharacterEditor key={version.version} initial={version} submitLabel="Save new version" onSave={async (input) => {
          await post(`/library/characters/${record.id}/versions`, input);
          setShown(0);
          setEditing(false);
          reload();
        }} />}
      </Panel>

      <div className="space-y-5">
        <Panel title="Identity">
          <p className="text-sm text-neutral-500">Id “{record.characterKey}” never changes. These details apply to all versions.</p>
          <form key={JSON.stringify([record.name, record.description, record.tags])} className="space-y-2" onSubmit={saveIdentity}>
            <input name="name" aria-label="Name" defaultValue={record.name} required maxLength={200} className={`${fieldClass} w-full`} />
            <textarea name="description" aria-label="Description" defaultValue={record.description} maxLength={2000} rows={3} placeholder="Description" className={`${fieldClass} w-full`} />
            <input name="tags" aria-label="Tags" defaultValue={record.tags.join(', ')} placeholder="Tags, separated by commas" className={`${fieldClass} w-full`} />
            <Button type="submit">Save details</Button>
          </form>
        </Panel>

        <Panel title="Visual references">
          <ul className="flex flex-wrap gap-2">
            {record.references.map((sha) => (
              <li key={sha} className="space-y-1">
                <img src={contentUrl(sha)} alt="Reference" className="h-28 w-28 rounded bg-neutral-700 object-contain" />
                <Button onClick={() => setReferences(record.references.filter((r) => r !== sha))}>Remove</Button>
              </li>
            ))}
          </ul>
          <Picker label="Add a picture" value="" onChange={(v) => { if (v) setReferences([...record.references, v]); }}
            options={[['', 'Choose from Assets'], ...library.items.filter((a) => (a.type === 'svg' || a.type === 'image') && !record.references.includes(a.sha256))
              .map((a): [string, string] => [a.sha256, a.name])]} />
        </Panel>

        <EpisodeUse record={record} act={act} reload={reload} />
      </div>
    </div>
  );
}

export function CharacterDetail({ id }: { id: string }) {
  const [record, setRecord] = useState<CharacterRecord>();
  const [error, setError] = useState('');
  const act: Act = useCallback((action) => {
    setError('');
    action().then(setRecord, (e: Error) => setError(e.message));
  }, []);
  const reload = useCallback(() => act(() => request<CharacterRecord>(`/library/characters/${id}`)), [act, id]);
  useEffect(reload, [reload]);

  return (
    <Page title={record?.name ?? 'Character'} actions={<a href="#characters" className={`text-sm ${linkClass}`}>Back to library</a>}>
      <ErrorNotice message={error} onRetry={reload} />
      {!record && !error && <Loading />}
      {record && <Loaded record={record} act={act} reload={reload} />}
    </Page>
  );
}
