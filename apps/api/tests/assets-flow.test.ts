/** Phase 3: from a new project to approved assets, through the API only. */
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { exampleCharacter } from '../src/art/identity.js';
import { writeZip } from '../src/art/zip-write.js';
import { openStorage } from '../src/storage.js';
import { tempDir } from './helpers.js';

const headers = { host: '127.0.0.1:4000' };
const zipHeaders = { ...headers, 'content-type': 'application/zip' };

function proposalZip(items: unknown[], files: Record<string, string>): Buffer {
  const proposal = { proposalVersion: '1.0', packageSchemaVersion: '1.0.0', title: 'Aset', items };
  return writeZip(new Map([['proposal.json', Buffer.from(JSON.stringify(proposal))],
    ...Object.entries(files).map(([path, data]) => [path, Buffer.from(data)] as const)]));
}

function characterProposal(): Buffer {
  const { definition, art } = exampleCharacter();
  // The library thumbnail shows each part in an <img>, which needs an intrinsic size.
  for (const svg of art.values()) expect(svg).toMatch(/viewBox="0 0 (\d+) (\d+)" width="\1" height="\2"/);
  const assets = Object.fromEntries([...art.keys()].map((name) => [name, `art/${name}.svg`]));
  return proposalZip([{ type: 'new-character', definition, assets, license: 'CC0-1.0' }],
    Object.fromEntries([...art].map(([name, svg]) => [`art/${name}.svg`, svg])));
}

describe('phase 3: project to approved assets', () => {
  it('saves a project, builds the prompt packs and approves a proposal', async () => {
    const storage = openStorage(tempDir());
    const app = buildApp({ db: storage.db, layout: storage.layout, logger: pino({ level: 'silent' }) });
    const get = (url: string) => app.inject({ url, headers });
    try {
      const project = (await app.inject({ method: 'POST', url: '/v1/projects', headers, payload: { name: 'Uji', ratio: 'both' } })).json();
      const document = `/v1/art/documents/series?subject=${project.id}`;
      const current = (await get(document)).json();
      const content = { ...current.content, palette: ['#0b0d14'], sections: {
        genre: 'Horor; Misteri', visualStyle: 'Kartun dengan garis tepi tebal', char1: 'Nama: Sari\nTampil di layar: Ya', loc1: 'Nama: Teras',
      } };
      expect((await app.inject({ method: 'PUT', url: document, headers, payload: { baseVersion: current.version, content } })).statusCode).toBe(200);

      const query = `projectId=${project.id}&target=`;
      const prompt: string = (await get(`/v1/art/prompt?${query}characters`)).json().prompt;
      expect(prompt).toContain('Horor; Misteri');
      expect(prompt).toContain('Identitas karakter CAS v1');
      expect(prompt).not.toContain('garis tepi tebal');
      const world: string = (await get(`/v1/art/prompt?${query}world`)).json().prompt;
      expect(world).toContain('-9x16');
      expect(world).toContain('-16x9');

      const imported = await app.inject({ method: 'POST', url: `/v1/art/proposals?projectId=${project.id}`, headers: zipHeaders, payload: characterProposal() });
      expect(imported.statusCode).toBe(201);
      expect(imported.json().items[0].diagnostics.filter((d: { code: string }) => d.code !== 'STYLE')).toEqual([]);
      const approved = await app.inject({ method: 'POST', url: `/v1/art/proposals/${imported.json().id}/approve-all`, headers });
      expect(approved.json().items[0].status).toBe('approved');

      const background = await app.inject({
        method: 'POST', url: `/v1/art/proposals?projectId=${project.id}`, headers: zipHeaders,
        payload: proposalZip([{ type: 'new-asset', assetId: 'teras-9x16', name: 'Teras', assetKind: 'background', file: 'teras.svg', license: 'CC0-1.0' }],
          { 'teras.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 2560"><rect width="1440" height="2560" fill="#0b0d14"/></svg>' }),
      });
      const saved = await app.inject({ method: 'POST', url: `/v1/art/proposals/${background.json().id}/approve-all`, headers });
      expect(saved.json().items[0].status).toBe('approved');

      // Removing an import: approved art stays, and the same ZIP can be imported again.
      const list = async () => (await get(`/v1/art/proposals?projectId=${project.id}`)).json().items as { id: string }[];
      const remove = (id: string) => app.inject({ method: 'DELETE', url: `/v1/art/proposals/${id}`, headers });
      expect((await remove(imported.json().id)).statusCode).toBe(204);
      expect((await list()).map((p) => p.id)).toEqual([background.json().id]);
      const again = await app.inject({ method: 'POST', url: `/v1/art/proposals?projectId=${project.id}`, headers: zipHeaders, payload: characterProposal() });
      expect(again.json().id).toBe(imported.json().id);
      expect(await list()).toHaveLength(2);

      const waiting = await app.inject({
        method: 'POST', url: `/v1/art/proposals?projectId=${project.id}`, headers: zipHeaders,
        payload: proposalZip([{ type: 'new-asset', assetId: 'x', name: 'X', assetKind: 'prop', file: 'x.svg' }], {}),
      });
      expect((await remove(waiting.json().id)).statusCode).toBe(204);
      expect((await get(`/v1/art/proposals/${waiting.json().id}`)).statusCode).toBe(404);

      const pack = await app.inject({ url: `/v1/art/prompt/pack?${query}characters`, headers });
      // File names are stored as plain text in a ZIP. The import reader is stricter than the context pack needs.
      expect(pack.rawPayload.includes('claude-context/example-character/definition.json')).toBe(true);
      expect(pack.rawPayload.includes('claude-context/CHARACTER_IDENTITY.md')).toBe(true);
      expect(pack.rawPayload.includes('claude-context/references/characters/')).toBe(false);
      expect(pack.rawPayload.includes('STUDIO_STYLE_GUIDE.md')).toBe(false);

      // The world pack keeps the approved characters, so backgrounds can match them.
      const worldPack = await app.inject({ url: `/v1/art/prompt/pack?${query}world`, headers });
      expect(worldPack.rawPayload.includes('claude-context/references/characters/dito/definition.json')).toBe(true);
    } finally {
      await app.close();
      storage.db.close();
    }
  });
});
