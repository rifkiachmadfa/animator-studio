/** Routes of the storyboard and scene editor (ADR-011, docs/API_CONTRACT.md). */
import type { FastifyInstance } from 'fastify';
import type { Revisions, RevisionInput } from '../revisions.js';
import { idParams, object } from './schemas.js';

const MAX_BODY = 16 * 1024 * 1024;
const id = { type: 'string', pattern: '^[a-z][a-z0-9_-]{0,63}$' };
const version = { type: 'integer', minimum: 1 };
const transition = { type: 'object' };
const list = (items: unknown, maxItems: number) => ({ type: 'array', maxItems, items });

const body = object({
  // Scene, audio and transition contents are checked by the package validator.
  scenes: { ...list(object({ data: { type: 'object' }, transitionIn: transition, transitionOut: transition }, ['data']), 100), minItems: 1 },
  audio: list({ type: 'object' }, 500),
  storyboard: {
    type: 'object', maxProperties: 100,
    additionalProperties: object({ title: { type: 'string', maxLength: 200 }, description: { type: 'string', maxLength: 2000 } }),
  },
  characters: list(object({ libraryId: { type: 'string', maxLength: 64 }, version }), 100),
  assets: list(object({ id, key: id, version }), 500),
  sounds: list(object({ id, sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' } }), 500),
}, ['scenes', 'audio', 'storyboard', 'characters', 'assets']);

export function registerStoryboard(app: FastifyInstance, revisions: Revisions): void {
  app.get<{ Params: { id: string } }>('/v1/packages/:id/documents', { schema: { params: idParams } },
    async (r) => revisions.documents(r.params.id));
  app.post<{ Params: { id: string }; Body: RevisionInput }>('/v1/packages/:id/revisions',
    { bodyLimit: MAX_BODY, schema: { params: idParams, body } },
    async (r, reply) => {
      const { record, created } = await revisions.save(r.params.id, r.body);
      return reply.code(created ? 201 : 200).send(record);
    });
}
