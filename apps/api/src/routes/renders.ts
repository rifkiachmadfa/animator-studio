import type { FastifyInstance } from 'fastify';
import type { PageQuery } from '../library.js';
import type { RenderJob, RenderQueue, RenderStatus } from '../render/jobs.js';
import { idParams, integer, object, pageOf, pageQuery, string } from './schemas.js';

const nullable = { type: ['string', 'null'] };
const status = { type: 'string', enum: ['pending', 'queued', 'running', 'completed', 'failed', 'cancelled'] };
const orNull = (properties: Record<string, unknown>) => ({ ...object(properties), type: ['object', 'null'] });
const job = object({
  id: string, packageRecordId: string, status,
  progress: orNull({ stage: string, framesDone: integer, framesTotal: integer }),
  attempt: integer, cancelRequested: { type: 'boolean' },
  error: orNull({ code: string, message: string }),
  warnings: { type: 'array', items: string },
  createdAt: string, startedAt: nullable, finishedAt: nullable,
});
const recordId = { type: 'string', maxLength: 64 };

/** The `Job` of docs/API_CONTRACT.md. */
const view = (j: RenderJob) => ({
  id: j.id,
  packageRecordId: j.packageRecordId,
  status: j.status,
  progress: j.status === 'running' || j.status === 'completed' ? { stage: j.stage, framesDone: j.framesDone, framesTotal: j.totalFrames } : null,
  attempt: j.attempt,
  cancelRequested: j.cancelRequested,
  error: j.errorCode ? { code: j.errorCode, message: j.errorMessage ?? '' } : null,
  warnings: [] as string[], // Produced by the encode stage (3E).
  createdAt: j.createdAt,
  startedAt: j.startedAt,
  finishedAt: j.finishedAt,
});

type Id = { id: string };
type ListQuery = PageQuery & { episodeId?: string; status?: RenderStatus };

export function registerRenders(app: FastifyInstance, queue: RenderQueue): void {
  app.post<{ Body: { packageRecordId: string } }>('/v1/renders',
    { schema: { body: object({ packageRecordId: recordId }), response: { 202: job } } },
    async (r, reply) => reply.code(202).send(view(queue.create(r.body.packageRecordId))));
  app.get<{ Querystring: ListQuery }>('/v1/renders',
    { schema: { querystring: object({ ...pageQuery.properties, episodeId: recordId, status }, []), response: { 200: pageOf(job) } } },
    async (r) => {
      const page = queue.list(r.query);
      return { ...page, items: page.items.map(view) };
    });
  app.get<{ Params: Id }>('/v1/renders/:id', { schema: { params: idParams, response: { 200: job } } },
    async (r) => view(queue.get(r.params.id)));
  app.post<{ Params: Id }>('/v1/renders/:id/cancel', { schema: { params: idParams, response: { 202: job } } },
    async (r, reply) => reply.code(202).send(view(queue.cancel(r.params.id))));
}
