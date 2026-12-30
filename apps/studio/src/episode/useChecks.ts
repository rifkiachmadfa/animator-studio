/** The library comparison of each package, asked again after the episode changes. */
import { useEffect, useState } from 'react';
import { request, type PackageCheck } from '../production/api.js';

export type CheckState = PackageCheck | { error: string };

export function useChecks(recordIds: readonly string[], revision: string): Record<string, CheckState | undefined> {
  const key = `${revision}|${recordIds.join(',')}`;
  const [state, setState] = useState<{ key: string; checks: Record<string, CheckState> }>({ key: '', checks: {} });
  useEffect(() => {
    let stale = false;
    const put = (id: string, value: CheckState) => {
      if (!stale) setState((old) => ({ key, checks: { ...(old.key === key ? old.checks : {}), [id]: value } }));
    };
    for (const id of recordIds) {
      request<PackageCheck>(`/packages/${id}/check`).then((r) => put(id, r), (e: Error) => put(id, { error: e.message }));
    }
    return () => void (stale = true);
    // The key holds both inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // An answer for an earlier state must not allow a render.
  return state.key === key ? state.checks : {};
}
