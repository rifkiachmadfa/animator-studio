/** Click-to-pick answers. The value stays plain text, joined with "; ", so it can still be typed. */
import { CHOICES } from './options.js';

const split = (value: string) => value.split(';').map((v) => v.trim()).filter(Boolean);

export function Chips({ name, value, onChange }: { name: string; value: string; onChange: (value: string) => void }) {
  const choice = CHOICES[name];
  if (!choice) return null;
  const picked = split(value);
  const toggle = (option: string) => {
    if (picked.includes(option)) onChange(picked.filter((p) => p !== option).join('; '));
    else onChange(choice.single ? option : [...picked, option].join('; '));
  };
  return (
    <div className="flex flex-wrap gap-1">
      {choice.options.map((option) => (
        <button key={option} type="button" aria-pressed={picked.includes(option)} onClick={() => toggle(option)}
          className="rounded-full border border-neutral-700 px-2 py-0.5 text-xs aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-black">
          {option}
        </button>
      ))}
    </div>
  );
}
