/**
 * Binding to loopback keeps other computers out, but not web pages open in the owner's
 * browser. Checking Host blocks DNS rebinding; checking Origin blocks cross-site requests.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ApiError } from './errors.js';

const LOCAL_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function isLocalHost(host: string | undefined): boolean {
  const match = /^(\[[0-9a-f:]+\]|[^:[\]]+)(?::\d{1,5})?$/i.exec(host ?? '');
  return match !== null && LOCAL_NAMES.has(match[1]!.toLowerCase());
}

export function isLocalOrigin(origin: string): boolean {
  const match = /^https?:\/\/([^/]+)$/i.exec(origin);
  return match !== null && isLocalHost(match[1]);
}

export function assertLocal(request: FastifyRequest): void {
  if (!isLocalHost(request.headers.host)) throw new ApiError(403, 'HOST_NOT_ALLOWED', 'Use a loopback host name');
  const { origin } = request.headers;
  if (origin !== undefined && !isLocalOrigin(origin)) throw new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'Cross-site requests are not allowed');
}

export function registerLocalOnly(app: FastifyInstance): void {
  app.addHook('onRequest', async (request) => assertLocal(request));
}
