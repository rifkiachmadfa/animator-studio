/** The shared character library; its detail, creation and package views. */
import { useState } from 'react';
import { useArtStatus } from '../art/shared.js';
import { useList } from '../data/useList.js';
import { post } from '../production/api.js';
import { buttonClass, Empty, ErrorNotice, fieldClass, linkClass, Loading, Page, Panel } from '../ui/index.js';
import { CharacterDetail } from './CharacterDetail.js';
import { CharacterEditor } from './CharacterEditor.js';
import { CharacterThumbnail } from './CharacterThumbnail.js';
import { PackageCharactersPage } from './PackageCharactersPage.js';
import { matches, urlsOf, type CharacterRecord, type CharacterSummary } from './shared.js';

function CharacterList() {
  const characters = useList<CharacterSummary>('/library/characters');
  const [search, setSearch] = useState('');
  const status = useArtStatus();
  const shown = characters.items.filter((c) => matches(search, c.name, c.characterKey, c.description, ...c.tags));
  return (
    <Page title="Characters" actions={<div className="flex flex-wrap gap-2">
      <a href="#characters/from" className={buttonClass}>Add from a package</a>
      <a href="#characters/new" className={buttonClass}>New character</a>
    </div>}>
      <ErrorNotice message={characters.error} onRetry={characters.reload} />
      {characters.loading && <Loading />}
      {characters.loaded && characters.items.length === 0 && <Empty>The library is empty. Add a character from an imported package, or create one.</Empty>}
      {characters.items.length > 0 && <input type="search" aria-label="Search characters" placeholder="Search name, tag or description"
        value={search} onChange={(e) => setSearch(e.target.value)} className={`${fieldClass} w-full max-w-sm`} />}
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {shown.map((c) => (
          <li key={c.id}>
            <a href={`#characters/${c.id}`} className="flex h-full flex-col items-center gap-2 rounded-md border border-line bg-surface p-3 hover:border-accent">
              <CharacterThumbnail def={c.latest.definition} urls={urlsOf(c.latest.assets)} />
              <span className="font-medium">{c.name}</span>
              <span className="text-sm text-neutral-500">Version {c.latest.version}{c.tags.length > 0 && `, ${c.tags.join(', ')}`}</span>
              {status && <span className={`text-xs ${status.characters[c.id] ? 'text-emerald-400' : 'text-amber-400'}`}>
                {status.characters[c.id] ? `Approved design: version ${status.characters[c.id]}` : 'No approved design'}
              </span>}
            </a>
          </li>
        ))}
      </ul>
    </Page>
  );
}

export function CharactersPage({ id, projectId }: { id: string; projectId: string }) {
  if (id === 'from') return <PackageCharactersPage projectId={projectId} />;
  if (id === 'new') {
    return (
      <Page title="New character" actions={<a href="#characters" className={`text-sm ${linkClass}`}>Back to library</a>}>
        <Panel title="Definition and art">
          <CharacterEditor submitLabel="Create character" onSave={async (input) => {
            const created = await post<CharacterRecord>('/library/characters', { definition: input.definition, assets: input.assets, note: input.note });
            location.hash = `#characters/${created.id}`;
          }} />
        </Panel>
      </Page>
    );
  }
  return id ? <CharacterDetail key={id} id={id} /> : <CharacterList />;
}
