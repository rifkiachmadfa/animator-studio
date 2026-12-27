import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/database.js';

export const SERVICE = 'cas-api';
export const API_VERSION = '0.1.0';

const healthSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'service', 'version', 'uptimeSeconds', 'database'],
  properties: {
    status: { type: 'string', enum: ['ok', 'error'] },
    service: { type: 'string', const: SERVICE },
    version: { type: 'string' },
    uptimeSeconds: { type: 'integer', minimum: 0 },
    database: {
      type: 'object',
      additionalProperties: false,
      required: ['ok', 'schemaVersion'],
      properties: { ok: { type: 'boolean' }, schemaVersion: { type: ['integer', 'null'] } },
    },
  },
} as const;

export interface Health {
  status: 'ok' | 'error';
  service: typeof SERVICE;
  version: string;
  uptimeSeconds: number;
  database: { ok: boolean; schemaVersion: number | null };
}

export function registerHealth(app: FastifyInstance, db: Db): void {
  const startedAt = process.hrtime.bigint();
  app.get('/v1/health', { schema: { querystring: { type: 'object', additionalProperties: false }, response: { 200: healthSchema, 503: healthSchema } } }, async (request, reply) => {
    let schemaVersion: number | null = null;
    try {
      schemaVersion = db.prepare('SELECT max(version) FROM schema_migrations').pluck().get() as number;
    } catch (error) {
      request.log.error({ err: error }, 'database health check failed');
    }
    const ok = schemaVersion !== null;
    const body: Health = {
      status: ok ? 'ok' : 'error',
      service: SERVICE,
      version: API_VERSION,
      uptimeSeconds: Number((process.hrtime.bigint() - startedAt) / 1_000_000_000n),
      database: { ok, schemaVersion },
    };
    return reply.code(ok ? 200 : 503).header('cache-control', 'no-store').send(body);
  });
}
