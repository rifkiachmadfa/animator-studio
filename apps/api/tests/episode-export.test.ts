import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { openStorage } from '../src/storage.js';
import { tempDir } from './helpers.js';

const headers = { host: '127.0.0.1:4000' };

/** One second of silence, PCM 16 bit mono 48 kHz. */
function wav(): Buffer {
  const data = Buffer.alloc(96_044);
  data.write('RIFF', 0); data.writeUInt32LE(96_036, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(48_000, 24); data.writeUInt32LE(96_000, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(96_000, 40);
  return data;
}

describe('episode context export', () => {
  it('refuses an incomplete episode, then returns the same ZIP twice', async () => {
    const storage = openStorage(tempDir());
    const app = buildApp({ db: storage.db, layout: storage.layout, logger: pino({ level: 'silent' }) });
    const post = async (url: string, payload: object) => (await app.inject({ method: 'POST', url, headers, payload })).json();
    try {
      const project = await post('/v1/projects', { name: 'Uji', ratio: '9:16' });
      const { id } = await post(`/v1/projects/${project.id}/episodes`, { number: 1, title: 'Satu' });
      const get = () => app.inject({ url: `/v1/episodes/${id}/context`, headers });
      expect((await get()).statusCode).toBe(422);

      await app.inject({ method: 'PATCH', url: `/v1/episodes/${id}`, headers, payload: { script: 'Halo.' } });
      await app.inject({ method: 'PUT', url: `/v1/episodes/${id}/audio`, headers: { ...headers, 'content-type': 'application/octet-stream' }, payload: wav() });
      const first = await get();
      expect(first.statusCode).toBe(200);
      expect(first.headers['content-type']).toBe('application/zip');
      expect(first.headers['content-disposition']).toBe('attachment; filename="context-uji-e01.zip"');
      expect(first.rawPayload.subarray(0, 4).toString('hex')).toBe('504b0304');
      expect((await get()).rawPayload.equals(first.rawPayload)).toBe(true);
    } finally {
      await app.close();
      storage.close();
    }
  });
});
