/** Routes of the shared library (ADR-008, docs/API_CONTRACT.md). */
import type { FastifyInstance } from 'fastify';
import type { AssetMeta, CanonicalLibrary, CharacterMeta, VersionInput } from '../canonical.js';
import { ApiError } from '../errors.js';
import { object } from './schemas.js';

const MEDIA_TYPES: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', wav: 'audio/wav', woff2: 'font/woff2' };
const MAX_UPLOAD = 120 * 1024 * 1024;

const id = { type: 'string', maxLength: 64 };
const sha256 = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const name = { type: 'string', maxLength: 200, pattern: '\\S' };
const text = { type: 'string', maxLength: 2000 };
const tags = { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 40 } };
const version = {
  definition: { type: 'object' },
  assets: { type: 'object', maxProperties: 500, additionalProperties: sha256 },
  note: text,
};
const meta = { name, description: text, tags };

type Id = { id: string };
type Sha = { sha256: string };

export function registerCanonicalLibrary(app: FastifyInstance, shared: CanonicalLibrary): void {
  app.get('/v1/library/assets', async () => ({ items: shared.listAssets(), nextCursor: null }));
  // A separate scope, so that only this route accepts raw bytes.
  app.register(async (scope) => {
    scope.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    scope.post<{ Querystring: { name: string; extension: string; license?: string; category?: string; tags?: string }; Body: Buffer }>(
      '/v1/library/assets',
      { bodyLimit: MAX_UPLOAD, schema: { querystring: object({ name, extension: id, license: text, category: id, tags: text }, ['name', 'extension']) } },
      async (r, reply) => {
        if (!Buffer.isBuffer(r.body)) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the file as application/octet-stream');
        const { extension, tags: list, ...rest } = r.query;
        const { record, created } = shared.addAsset(r.body, extension, { ...rest, tags: list?.split(',') ?? [] });
        return reply.code(created ? 201 : 200).send(record);
      });
  });
  app.post<{ Body: { packageRecordId: string; assetId: string } }>('/v1/library/assets/import',
    { schema: { body: object({ packageRecordId: id, assetId: name }) } },
    async (r, reply) => {
      const { record, created } = await shared.importAsset(r.body.packageRecordId, r.body.assetId);
      return reply.code(created ? 201 : 200).send(record);
    });
  app.patch<{ Params: Sha; Body: Partial<AssetMeta> }>('/v1/library/assets/:sha256',
    { schema: { params: object({ sha256 }), body: object({ name, license: { type: ['string', 'null'], maxLength: 2000 }, category: { type: 'string', maxLength: 64 }, tags }, [], { minProperties: 1 }) } },
    async (r) => shared.updateAsset(r.params.sha256, r.body));
  app.get<{ Params: Sha }>('/v1/library/assets/:sha256/content', { schema: { params: object({ sha256 }) } }, async (r, reply) => {
    const { extension, data } = await shared.readAsset(r.params.sha256);
    reply.header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    return reply.type(MEDIA_TYPES[extension]!).send(data);
  });

  app.get('/v1/library/characters', async () => ({ items: shared.listCharacters(), nextCursor: null }));
  app.post<{ Body: VersionInput & CharacterMeta }>('/v1/library/characters',
    { schema: { body: object({ ...version, ...meta }, ['definition', 'assets']) } },
    async (r, reply) => reply.code(201).send(shared.create(r.body)));
  app.post<{ Body: { packageRecordId: string; characterId: string } }>('/v1/library/characters/import',
    { schema: { body: object({ packageRecordId: id, characterId: name }) } },
    async (r, reply) => {
      const { record, created } = await shared.importCharacter(r.body.packageRecordId, r.body.characterId);
      return reply.code(created ? 201 : 200).send(record);
    });
  app.get<{ Params: Id }>('/v1/library/characters/:id', { schema: { params: object({ id }) } },
    async (r) => shared.character(r.params.id));
  app.patch<{ Params: Id; Body: CharacterMeta }>('/v1/library/characters/:id',
    { schema: { params: object({ id }), body: object({ ...meta, references: { type: 'array', maxItems: 30, items: sha256 } }, [], { minProperties: 1 }) } },
    async (r) => shared.update(r.params.id, r.body));
  app.post<{ Params: Id; Body: VersionInput }>('/v1/library/characters/:id/versions',
    { schema: { params: object({ id }), body: object(version, ['definition', 'assets']) } },
    async (r, reply) => {
      const { record, created } = shared.newVersion(r.params.id, r.body);
      return reply.code(created ? 201 : 200).send(record);
    });

  const pin = object({ id, characterId: id });
  app.put<{ Params: Id & { characterId: string }; Body: { version: number } }>('/v1/episodes/:id/characters/:characterId',
    { schema: { params: pin, body: object({ version: { type: 'integer', minimum: 1 } }) } },
    async (r) => shared.pin(r.params.id, r.params.characterId, r.body.version));
  app.delete<{ Params: Id & { characterId: string } }>('/v1/episodes/:id/characters/:characterId', { schema: { params: pin } },
    async (r, reply) => { shared.unpin(r.params.id, r.params.characterId); return reply.code(204).send(); });
}
