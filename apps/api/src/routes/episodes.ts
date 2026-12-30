/** Episode audio, the context export and the package check (docs/API_CONTRACT.md). */
import { wavSamples } from '@cas/contracts';
import type { FastifyInstance } from 'fastify';
import type { createPackageCheck } from '../episode/check.js';
import type { EpisodeExport } from '../episode/export.js';
import { ApiError } from '../errors.js';
import type { Library } from '../library.js';
/** PACKAGE_SPEC section 15. */
const MAX_WAV_BYTES = 120 * 1_048_576;
import { idParams } from './schemas.js';

type Id = { id: string };

interface Services { library: Library; episodes: EpisodeExport; check: ReturnType<typeof createPackageCheck> }

export function registerEpisodes(app: FastifyInstance, { library, episodes, check }: Services): void {
  const schema = { params: idParams };
  // A separate scope, so that only this route accepts raw bytes.
  app.register(async (scope) => {
    scope.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    scope.put<{ Params: Id; Body: Buffer }>('/v1/episodes/:id/audio', { bodyLimit: MAX_WAV_BYTES, schema }, async (r) => {
      if (!Buffer.isBuffer(r.body)) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the file as application/octet-stream');
      try {
        if (wavSamples(r.body) === 0) throw new Error('The file has no audio samples');
      } catch (e) {
        throw new ApiError(422, 'AUDIO_INVALID', (e as Error).message);
      }
      return library.setEpisodeAudio(r.params.id, r.body);
    });
  });
  app.get<{ Params: Id }>('/v1/episodes/:id/audio', { schema },
    async (r, reply) => reply.type('audio/wav').send(await library.readEpisodeAudio(r.params.id)));
  app.get<{ Params: Id }>('/v1/episodes/:id/prompt', { schema },
    async (r) => ({ prompt: (await episodes.build(r.params.id)).prompt }));
  app.get<{ Params: Id }>('/v1/episodes/:id/context', { schema }, async (r, reply) => {
    const { zip, name } = await episodes.build(r.params.id);
    return reply.type('application/zip').header('content-disposition', `attachment; filename="${name}"`).send(zip);
  });
  app.get<{ Params: Id }>('/v1/packages/:id/check', { schema }, async (r) => check(r.params.id));
}
