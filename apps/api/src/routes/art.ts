/** Routes of art direction, context export and proposals (ADR-009, docs/API_CONTRACT.md). */
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { createStyleCheck } from '../art/check.js';
import type { ContextPack } from '../art/context.js';
import { ASSET_KINDS, DOCUMENT_KINDS, PURPOSES, SUBJECT_TYPES, type ArtContent, type Design, type DocumentKind, type SubjectType } from '../art/design.js';
import { assetPrompt, PROMPT_TARGETS, type PromptTarget } from '../art/prompt.js';
import type { Decision, Proposals } from '../art/proposals.js';
import { ApiError } from '../errors.js';
import type { Library } from '../library.js';
import { object, pageQuery } from './schemas.js';

const MEDIA_TYPES: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', wav: 'audio/wav', woff2: 'font/woff2' };
const MAX_PROPOSAL = 100 * 1024 * 1024;

const id = { type: 'string', maxLength: 64 };
const key = { type: 'string', pattern: '^[a-z][a-z0-9_-]{0,63}$' };
const sha256 = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const name = { type: 'string', maxLength: 200, pattern: '\\S' };
const text = { type: 'string', maxLength: 2000 };
const version = { type: 'integer', minimum: 0 };
const list = { type: 'array', maxItems: 64, items: { type: 'string', maxLength: 64 } };
const size = { type: ['integer', 'null'], minimum: 1, maximum: 8192 };
const content = object({
  sections: { type: 'object', maxProperties: 80, propertyNames: { maxLength: 40 }, additionalProperties: { type: 'string', maxLength: 4000 } },
  palette: { type: 'array', maxItems: 64, items: { type: 'string', pattern: '^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$' } },
  requiredViews: { type: 'array', maxItems: 13, items: { enum: PURPOSES } },
  requiredParts: list,
  allowedKinds: { type: 'array', maxItems: 8, items: { enum: ASSET_KINDS } },
  locked: list,
  width: size,
  height: size,
  approvedVersion: { type: ['integer', 'null'], minimum: 1 },
});

type DocumentParams = { kind: DocumentKind };
type Subject = { subject?: string };
type Id = { id: string };

interface Services {
  library: Library;
  design: Design; context: ContextPack; proposals: Proposals;
  check: ReturnType<typeof createStyleCheck>;
}

function sendFile(reply: FastifyReply, extension: string, data: Buffer): FastifyReply {
  reply.header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  return reply.type(MEDIA_TYPES[extension] ?? 'application/octet-stream').send(data);
}

export function registerArt(app: FastifyInstance, { library, design, context, proposals, check }: Services): void {
  const document = { params: object({ kind: { enum: DOCUMENT_KINDS } }), querystring: object({ subject: id }, []) };
  app.get<{ Params: DocumentParams; Querystring: Subject }>('/v1/art/documents/:kind', { schema: document },
    async (r) => design.document(r.params.kind, r.query.subject ?? ''));
  app.put<{ Params: DocumentParams; Querystring: Subject; Body: { baseVersion: number; content: ArtContent } }>('/v1/art/documents/:kind',
    { schema: { ...document, body: object({ baseVersion: version, content }) } },
    async (r) => design.saveDocument(r.params.kind, r.query.subject ?? '', r.body.baseVersion, r.body.content));

  app.get<{ Querystring: { subjectType: SubjectType; subjectId?: string } }>('/v1/art/references',
    { schema: { querystring: object({ ...pageQuery.properties, subjectType: { enum: SUBJECT_TYPES }, subjectId: id }, ['subjectType']) } },
    async (r) => ({ items: design.listReferences(r.query.subjectType, r.query.subjectId ?? ''), nextCursor: null }));
  app.post<{ Body: Parameters<Design['addReference']>[0] }>('/v1/art/references',
    { schema: { body: object({ subjectType: { enum: SUBJECT_TYPES }, subjectId: id, subjectVersion: version, sha256, purpose: { enum: PURPOSES }, note: text }) } },
    async (r, reply) => { design.addReference(r.body); return reply.code(204).send(); });
  app.delete<{ Params: Id }>('/v1/art/references/:id', { schema: { params: object({ id }) } },
    async (r, reply) => { design.removeReference(r.params.id); return reply.code(204).send(); });

  app.get<{ Querystring: { projectId: string; characterId?: string; assetKey?: string; version: string } }>('/v1/art/check',
    { schema: { querystring: object({ projectId: id, characterId: id, assetKey: key, version: { type: 'string', pattern: '^[1-9][0-9]{0,8}$' } }, ['projectId', 'version']) } },
    async (r) => {
      const { projectId, characterId, assetKey } = r.query;
      if ((characterId === undefined) === (assetKey === undefined)) {
        throw new ApiError(400, 'BAD_REQUEST', 'Give either characterId or assetKey');
      }
      return check(projectId, { ...(characterId ? { characterId } : { assetKey: assetKey! }), version: Number(r.query.version) });
    });

  app.get('/v1/art/status', async () => design.status());
  app.get('/v1/art/assets', async () => ({ items: design.listDesignAssets(), nextCursor: null }));
  app.post<{ Body: Parameters<Design['createDesignAsset']>[0] }>('/v1/art/assets',
    { schema: { body: object({ key, name, kind: { enum: ASSET_KINDS }, sha256, description: text, note: text }, ['key', 'name', 'kind', 'sha256']) } },
    async (r, reply) => reply.code(201).send(design.createDesignAsset(r.body)));
  app.post<{ Params: { key: string }; Body: { sha256: string; note?: string } }>('/v1/art/assets/:key/versions',
    { schema: { params: object({ key }), body: object({ sha256, note: text }, ['sha256']) } },
    async (r) => design.addAssetVersion(r.params.key, r.body.sha256, r.body.note ?? ''));

  app.get<{ Querystring: { projectId: string; episodeId?: string } }>('/v1/art/context',
    { schema: { querystring: object({ projectId: id, episodeId: id }, ['projectId']) } },
    async (r, reply) => reply.type('application/zip')
      .header('content-disposition', 'attachment; filename="claude-context.zip"')
      .send(await context.build(r.query.projectId, r.query.episodeId)));

  const prompt = (projectId: string, target: PromptTarget) => {
    const project = library.getProject(projectId);
    return assetPrompt(project, design.document('series', projectId).content, target);
  };
  const promptQuery = { querystring: object({ projectId: id, target: { enum: PROMPT_TARGETS } }) };
  app.get<{ Querystring: { projectId: string; target: PromptTarget } }>('/v1/art/prompt', { schema: promptQuery },
    async (r) => ({ prompt: prompt(r.query.projectId, r.query.target) }));
  app.get<{ Querystring: { projectId: string; target: PromptTarget } }>('/v1/art/prompt/pack', { schema: promptQuery },
    async (r, reply) => reply.type('application/zip')
      .header('content-disposition', `attachment; filename="prompt-${r.query.target}.zip"`)
      .send(await context.build(r.query.projectId, undefined, prompt(r.query.projectId, r.query.target), r.query.target === 'characters')));
  app.post<{ Params: Id }>('/v1/art/proposals/:id/approve-all', { schema: { params: object({ id }) } },
    async (r) => proposals.approveAll(r.params.id));

  // A separate scope, so that only this route accepts a ZIP body.
  app.register(async (scope) => {
    scope.addContentTypeParser('application/zip', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    scope.post<{ Querystring: { projectId: string }; Body: Buffer }>('/v1/art/proposals',
      { bodyLimit: MAX_PROPOSAL, schema: { querystring: object({ projectId: id }) } },
      async (r, reply) => {
        if (!Buffer.isBuffer(r.body)) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the ZIP as application/zip');
        const { id: proposalId, created } = await proposals.importZip(r.query.projectId, r.body);
        return reply.code(created ? 201 : 200).send(await proposals.detail(proposalId));
      });
  });
  app.get<{ Querystring: { projectId: string } }>('/v1/art/proposals',
    { schema: { querystring: object({ ...pageQuery.properties, projectId: id }, ['projectId']) } },
    async (r) => ({ items: proposals.list(r.query.projectId), nextCursor: null }));
  app.get<{ Params: Id }>('/v1/art/proposals/:id', { schema: { params: object({ id }) } },
    async (r) => proposals.detail(r.params.id));
  app.delete<{ Params: Id }>('/v1/art/proposals/:id', { schema: { params: object({ id }) } },
    async (r, reply) => { proposals.remove(r.params.id); return reply.code(204).send(); });
  app.get<{ Params: Id; Querystring: { path: string } }>('/v1/art/proposals/:id/files',
    { schema: { params: object({ id }), querystring: object({ path: { type: 'string', maxLength: 180 } }) } },
    async (r, reply) => {
      const { extension, data } = await proposals.readFile(r.params.id, r.query.path);
      return sendFile(reply, extension, data);
    });
  app.post<{ Params: Id & { ordinal: string }; Body: { decision: Decision; comment?: string } }>('/v1/art/proposals/:id/items/:ordinal',
    {
      schema: {
        params: object({ id, ordinal: { type: 'string', pattern: '^[0-9]{1,3}$' } }),
        body: object({ decision: { enum: ['approve', 'reject', 'revise'] }, comment: text }, ['decision']),
      },
    },
    async (r) => proposals.decide(r.params.id, Number(r.params.ordinal), r.body.decision, r.body.comment ?? ''));
}
