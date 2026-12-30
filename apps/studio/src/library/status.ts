/** Approval badges of the library pages. */
import { useEffect, useState } from 'react';
import { request } from '../production/api.js';

export interface ArtStatus { characters: Record<string, number>; assets: Record<string, string> }

export function useArtStatus(): ArtStatus | undefined {
  const [status, setStatus] = useState<ArtStatus>();
  useEffect(() => {
    let stale = false;
    // Only a badge: the page works without it.
    request<ArtStatus>('/art/status').then((s) => !stale && setStatus(s), () => {});
    return () => void (stale = true);
  }, []);
  return status;
}
