import { useState, type FormEvent } from 'react';
import { post, type Project } from '../production/api.js';
import { projectHref } from '../shell/routes.js';
import { Button, ErrorNotice, fieldClass } from '../ui/index.js';

export function CreateProjectForm({ onCreated }: { onCreated?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (!name) return;
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      const created = await post<Project>('/projects', { name });
      form.reset();
      onCreated?.();
      location.hash = projectHref(created.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => void submit(e)}>
        <input name="name" aria-label="Project name" placeholder="Project name" maxLength={200} required className={fieldClass} />
        <Button type="submit" primary disabled={busy}>Create project</Button>
      </form>
      <ErrorNotice message={error} />
    </div>
  );
}
