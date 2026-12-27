/** Small form fields that commit on Enter or blur, so typing does not rebuild the preview. */
import type { ReactNode } from 'react';
import { fieldClass } from '../ui/index.js';

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-sm">
    <span className="text-neutral-400">{label}</span>
    {children}
  </label>
);

export function NumberField({ label, value, min, max, step = 1, commit }: {
  label: string; value: number; min: number; max: number; step?: number; commit(value: number): void;
}) {
  return (
    <Field label={label}>
      <input key={value} type="number" defaultValue={value} min={min} max={max} step={step} className={fieldClass}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        onBlur={(e) => {
          const next = Number(e.target.value);
          if (e.target.value === '' || !Number.isFinite(next)) e.target.value = String(value);
          else {
            const clamped = Math.min(max, Math.max(min, next));
            e.target.value = String(clamped);
            if (clamped !== value) commit(clamped);
          }
        }} />
    </Field>
  );
}

export function TextField({ label, value, maxLength, multiline, placeholder, commit }: {
  label: string; value: string; maxLength: number; multiline?: boolean; placeholder?: string; commit(value: string): void;
}) {
  const props = {
    defaultValue: value, maxLength, placeholder, className: `${fieldClass} w-full`,
    onBlur: (e: { target: { value: string } }) => { if (e.target.value !== value) commit(e.target.value); },
  };
  return (
    <Field label={label}>
      {multiline ? <textarea key={value} rows={3} {...props} />
        : <input key={value} {...props} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}
    </Field>
  );
}
