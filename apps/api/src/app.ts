import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyBaseLogger, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { Db } from './db/database.js';
import { errorBody, handleError, type ApiError, registerErrorHandling } from './errors.js';
import { registerHealth } from './routes/health.js';
import { assertLocal, registerLocalOnly } from './security.js';

export interface AppOptions {
  readonly db: Db;
  readonly logger: FastifyBaseLogger;
}

function setCommonHeaders(request: FastifyRequest, reply: FastifyReply): void {
  reply.header('x-request-id', request.id).header('x-content-type-options', 'nosniff');
}

export function buildApp({ db, logger }: AppOptions): FastifyInstance {
  const app = Fastify({
    loggerInstance: logger,
    genReqId: () => randomUUID(),
    bodyLimit: 1_048_576,
    // Unknown properties are errors, as in the package schemas. Fastify drops them by default.
    ajv: { customOptions: { removeAdditional: false } },
    // Requests already accepted finish normally during shutdown.
    return503OnClosing: false,
    // Errors raised before routing, such as a malformed URL. Hooks do not run for them.
    frameworkErrors: (error, request, reply) => {
      setCommonHeaders(request, reply);
      try {
        assertLocal(request);
      } catch (refused) {
        return void handleError(refused as ApiError, request, reply);
      }
      void handleError(error, request, reply);
    },
    clientErrorHandler: (error, socket) => {
      logger.debug({ err: error }, 'client error');
      if (!socket.writable) return void socket.destroy();
      const body = JSON.stringify(errorBody(randomUUID(), 'BAD_REQUEST', 'Malformed HTTP request'));
      socket.end(`HTTP/1.1 400 Bad Request\r\ncontent-type: application/json\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`);
    },
  });
  registerErrorHandling(app);
  registerLocalOnly(app);
  app.addHook('onSend', async (request, reply) => setCommonHeaders(request, reply));
  registerHealth(app, db);
  return app;
}
