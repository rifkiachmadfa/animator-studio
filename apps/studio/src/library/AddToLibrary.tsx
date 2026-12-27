import { useState } from 'react';
import { post } from '../production/api.js';
import { Button, ErrorNotice } from '../ui/index.js';

export function AddToLibrary({ path, body }: { path: string; body: unknown }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');
  return (
    <div className="space-y-2">
      <Button disabled={state !== 'idle'} onClick={() => {
        setState('busy');
        setError('');
        post(path, body).then(() => setState('done'), (e: Error) => { setState('idle'); setError(e.message); });
      }}>{state === 'done' ? 'In library' : 'Add to library'}</Button>
      <ErrorNotice message={error} />
    </div>
  );
}
