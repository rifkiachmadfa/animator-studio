/** The step before a job exists: what will be rendered, then the button that queues it. */
import { useState } from 'react';
import { post, type Job } from '../production/api.js';
import { Button, ErrorNotice, Loading } from '../ui/index.js';
import { useSnapshot } from './snapshot.js';
import { SnapshotView } from './SnapshotView.js';

export function ReviewAndRender({ recordId, created }: { recordId: string; created(job: Job): void }) {
  const { snapshot, error, reload } = useSnapshot(recordId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  async function create() {
    setBusy(true);
    setFailed('');
    try {
      created(await post<Job>('/renders', { packageRecordId: recordId }));
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded border border-line p-3">
      <ErrorNotice message={error && `The stored package cannot be read, so it cannot be rendered.\n${error}`} onRetry={reload} />
      {!snapshot && !error && <Loading />}
      {snapshot && <SnapshotView snapshot={snapshot} />}
      <ErrorNotice message={failed} />
      <Button primary disabled={!snapshot || busy} onClick={() => void create()}>{busy ? 'Creating…' : 'Create render job'}</Button>
    </div>
  );
}
