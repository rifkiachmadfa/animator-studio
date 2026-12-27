/** Every error response has the same shape (docs/API_CONTRACT.md). */
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export interface ErrorDetail {
  readonly path: string;
  readonly message: string;
}

export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: readonly ErrorDetail[],
    /** Added to the body next to `error`, such as a validation report. */
    readonly extra?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
  }
}

export interface ErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly requestId: string;
    readonly details?: readonly ErrorDetail[];
  };
}

const CLIENT_CODES: Readonly<Record<number, string>> = {
  400: 'BAD_REQUEST',
  404: 'NOT_FOUND',
  413: 'PAYLOAD_TOO_LARGE',
  414: 'URI_TOO_LONG',
  415: 'UNSUPPORTED_MEDIA_TYPE',
};

export function errorBody(requestId: string, code: string, message: string, details?: readonly ErrorDetail[]): ErrorBody {
  return { error: { code, message, requestId, ...(details ? { details } : {}) } };
}

export function handleError(error: FastifyError | ApiError, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  if (error instanceof ApiError) {
    return reply.code(error.statusCode).send({ ...errorBody(request.id, error.code, error.message, error.details), ...error.extra });
  }
  if (error.validation) {
    const details = error.validation.map((v) => ({
      path: `${error.validationContext ?? 'request'}${v.instancePath}`,
      message: v.message ?? v.keyword,
    }));
    return reply.code(400).send(errorBody(request.id, 'VALIDATION_FAILED', 'The request does not match its schema', details));
  }
  const status = error.statusCode ?? 500;
  if (status >= 400 && status < 500) {
    return reply.code(status).send(errorBody(request.id, CLIENT_CODES[status] ?? 'BAD_REQUEST', error.message));
  }
  // Internal messages can hold paths or SQL, so they go to the log only.
  request.log.error({ err: error }, 'request failed');
  return reply.code(500).send(errorBody(request.id, 'INTERNAL_ERROR', 'Unexpected server error'));
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler(handleError);
  app.setNotFoundHandler((request, reply) => reply.code(404).send(errorBody(request.id, 'NOT_FOUND', 'Route not found')));
}
