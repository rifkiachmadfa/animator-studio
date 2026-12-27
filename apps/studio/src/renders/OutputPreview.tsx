/** A completed video, shown only after the API confirms that the file is there. */
import { useEffect, useState } from 'react';
import { outputSize, outputUrl } from '../production/api.js';
import { ErrorNotice, linkClass, Loading } from '../ui/index.js';

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function OutputPreview({ jobId }: { jobId: string }) {
  const [size, setSize] = useState<number>();
  const [error, setError] = useState('');
  const [meta, setMeta] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    setSize(undefined);
    setError('');
    setMeta('');
    outputSize(jobId, abort.signal).then(
      (n) => !abort.signal.aborted && setSize(n),
      (e: Error) => !abort.signal.aborted && setError(e.message),
    );
    return () => abort.abort();
  }, [jobId, attempt]);

  return (
    <div className="space-y-2 text-sm">
      <ErrorNotice message={error} onRetry={() => setAttempt((n) => n + 1)} />
      {size === undefined && !error && <Loading />}
      {size !== undefined && (
        <>
          <video controls preload="metadata" src={outputUrl(jobId)} className="max-h-96 w-full bg-black"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setMeta(`${v.videoWidth} × ${v.videoHeight}, ${v.duration.toFixed(2)} s (as read by this browser)`);
            }}
            onError={() => setError('This browser cannot play the file. It may be damaged; download it to check, or render the snapshot again.')} />
          <p className="text-neutral-400">cas-{jobId}.mp4, {sizeText(size)}{meta && `, ${meta}`}</p>
          <p className="break-all text-neutral-500">Stored in the CAS data folder under projects/…/renders/{jobId}/video.mp4.</p>
          <a href={outputUrl(jobId)} download={`cas-${jobId}.mp4`} className={linkClass}>Download MP4</a>
        </>
      )}
    </div>
  );
}
