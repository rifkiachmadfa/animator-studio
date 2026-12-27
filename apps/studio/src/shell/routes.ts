/** Screens are chosen by the URL hash, so they survive a reload and need no router. */
export type Route =
  | { page: 'dashboard' | 'preview' }
  | { page: 'projects' | 'characters' | 'assets'; projectId: string }
  | { page: 'production'; projectId: string; episodeId: string };

export function parseRoute(hash: string): Route {
  const [page = '', projectId = '', episodeId = ''] = hash.replace(/^#\/?/, '').split('/');
  switch (page) {
    case 'projects':
    case 'characters':
    case 'assets': return { page, projectId };
    case 'production': return { page, projectId, episodeId };
    case 'preview': return { page };
    default: return { page: 'dashboard' };
  }
}

export const projectHref = (projectId = '') => (projectId ? `#projects/${projectId}` : '#projects');
export const productionHref = (projectId = '', episodeId = '') =>
  ['#production', projectId, projectId && episodeId].filter(Boolean).join('/');
