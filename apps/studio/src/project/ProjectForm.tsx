/** New project, or editing its name, ratio and series bible. */
import { useEffect, useState, type FormEvent } from 'react';
import type { ArtDocument } from './types.js';
import { post, request, send, type Project } from '../production/api.js';
import { projectHref } from '../shell/routes.js';
import { Button, ErrorNotice, fieldClass, linkClass, Loading, Page, Panel } from '../ui/index.js';
import { Chips } from './Chips.js';
import { DEFAULT_PALETTE, HORROR_PRESET, loadBible, saveBible } from './bible.js';
import { EXAMPLE } from './example.js';
import { CARDS, GROUPS, MAX_CARDS, readCard, writeCard, type Card } from './fields.js';
import { StylePicker } from './StylePicker.js';

interface Initial { project?: Project; bible?: ArtDocument }

function Fields({ initial }: { initial: Initial }) {
  const [name, setName] = useState(initial.project?.name ?? '');
  const [ratio, setRatio] = useState<Project['ratio']>(initial.project?.ratio ?? '9:16');
  const [answers, setAnswers] = useState<Record<string, string>>(initial.bible?.content.sections ?? {});
  const [palette, setPalette] = useState(initial.bible?.content.palette.length ? initial.bible.content.palette : DEFAULT_PALETTE);
  const [cards, setCards] = useState<Card[][]>(() => CARDS.map(({ prefix, fields }) =>
    Array.from({ length: MAX_CARDS }, (_, i) => initial.bible?.content.sections[`${prefix}${i + 1}`] ?? '')
      .filter(Boolean).map((text) => readCard(text, fields))));
  const setGroup = (group: number, list: Card[]) => setCards((all) => all.map((c, i) => (i === group ? list : c)));
  const setCard = (group: number, index: number, field: string, value: string) =>
    setCards((all) => all.map((list, g) => (g === group ? list.map((c, i) => (i === index ? { ...c, [field]: value } : c)) : list)));
  function fillExample() {
    const filled = Object.values(answers).some((v) => v.trim()) || cards.some((list) => list.length > 0);
    if (filled && !window.confirm('Isian yang ada akan ditimpa contoh. Lanjutkan?')) return;
    setName((n) => n || EXAMPLE.name);
    setAnswers(EXAMPLE.answers);
    setCards([EXAMPLE.characters, EXAMPLE.locations]);
    setPalette(EXAMPLE.palette);
  }
  // Set once the project exists, so that retrying a failed save does not create a second one.
  const [saved, setSaved] = useState(initial.project);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const answer = (key: string, value: string) => setAnswers((a) => ({ ...a, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const input = { name: name.trim(), ratio };
      const project = saved
        ? await send<Project>('PATCH', `/projects/${saved.id}`, input)
        : await post<Project>('/projects', input);
      setSaved(project);
      const sections = Object.fromEntries([
        ...GROUPS.flatMap(([, fields]) => fields.map(([key]) => [key, answers[key] ?? ''])),
        // Every slot is written, so that a removed card does not stay behind.
        ...CARDS.flatMap(({ prefix, fields }, g) => Array.from({ length: MAX_CARDS },
          (_, i) => [`${prefix}${i + 1}`, writeCard(cards[g]![i] ?? {}, fields)])),
      ]);
      await saveBible(project.id, await loadBible(project.id), sections, palette);
      location.hash = initial.project ? projectHref(project.id) : `#projects/${project.id}/assets`;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={(e) => void submit(e)}>
      <Panel title="Proyek">
        <label className="block space-y-1 text-sm"><span>Nama series</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} className={`${fieldClass} w-full`} /></label>
        <label className="flex items-center gap-2 text-sm">Rasio
          <select value={ratio} onChange={(e) => setRatio(e.target.value as Project['ratio'])} className={fieldClass}>
            <option value="9:16">9:16 (tegak)</option>
            <option value="16:9">16:9 (lebar)</option>
            <option value="both">Keduanya</option>
          </select></label>
      </Panel>
      <div className="flex flex-wrap gap-2">
        <Button onClick={fillExample}>Isi dengan contoh “Suara Mama”</Button>
        <Button onClick={() => setAnswers((a) => ({ ...a, ...HORROR_PRESET }))}>Preset horor</Button>
      </div>
      {GROUPS.map(([title, fields]) => (
        <Panel key={title} title={title}>
          {fields.map(([key, label, hint]) => (
            <div key={key} className="space-y-1 text-sm">
              <label htmlFor={`bible-${key}`} className="block">{label}</label>
              {key === 'visualStyle' && <StylePicker value={answers[key] ?? ''} onChange={(v) => answer(key, v)} />}
              <Chips name={key} value={answers[key] ?? ''} onChange={(v) => answer(key, v)} />
              <textarea id={`bible-${key}`} value={answers[key] ?? ''} onChange={(e) => answer(key, e.target.value)}
                placeholder={hint} rows={key === 'sampleNarration' ? 14 : key === 'story' ? 4 : 2} maxLength={4000} className={`${fieldClass} w-full`} />
            </div>
          ))}
        </Panel>
      ))}
      {CARDS.map(({ prefix, title, fields }, g) => (
        <Panel key={prefix} title={title}>
          {cards[g]!.map((card, i) => (
            <fieldset key={i} className="grid gap-2 rounded border border-line p-3 text-sm md:grid-cols-2">
              <legend className="px-1">{title} {i + 1}</legend>
              {fields.map((field) => (
                <div key={field} className="space-y-1">
                  <label htmlFor={`${prefix}-${i}-${field}`} className="block">{field}</label>
                  <Chips name={field} value={card[field] ?? ''} onChange={(v) => setCard(g, i, field, v)} />
                  <input id={`${prefix}-${i}-${field}`} value={card[field] ?? ''} maxLength={400} className={`${fieldClass} w-full`}
                    placeholder="Atau tulis sendiri" onChange={(e) => setCard(g, i, field, e.target.value)} />
                </div>
              ))}
              <Button onClick={() => setGroup(g, cards[g]!.filter((_, j) => j !== i))}>Hapus {title.toLowerCase()}</Button>
            </fieldset>
          ))}
          <Button disabled={cards[g]!.length >= MAX_CARDS} onClick={() => setGroup(g, [...cards[g]!, {}])}>Tambah {title.toLowerCase()}</Button>
        </Panel>
      ))}
      <Panel title="Warna">
        <fieldset className="flex flex-wrap items-center gap-2 text-sm">
          <legend className="pb-1">Warna utama?</legend>
          {palette.map((color, i) => (
            <input key={i} type="color" aria-label={`Warna ${i + 1}`} value={color.slice(0, 7)}
              onChange={(e) => setPalette(palette.map((c, j) => (j === i ? e.target.value : c)))} />
          ))}
          <Button disabled={palette.length >= 8} onClick={() => setPalette([...palette, '#888888'])}>Tambah warna</Button>
          <Button disabled={palette.length <= 1} onClick={() => setPalette(palette.slice(0, -1))}>Kurangi</Button>
        </fieldset>
      </Panel>
      <ErrorNotice message={error} />
      <Button type="submit" primary disabled={busy}>{initial.project ? 'Simpan' : 'Buat proyek dan lanjut ke aset'}</Button>
    </form>
  );
}

export function ProjectForm({ projectId }: { projectId?: string }) {
  const [initial, setInitial] = useState<Initial | undefined>(projectId ? undefined : {});
  const [error, setError] = useState('');
  useEffect(() => {
    if (!projectId) return;
    Promise.all([request<Project>(`/projects/${projectId}`), loadBible(projectId)])
      .then(([project, bible]) => setInitial({ project, bible }), (e: Error) => setError(e.message));
  }, [projectId]);
  return (
    <Page title={projectId ? 'Series bible' : 'Proyek baru'} actions={<a href={projectHref(projectId)} className={`text-sm ${linkClass}`}>Kembali</a>}>
      <ErrorNotice message={error} />
      {initial ? <Fields initial={initial} /> : !error && <Loading />}
    </Page>
  );
}
