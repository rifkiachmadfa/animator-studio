/** Screens are chosen by the URL hash, so they survive a reload and need no router. */
export type Route =
  | { page: 'dashboard' | 'preview' }
  | { page: 'projects'; projectId: string }
  /** `id` is a library character, 'new' or 'from'; `projectId` belongs to 'from'. */
  | { page: 'characters' | 'assets'; id: string; projectId: string }
  | { page: 'production' | 'storyboard'; projectId: string; episodeId: string }
  | { page: 'renders'; jobId: string; episodeId: string }
  /** `section` is a tab of Art Direction; `id` is a project, asset or proposal. */
  | { page: 'art'; section: string; id: string };

export function parseRoute(hash: string): Route {
  const [page = '', projectId = '', episodeId = ''] = hash.replace(/^#\/?/, '').split('/');
  switch (page) {
    case 'projects': return { page, projectId };
    case 'characters':
    case 'assets': return { page, id: projectId, projectId: episodeId };
    case 'storyboard':
    case 'production': return { page, projectId, episodeId };
    case 'renders': return { page, jobId: projectId === 'job' ? episodeId : '', episodeId: projectId === 'episode' ? episodeId : '' };
    case 'art': return { page, section: projectId, id: episodeId };
    case 'preview': return { page };
    default: return { page: 'dashboard' };
  }
}

export const projectHref = (projectId = '') => (projectId ? `#projects/${projectId}` : '#projects');
export const productionHref = (projectId = '', episodeId = '') =>
  ['#production', projectId, projectId && episodeId].filter(Boolean).join('/');
export const jobHref = (jobId: string) => `#renders/job/${jobId}`;
export const episodeRendersHref = (episodeId: string) => `#renders/episode/${episodeId}`;
export const storyboardHref = (projectId = '', episodeId = '') =>
  ['#storyboard', projectId, projectId && episodeId].filter(Boolean).join('/');
