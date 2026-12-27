import type { FastifyInstance } from 'fastify';
import { ApiError } from '../errors.js';
import type { Library, PageQuery } from '../library.js';
import { MAX_ZIP_BYTES } from '../package/limits.js';
import { idParams, integer, object, pageOf, pageQuery, string } from './schemas.js';

const issue = object({ code: string, severity: string, file: string, pointer: string, message: string });
const record = object({
  id: string, episodeId: string, packageId: string, packageVersion: integer, packageHash: string, validatorVersion: string,
  title: string, fps: integer, totalFrames: integer, warnings: { type: 'array', items: issue }, createdAt: string,
});
const asset = object({ id: string, type: string, path: string, bytes: integer, sha256: string, license: { type: ['string', 'null'] } });

type Id = { id: string };

export function registerPackages(app: FastifyInstance, library: Library): void {
  // A separate scope, so that only this route accepts a ZIP body.
  app.register(async (scope) => {
    scope.addContentTypeParser('application/zip', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    scope.post<{ Querystring: { episodeId: string }; Body: Buffer }>('/v1/packages/import', {
      bodyLimit: MAX_ZIP_BYTES,
      schema: { querystring: object({ episodeId: { type: 'string', maxLength: 64 } }), response: { 200: record, 201: record } },
    }, async (r, reply) => {
      if (!Buffer.isBuffer(r.body)) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the ZIP as application/zip');
      const { record: stored, created } = await library.importPackage(r.query.episodeId, r.body);
      return reply.code(created ? 201 : 200).send(stored);
    });
  });

  app.get<{ Params: Id; Querystring: PageQuery }>('/v1/episodes/:id/packages',
    { schema: { params: idParams, querystring: pageQuery, response: { 200: pageOf(record) } } },
    async (r) => library.listPackages(r.params.id, r.query));
  app.get<{ Params: Id }>('/v1/packages/:id', { schema: { params: idParams, response: { 200: record } } },
    async (r) => library.getPackage(r.params.id));
  app.get<{ Params: Id; Querystring: PageQuery }>('/v1/packages/:id/assets',
    { schema: { params: idParams, querystring: pageQuery, response: { 200: pageOf(asset) } } },
    async (r) => library.listAssets(r.params.id, r.query));
}
