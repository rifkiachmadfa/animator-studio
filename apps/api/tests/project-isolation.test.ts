/** An export holds the art of its own project only. */
import { pino } from 'pino';
import { expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { exampleCharacter } from '../src/art/identity.js';
import { writeZip } from '../src/art/zip-write.js';
import { openStorage } from '../src/storage.js';
import { tempDir } from './helpers.js';

const headers = { host: '127.0.0.1:4000' };
const raw = (type: string) => ({ ...headers, 'content-type': type });

function proposal(key: string): Buffer {
  const { definition, art } = exampleCharacter();
  const assets = Object.fromEntries([...art.keys()].map((name) => [name, `art/${name}.svg`]));
  const items = [
    { type: 'new-character', definition: { ...definition, id: `tokoh-${key}` }, assets, license: 'CC0-1.0' },
    { type: 'new-asset', assetId: `ruang-${key}`, name: 'Ruang', assetKind: 'background', file: 'ruang.svg', license: 'CC0-1.0' },
  ];
  return writeZip(new Map([
    ['proposal.json', Buffer.from(JSON.stringify({ proposalVersion: '1.0', packageSchemaVersion: '1.0.0', title: 'Aset', items }))],
    ['ruang.svg', Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 160"><rect width="90" height="160" id="${key}" fill="#0b0d14"/></svg>`)],
    ...[...art].map(([name, svg]) => [`art/${name}.svg`, Buffer.from(svg)] as const),
  ]));
}

function wav(): Buffer {
  const data = Buffer.alloc(9644);
  data.write('RIFF', 0); data.writeUInt32LE(9636, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(48_000, 24); data.writeUInt32LE(96_000, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(9600, 40);
  return data;
}

it('leaves out the art of other projects and art that no project claims', async () => {
  const storage = openStorage(tempDir());
  const app = buildApp({ db: storage.db, layout: storage.layout, logger: pino({ level: 'silent' }) });
  const get = (url: string) => app.inject({ url, headers });
  const post = async (url: string, payload: object) => (await app.inject({ method: 'POST', url, headers, payload })).json();
  async function series(key: string) {
    const project = await post('/v1/projects', { name: key, ratio: '9:16' });
    const imported = await app.inject({ method: 'POST', url: `/v1/art/proposals?projectId=${project.id}`, headers: raw('application/zip'), payload: proposal(key) });
    await app.inject({ method: 'POST', url: `/v1/art/proposals/${imported.json().id}/approve-all`, headers });
    return project.id as string;
  }
  try {
    const a = await series('a');
    await series('b');
    // Added by hand, so no project claims it.
    const [first] = (await get('/v1/library/characters')).json().items;
    const byHand = await post('/v1/library/characters', { definition: { ...first.latest.definition, id: 'tanpa-pemilik' }, assets: first.latest.assets });

    const { id } = await post(`/v1/projects/${a}/episodes`, { number: 1, title: 'Satu' });
    await app.inject({ method: 'PATCH', url: `/v1/episodes/${id}`, headers, payload: { script: 'Halo.' } });
    await app.inject({ method: 'PUT', url: `/v1/episodes/${id}/audio`, headers: raw('application/octet-stream'), payload: wav() });

    // The ZIPs are stored uncompressed, so their names and text are readable.
    const zips = async () => [
      (await get(`/v1/episodes/${id}/context`)).rawPayload,
      (await get(`/v1/art/prompt/pack?projectId=${a}&target=world`)).rawPayload,
    ];
    for (const zip of await zips()) {
      expect(zip.includes('tokoh-a')).toBe(true);
      expect(zip.includes('ruang-a')).toBe(true);
      for (const foreign of ['tokoh-b', 'ruang-b', 'tanpa-pemilik']) expect(zip.includes(foreign), foreign).toBe(false);
    }

    // Pinning is how art without a project is added to an episode.
    await app.inject({ method: 'PUT', url: `/v1/episodes/${id}/characters/${byHand.id}`, headers, payload: { version: 1 } });
    expect((await zips())[0]!.includes('tanpa-pemilik')).toBe(true);
  } finally {
    await app.close();
    storage.close();
  }
});
