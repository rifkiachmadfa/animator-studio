import type { FastifyInstance } from 'fastify';
import type { Library, PageQuery, Ratio } from '../library.js';
import { idParams, integer, object, pageOf, pageQuery, string } from './schemas.js';

const name = { type: 'string', maxLength: 200, pattern: '\\S' };
const description = { type: 'string', maxLength: 2000 };
const number = { type: 'integer', minimum: 1, maximum: 9999 };

const ratio = { type: 'string', enum: ['9:16', '16:9', 'both'] };
const project = { id: string, name: string, description: string, ratio: string, createdAt: string, updatedAt: string };
const episode = { id: string, projectId: string, number: integer, title: string, description: string, script: string, visualNotes: string, hasAudio: { type: 'boolean' }, createdAt: string, updatedAt: string };
const script = { type: 'string', maxLength: 20000 };
const visualNotes = { type: 'string', maxLength: 8000 };

type Id = { id: string };

export function registerProjects(app: FastifyInstance, library: Library): void {
  app.get<{ Querystring: PageQuery }>('/v1/projects', { schema: { querystring: pageQuery, response: { 200: pageOf(object(project)) } } },
    async (r) => library.listProjects(r.query));
  app.post<{ Body: { name: string; description?: string; ratio?: Ratio } }>('/v1/projects',
    { schema: { body: object({ name, description, ratio }, ['name']), response: { 201: object(project) } } },
    async (r, reply) => reply.code(201).send(library.createProject(r.body)));
  app.get<{ Params: Id }>('/v1/projects/:id',
    { schema: { params: idParams, response: { 200: object({ ...project, episodes: { type: 'array', items: object(episode) } }) } } },
    async (r) => library.getProject(r.params.id));
  app.patch<{ Params: Id; Body: { name?: string; description?: string; ratio?: Ratio } }>('/v1/projects/:id',
    { schema: { params: idParams, body: object({ name, description, ratio }, [], { minProperties: 1 }), response: { 200: object(project) } } },
    async (r) => library.updateProject(r.params.id, r.body));
  app.delete<{ Params: Id }>('/v1/projects/:id', { schema: { params: idParams } },
    async (r, reply) => { library.deleteProject(r.params.id); return reply.code(204).send(); });

  app.get<{ Params: Id; Querystring: PageQuery }>('/v1/projects/:id/episodes',
    { schema: { params: idParams, querystring: pageQuery, response: { 200: pageOf(object(episode)) } } },
    async (r) => library.listEpisodes(r.params.id, r.query));
  app.post<{ Params: Id; Body: { number: number; title: string; description?: string } }>('/v1/projects/:id/episodes',
    { schema: { params: idParams, body: object({ number, title: name, description }, ['number', 'title']), response: { 201: object(episode) } } },
    async (r, reply) => reply.code(201).send(library.createEpisode(r.params.id, r.body)));
  app.get<{ Params: Id }>('/v1/episodes/:id', { schema: { params: idParams, response: { 200: object(episode) } } },
    async (r) => library.getEpisode(r.params.id));
  app.patch<{ Params: Id; Body: { number?: number; title?: string; description?: string; script?: string; visualNotes?: string } }>('/v1/episodes/:id',
    { schema: { params: idParams, body: object({ number, title: name, description, script, visualNotes }, [], { minProperties: 1 }), response: { 200: object(episode) } } },
    async (r) => library.updateEpisode(r.params.id, r.body));
  app.delete<{ Params: Id }>('/v1/episodes/:id', { schema: { params: idParams } },
    async (r, reply) => { library.deleteEpisode(r.params.id); return reply.code(204).send(); });
}
