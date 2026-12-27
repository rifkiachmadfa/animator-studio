import { Empty, Panel } from '../ui/index.js';
import { AddToLibrary } from './AddToLibrary.js';
import { CharacterThumbnail } from './CharacterThumbnail.js';
import { LibraryPage } from './LibraryPage.js';

const names = (record?: Record<string, unknown>) => Object.keys(record ?? {}).join(', ') || 'none';

export function PackageCharactersPage({ projectId }: { projectId: string }) {
  return (
    <LibraryPage title="Characters in packages" page="characters" projectId={projectId}>
      {({ characters }) => (characters.length === 0
        ? <Empty>No characters yet. Import a package that has characters into an episode.</Empty>
        : <div className="grid gap-4 lg:grid-cols-2">
          {characters.map(({ key, def, urls, episodes, recordId }) => {
            const conflict = characters.some((o) => o.key !== key && o.def.id === def.id && o.def.designVersion === def.designVersion);
            return (
              <Panel key={key} title={`${def.name} (design version ${def.designVersion})`}>
                {conflict && <p className="text-sm text-amber-400">Another definition of “{def.id}” uses this design version with different content.</p>}
                <div className="flex flex-wrap gap-4">
                  <CharacterThumbnail def={def} urls={urls} />
                  <dl className="min-w-40 flex-1 space-y-1 text-sm [&_dt]:text-neutral-500">
                    <dt>Identity</dt><dd>{def.id}, {def.status}</dd>
                    <dt>Expressions</dt><dd>{names(def.expressions)}</dd>
                    <dt>Poses</dt><dd>{names(def.poses)}</dd>
                    <dt>Used in episodes</dt><dd>{episodes.join(', ')}</dd>
                    {def.usageNotes && <><dt>Notes</dt><dd>{def.usageNotes}</dd></>}
                  </dl>
                </div>
                <AddToLibrary path="/library/characters/import" body={{ packageRecordId: recordId, characterId: def.id }} />
                <ul aria-label="Palette" className="flex flex-wrap gap-1">
                  {def.palette?.map((color) => <li key={color} title={color} className="size-5 rounded-sm border border-line" style={{ background: color }}><span className="sr-only">{color}</span></li>)}
                </ul>
              </Panel>
            );
          })}
        </div>)}
    </LibraryPage>
  );
}
