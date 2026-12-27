import { connect } from 'node:net';
import { pino } from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MIGRATIONS } from '../src/db/migrations.js';
import { ApiError } from '../src/errors.js';
import { openStorage, type Storage } from '../src/storage.js';
import { tempDir } from './helpers.js';

let storage: Storage;
let app: ReturnType<typeof buildApp>;
let logged: string[];

beforeEach(() => {
  storage = openStorage(tempDir());
  logged = [];
  app = buildApp({ db: storage.db, logger: pino({ level: 'error' }, { write: (line: string) => void logged.push(line) }) });
  // Routes that exist only here, to exercise the shared error handling.
  app.post('/test/echo', { schema: { body: { type: 'object', additionalProperties: false, required: ['name'], properties: { name: { type: 'string' } } } } }, async (r) => r.body);
  app.get('/test/crash', async () => { throw new Error('SELECT secret FROM /home/owner'); });
  app.get('/test/conflict', async () => { throw new ApiError(409, 'VERSION_CONFLICT', 'Already exists'); });
});

afterEach(async () => {
  await app.close();
  storage.close();
});

const get = (url: string, headers: Record<string, string> = {}) => app.inject({ url, headers: { host: '127.0.0.1:4000', ...headers } });
const post = (payload: string, type = 'application/json') =>
  app.inject({ method: 'POST', url: '/test/echo', headers: { host: 'localhost', 'content-type': type }, payload });

const raw = (url: URL, request: string) => new Promise<string>((resolve, reject) => {
  let text = '';
  const socket = connect(Number(url.port), url.hostname, () => socket.write(request));
  socket.on('data', (d) => (text += d)).on('end', () => resolve(text)).on('error', reject);
});

describe('health', () => {
  it('reports the database', async () => {
    const response = await get('/v1/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', service: 'cas-api', version: '0.1.0', uptimeSeconds: expect.any(Number), database: { ok: true, schemaVersion: MIGRATIONS.length } });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers 503 when the database cannot be read', async () => {
    storage.db.close();
    const response = await get('/v1/health');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ status: 'error', database: { ok: false, schemaVersion: null } });
    expect(logged.join('')).toContain('database health check failed');
  });
});

describe('local-only requests', () => {
  it.each(['127.0.0.1', '127.0.0.1:4000', 'localhost:5173', '[::1]:4000'])('accepts Host %s', async (host) => {
    expect((await get('/v1/health', { host })).statusCode).toBe(200);
  });

  it.each(['evil.example', '127.0.0.1.evil.example', 'localhost.evil.example:4000', '192.168.1.5'])('rejects Host "%s"', async (host) => {
    const response = await get('/v1/health', { host });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('HOST_NOT_ALLOWED');
  });

  it('rejects a request without Host', async () => {
    const url = new URL(await app.listen({ host: '127.0.0.1', port: 0 }));
    expect(await raw(url, 'GET /v1/health HTTP/1.0\r\n\r\n')).toMatch(/^HTTP\/1\.[01] 403 [\s\S]*HOST_NOT_ALLOWED/);
  });

  it('accepts local origins only, and sends no CORS headers', async () => {
    const local = await get('/v1/health', { origin: 'http://localhost:5173' });
    expect(local.statusCode).toBe(200);
    expect(local.headers['access-control-allow-origin']).toBeUndefined();
    for (const origin of ['https://evil.example', 'null', 'http://localhost.evil.example', 'file://']) {
      expect((await get('/v1/health', { origin })).json().error.code).toBe('ORIGIN_NOT_ALLOWED');
    }
  });
});

describe('errors', () => {
  const shape = (code: string) => ({ error: expect.objectContaining({ code, message: expect.any(String), requestId: expect.any(String) }) });

  it.each([
    ['/nope', 404, 'NOT_FOUND'],
    ['/%c0', 400, 'BAD_REQUEST'],
    ['/test/conflict', 409, 'VERSION_CONFLICT'],
  ])('%s gives %i %s', async (url, status, code) => {
    const response = await get(url);
    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual(shape(code));
  });

  it('reports schema failures with details and rejects unknown properties', async () => {
    const missing = await post('{}');
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ path: 'body', message: expect.stringContaining('name') }] });
    expect((await post('{"name":"a","extra":1}')).json().error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects unknown query parameters', async () => {
    expect((await get('/v1/health?bogus=1')).json().error.code).toBe('VALIDATION_FAILED');
  });

  it('applies headers and the Host check to errors raised before routing', async () => {
    const bad = await get('/%c0');
    expect(bad.headers['x-request-id']).toBe(bad.json().error.requestId);
    expect(bad.headers['x-content-type-options']).toBe('nosniff');
    expect((await get('/%c0', { host: 'evil.example' })).json().error.code).toBe('HOST_NOT_ALLOWED');
  });

  it.each([
    ['{', 'application/json', 400, 'BAD_REQUEST'],
    ['x', 'application/x-unknown', 415, 'UNSUPPORTED_MEDIA_TYPE'],
    [`{"name":"${'a'.repeat(1_100_000)}"}`, 'application/json', 413, 'PAYLOAD_TOO_LARGE'],
  ])('maps body errors (%#)', async (payload, type, status, code) => {
    const response = await post(payload, type);
    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual(shape(code));
  });

  it('hides internal errors from the client and logs them', async () => {
    const response = await get('/test/crash');
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual(shape('INTERNAL_ERROR'));
    expect(response.body).not.toContain('secret');
    expect(logged.join('')).toContain('secret');
  });

  it('answers a malformed HTTP request in the same shape', async () => {
    const url = new URL(await app.listen({ host: '127.0.0.1', port: 0 }));
    const reply = await raw(url, 'NOT HTTP\r\n\r\n');
    expect(reply).toMatch(/^HTTP\/1\.1 400 /);
    expect(JSON.parse(reply.split('\r\n\r\n')[1]!)).toEqual(shape('BAD_REQUEST'));
  });
});
