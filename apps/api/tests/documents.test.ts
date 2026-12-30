import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { writeZip } from '../src/art/zip-write.js';
import { openStorage } from '../src/storage.js';
import { tempDir } from './helpers.js';

const sample = fileURLToPath(new URL('../../../cas-first-horror', import.meta.url));
const sampleZip = () => writeZip(new Map(readdirSync(sample, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => {
    const file = join(entry.parentPath, entry.name);
    return [relative(sample, file).replaceAll('\\', '/'), readFileSync(file)] as const;
  })));

describe('GET /v1/packages/:id/documents', () => {
  it('returns the documents of an imported package and 404 for an unknown one', async () => {
    const storage = openStorage(tempDir());
    const app = buildApp({ db: storage.db, layout: storage.layout, logger: pino({ level: 'silent' }) });
    const headers = { host: '127.0.0.1:4000' };
    try {
      const project = (await app.inject({ method: 'POST', url: '/v1/projects', headers, payload: { name: 'P' } })).json();
      const episode = (await app.inject({ method: 'POST', url: `/v1/projects/${project.id}/episodes`, headers, payload: { number: 1, title: 'E' } })).json();
      const imported = await app.inject({
        method: 'POST', url: `/v1/packages/import?episodeId=${episode.id}`,
        headers: { ...headers, 'content-type': 'application/zip' }, payload: sampleZip(),
      });
      expect(imported.statusCode).toBe(201);

      const found = await app.inject({ url: `/v1/packages/${imported.json().id}/documents`, headers });
      expect(found.statusCode).toBe(200);
      const { documents } = found.json();
      expect(documents.manifest.scenes).toHaveLength(3);
      expect(documents.scenes).toHaveLength(3);
      expect(documents.characters.map((c: { id: string }) => c.id)).toEqual(['sari']);
      expect(documents.renderProfile.width).toBe(documents.manifest.stage.width);
      expect((await app.inject({ url: '/v1/packages/nope/documents', headers })).statusCode).toBe(404);
    } finally {
      await app.close();
      storage.close();
    }
  });
});
