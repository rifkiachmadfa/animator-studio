/** Picture choices for the visual style. The drawings are original and only illustrative. */
const STYLES: [value: string, label: string, art: React.ReactNode][] = [
  ['Flat: warna rata tanpa garis tepi', 'Flat', <><rect width="96" height="64" fill="#8ecae6" /><circle cx="72" cy="18" r="10" fill="#ffb703" /><path d="M0 64 30 30 60 64z" fill="#219ebc" /><path d="M34 64 66 36 96 64z" fill="#023047" /></>],
  ['Siluet tegas, gradasi gelap, cahaya terbatas', 'Siluet', <><rect width="96" height="64" fill="#1b1420" /><circle cx="48" cy="28" r="22" fill="#ffcf8a" /><path d="M40 64V34a8 8 0 0 1 16 0v30z" fill="#07050a" /></>],
  ['Kartun dengan garis tepi tebal dan warna cerah', 'Kartun', <><rect width="96" height="64" fill="#fff3b0" /><circle cx="48" cy="32" r="22" fill="#f4a261" stroke="#222" strokeWidth="4" /><path d="M40 26v4M56 26v4M38 40q10 9 20 0" fill="none" stroke="#222" strokeWidth="4" strokeLinecap="round" /></>],
  ['Buku cerita: lembut, pastel, bentuk membulat', 'Buku cerita', <><rect width="96" height="64" fill="#fde2e4" /><ellipse cx="30" cy="64" rx="44" ry="24" fill="#b7d8c3" /><ellipse cx="78" cy="66" rx="40" ry="30" fill="#9dc3b0" /><circle cx="68" cy="18" r="9" fill="#fff1c1" /></>],
];

export function StylePicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {STYLES.map(([style, label, art]) => (
        <button key={label} type="button" aria-pressed={value === style} onClick={() => onChange(style)}
          className="rounded border border-neutral-700 p-1 text-xs aria-pressed:border-accent">
          <svg viewBox="0 0 96 64" className="h-16 w-24 rounded" aria-hidden="true">{art}</svg>
          {label}
        </button>
      ))}
    </div>
  );
}
