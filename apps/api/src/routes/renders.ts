import { createReadStream, statSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { ApiError } from '../errors.js';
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
  warnings: j.warnings,
  createdAt: j.createdAt,
  startedAt: j.startedAt,
  finishedAt: j.finishedAt,
});

/** One byte range. Null: send the whole file. 'unsatisfiable': outside the file. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const [, first, last] = match;
  if (!first) {
    const length = Math.min(Number(last), size);
    return length > 0 ? { start: size - length, end: size - 1 } : 'unsatisfiable';
  }
  const start = Number(first);
  if (last && Number(last) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: last ? Math.min(Number(last), size - 1) : size - 1 };
}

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
  app.get<{ Params: Id }>('/v1/renders/:id/output', { schema: { params: idParams } }, async (r, reply) => {
    const file = queue.outputFile(r.params.id);
    const { size } = statSync(file);
    const range = parseRange(r.headers.range, size);
    reply.header('accept-ranges', 'bytes');
    if (range === 'unsatisfiable') {
      reply.header('content-range', `bytes */${size}`);
      throw new ApiError(416, 'RANGE_NOT_SATISFIABLE', 'The range is outside the file');
    }
    reply.type('video/mp4').header('content-disposition', `inline; filename="cas-${r.params.id}.mp4"`);
    if (!range) return reply.header('content-length', size).send(createReadStream(file));
    return reply.code(206)
      .header('content-range', `bytes ${range.start}-${range.end}/${size}`)
      .header('content-length', range.end - range.start + 1)
      .send(createReadStream(file, range));
  });
  app.post<{ Params: Id }>('/v1/renders/:id/cancel', { schema: { params: idParams, response: { 202: job } } },
    async (r, reply) => reply.code(202).send(view(queue.cancel(r.params.id))));
}
