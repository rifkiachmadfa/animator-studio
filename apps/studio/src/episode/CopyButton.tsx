import { useState } from 'react';
import { Button } from '../ui/index.js';

export function CopyButton({ text, label = 'Salin untuk Claude' }: { text: string; label?: string }) {
  const [state, setState] = useState('');
  return (
    <Button onClick={() => {
      navigator.clipboard.writeText(text).then(() => setState('Tersalin'), () => setState('Gagal menyalin'));
    }}>{state || label}</Button>
  );
}
