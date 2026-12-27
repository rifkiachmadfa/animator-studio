/** Screens are chosen by the URL hash, so they survive a reload and need no router. */
export type Route =
  | { page: 'dashboard' | 'characters' | 'assets' | 'preview' }
  | { page: 'projects'; projectId: string }
  | { page: 'production'; projectId: string; episodeId: string };

export function parseRoute(hash: string): Route {
  const [page = '', projectId = '', episodeId = ''] = hash.replace(/^#\/?/, '').split('/');
  switch (page) {
    case 'projects': return { page, projectId };
    case 'production': return { page, projectId, episodeId };
    case 'characters':
    case 'assets':
    case 'preview': return { page };
    default: return { page: 'dashboard' };
  }
}

export const projectHref = (projectId = '') => (projectId ? `#projects/${projectId}` : '#projects');
export const productionHref = (projectId = '', episodeId = '') =>
  ['#production', projectId, projectId && episodeId].filter(Boolean).join('/');
