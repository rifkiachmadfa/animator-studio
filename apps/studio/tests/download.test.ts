import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadContext } from '../src/episode/download.js';

afterEach(() => vi.unstubAllGlobals());

function stub(status: number, body: unknown) {
  const link = { href: '', download: 'unset', click: vi.fn() };
  const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('document', { createElement: () => link });
  return { link, fetch };
}

describe('episode context download', () => {
  it('lets the browser fetch the ZIP', async () => {
    const { link, fetch } = stub(200, { prompt: 'p' });
    await downloadContext('e1');
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['/v1/episodes/e1/prompt']);
    expect(link).toMatchObject({ href: '/v1/episodes/e1/context', download: '' });
    expect(link.click).toHaveBeenCalledOnce();
  });

  it('shows the refusal and starts no download', async () => {
    const { link } = stub(422, { error: { code: 'EPISODE_INCOMPLETE', message: 'Lengkapi dulu: audio.' } });
    await expect(downloadContext('e1')).rejects.toThrow('Lengkapi dulu: audio.');
    expect(link.click).not.toHaveBeenCalled();
  });
});
