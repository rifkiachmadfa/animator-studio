/** Chromium with the runtime and one package, cut off from the network. */
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import type { RenderPage } from './page.js';

const ORIGIN = 'https://cas.render';

export async function openRenderer(files: ReadonlyMap<string, Uint8Array>) {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('./page.js', import.meta.url))],
    bundle: true, format: 'iife', platform: 'browser', write: false,
  });
  const script = bundle.outputFiles[0]!.text;

  // The flags of the Phase 2 harness: partial raster made pixels depend on seek history.
  // Signals belong to the API, which stops the worker itself.
  const browser = await chromium.launch({
    args: ['--force-color-profile=srgb', '--disable-gpu', '--disable-partial-raster'],
    handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
  });
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1, serviceWorkers: 'block' });
    const page = await context.newPage();
    // Every request is answered from memory or refused.
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0">' });
      const body = url.pathname.startsWith('/package/') ? files.get(url.pathname.slice('/package/'.length)) : undefined;
      return body ? route.fulfill({ contentType: 'application/octet-stream', body: Buffer.from(body) }) : route.abort();
    });
    await page.goto(`${ORIGIN}/`);
    await page.addScriptTag({ content: script });

    const info = await page.evaluate(
      (paths) => (globalThis as unknown as { casRender: RenderPage }).casRender.load(paths),
      [...files.keys()],
    );
    await page.setViewportSize({ width: info.width, height: info.height });

    return {
      ...info,
      chromium: browser.version(),
      async frame(n: number): Promise<Buffer> {
        await page.evaluate((f) => (globalThis as unknown as { casRender: RenderPage }).casRender.draw(f), n);
        return page.screenshot({ type: 'png' });
      },
      close: () => browser.close(),
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}
