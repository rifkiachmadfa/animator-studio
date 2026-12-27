/**
 * Golden frames for captions (TEST_PLAN V6). Text rasterization differs between platforms,
 * so the images belong to one environment: linux x64 with the pinned Playwright Chromium.
 * Elsewhere these tests are reported as skipped. Rewrite them only for an intended change:
 *   UPDATE_GOLDEN=1 pnpm test:browser golden
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fill, files, mount, plane, sampleFiles, screenshot, show, startBrowser } from './harness.js';

const directory = fileURLToPath(new URL(`../golden/${process.platform}-${process.arch}/`, import.meta.url));
const update = process.env['UPDATE_GOLDEN'] === '1';
const font = readFileSync(new URL('../../../../cas-first-horror/fonts/oswald-latin-600-normal.woff2', import.meta.url));

let browser: Awaited<ReturnType<typeof startBrowser>>;
let page: Page;
beforeAll(async () => {
  browser = await startBrowser();
  page = await browser.page();
  await page.setViewportSize({ width: 540, height: 960 });
});
afterAll(async () => { await browser?.close(); });

/** Number of pixels that differ by more than 2 in any channel. */
const differences = (a: Buffer, b: Buffer) => page.evaluate(async (images) => {
  const [first, second] = await Promise.all(images.map(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: image.width, height: image.height });
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  }));
  if (first!.width !== second!.width || first!.height !== second!.height) return Infinity;
  let count = 0;
  for (let i = 0; i < first!.data.length; i += 4) {
    if ([0, 1, 2].some((c) => Math.abs(first!.data[i + c]! - second!.data[i + c]!) > 2)) count++;
  }
  return count;
}, [a.toString('base64'), b.toString('base64')]);

async function matches(name: string, actual: Buffer): Promise<void> {
  const path = `${directory}${name}.png`;
  if (update) {
    mkdirSync(directory, { recursive: true });
    writeFileSync(path, actual);
    return;
  }
  expect(existsSync(path), `missing golden ${name}.png`).toBe(true);
  expect(await differences(actual, readFileSync(path)), `${name} differs from its golden`).toBe(0);
}

/** Latin, diacritics, several lines, outline and no outline, at several sizes, over content. */
function typography(): Record<string, string> {
  const caption = (id: string, text: string, fontSize: number, y: number, extra: object = {}) =>
    ({ id, startFrame: 0, durationFrames: 60, text, fontAssetId: 'font-a', fontSize, color: '#F4EFE6', y, ...extra });
  const built = files({ background: '#203040', planes: [plane('p', [fill('f', 100, 200, 160, 180, '#884422')])] }, (d) => {
    d.media['fonts/a.woff2'] = '';
    d.assetIndex.assets.push({ id: 'font-a', type: 'font', path: 'fonts/a.woff2', bytes: 0, sha256: '' });
    d.scenes[0].captions = [
      caption('small', 'Latin 0123 small', 12, 8),
      caption('marks', 'Éçà ñüõ Åß\nÆØ œ “—”…', 24, 40, { outlineColor: '#0B0810' }),
      caption('lines', 'Baris satu\nbaris dua\n\nbaris empat', 20, 130),
      caption('big', 'gAjy', 64, 270, { outlineColor: '#C00000' }),
      caption('alpha', 'transparan', 28, 355, { color: '#FFFFFF80' }),
    ];
  });
  const assets = JSON.parse(Buffer.from(built['assets.json']!, 'base64').toString());
  Object.assign(assets.assets.find((a: any) => a.id === 'font-a'), { bytes: font.length, sha256: createHash('sha256').update(font).digest('hex') });
  return { ...built, 'assets.json': Buffer.from(JSON.stringify(assets)).toString('base64'), 'fonts/a.woff2': font.toString('base64') };
}

describe.skipIf(!update && !existsSync(directory))('golden frames (V6)', () => {
  it('typography', async () => {
    await mount(page, typography());
    await matches('captions-typography', await screenshot(page));
  });

  it.each<[string, number]>([
    ['scene-001', 60], ['scene-002', 70], ['scene-003', 40], ['scene-003', 100],
  ])('sample package %s frame %s', async (sceneId, frame) => {
    await mount(page, sampleFiles(), { sceneId, scale: 0.5 });
    await show(page, frame);
    await matches(`sample-${sceneId}-${String(frame).padStart(3, '0')}`, await screenshot(page, 540, 960));
  });
});
