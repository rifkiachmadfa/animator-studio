/** One imported package: differences from the library, preview, then render. */
import { useState } from 'react';
import type { Job, PackageRecord } from '../production/api.js';
import { ReviewAndRender } from '../renders/ReviewAndRender.js';
import { Button, ErrorNotice } from '../ui/index.js';
import { CopyButton } from './CopyButton.js';
import { PackagePreview } from './PackagePreview.js';
import type { CheckState } from './useChecks.js';

export const differences = (check: CheckState | undefined) =>
  (check && 'findings' in check ? check.findings.filter((f) => f.level === 'diff') : []);

export function PackageCard({ record, check, outdated, rendered }: {
  record: PackageRecord; check: CheckState | undefined; outdated: boolean; rendered: (job: Job) => void;
}) {
  const [open, setOpen] = useState<'' | 'preview' | 'render'>('');
  const [accepted, setAccepted] = useState(false);
  const diffs = differences(check);
  const checked = !!check && 'findings' in check;
  const allowed = checked && (diffs.length === 0 || accepted);
  const notes = checked ? check.findings.filter((f) => f.level === 'info') : [];

  return (
    <li className="space-y-2 py-3 text-sm">
      <p>
        <strong>{checked ? check.ratio ?? 'rasio tidak dikenal' : '…'}</strong>{' '}{record.title} v{record.packageVersion}{' '}
        <span className="text-neutral-500">{record.packageId}, {(record.totalFrames / record.fps).toFixed(1)} detik</span>
      </p>
      {outdated && <p className="text-neutral-500">Ada versi yang lebih baru.</p>}
      {!check && <p role="status" className="text-neutral-400">Memeriksa aset…</p>}
      {check && 'error' in check && <ErrorNotice message={`Pemeriksaan gagal: ${check.error}`} />}
      {checked && diffs.length === 0 && <p className="text-emerald-400">Karakter, aset, dan narasi cocok dengan CAS.</p>}
      {diffs.length > 0 && (
        <div className="space-y-2 rounded border border-amber-700 p-2">
          <p className="font-medium text-amber-400">{diffs.length} perbedaan dengan library</p>
          <ul className="list-disc pl-5">{diffs.map((f, i) => <li key={i}>{f.subject}: {f.message}</li>)}</ul>
          <CopyButton text={[`CAS menemukan perbedaan pada paket ${record.packageId}. Perbaiki dan kirim ulang dengan packageVersion ${record.packageVersion + 1}:`,
            ...diffs.map((f) => `- ${f.code} ${f.subject}: ${f.message}`)].join('\n')} />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            Saya sudah membaca perbedaannya, tetap boleh dirender
          </label>
        </div>
      )}
      {notes.length > 0 && <ul className="text-neutral-400">{notes.map((f, i) => <li key={i}>{f.subject}: {f.message}</li>)}</ul>}
      {record.warnings.length > 0 && (
        <details className="text-amber-400">
          <summary className="cursor-pointer">{record.warnings.length} peringatan paket</summary>
          <ul className="list-disc pl-5">{record.warnings.map((w, i) => <li key={i}>{w.code} {w.file}: {w.message}</li>)}</ul>
        </details>
      )}
      <div className="flex gap-2">
        <Button aria-expanded={open === 'preview'} onClick={() => setOpen(open === 'preview' ? '' : 'preview')}>
          {open === 'preview' ? 'Tutup preview' : 'Preview'}
        </Button>
        <Button primary disabled={!allowed} aria-expanded={open === 'render' && allowed} onClick={() => setOpen(open === 'render' ? '' : 'render')}>Render</Button>
      </div>
      {open === 'preview' && <PackagePreview recordId={record.id} />}
      {open === 'render' && allowed && <ReviewAndRender recordId={record.id} created={(job) => { setOpen(''); rendered(job); }} />}
    </li>
  );
}
