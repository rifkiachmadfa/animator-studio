/** Drives the built app, and the dev server once, in headless Chromium. */
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { build, createServer, preview, type PreviewServer } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
let server: PreviewServer;
let url: string;
let browser: Browser;
let page: Page;
let errors: string[];

beforeAll(async () => {
  await build({ root, logLevel: 'error' });
  server = await preview({ root, logLevel: 'error', preview: { port: 0, host: '127.0.0.1' } });
  url = server.resolvedUrls!.local[0]!;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});
beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});
afterEach(async () => { await page.close(); });

const button = (name: string) => page.getByRole('button', { name, exact: true });
const text = (id: string) => page.getByTestId(id).innerText();
const slider = () => page.getByRole('slider', { name: 'Frame' });
const stage = () => page.getByTestId('stage').screenshot();
const visibleScenes = () => page.locator('[data-cas-scene]').evaluateAll((nodes) =>
  nodes.filter((n) => n.getClientRects().length > 0).map((n) => (n as HTMLElement).dataset['casScene']));
const frame = async () => Number((await text('frame')).split(' / ')[0]);

async function open(at = url) {
  await page.goto(`${at}#preview`);
  await button('Play').waitFor();
}

describe('preview of the sample package', () => {
  it('shows the package and its facts, with one player', async () => {
    await open();
    expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe('Kamar 307');
    expect(await text('sound')).toBe('on');
    expect([await text('frame'), await text('scene-frame'), await text('fps'), await text('duration'), await text('status')])
      .toEqual(['0 / 449', '0 / 149', '30', '450 frames, 15.00 s', 'stopped']);
    expect(await text('time')).toBe('0:00.00 / 0:15.00');
    // StrictMode runs the mount effect twice; only one stage per scene may remain.
    expect(await page.locator('[data-cas-scene]').count()).toBe(3);
    expect(errors).toEqual([]);
  });

  it('plays, pauses, resumes and stops', async () => {
    await open();
    await button('Play').click();
    await page.waitForFunction(() => Number(document.querySelector('[data-testid="frame"]')!.textContent!.split(' / ')[0]) >= 5);
    await button('Pause').click();
    const paused = await frame();
    await page.waitForTimeout(300);
    expect([await frame(), await text('status')]).toEqual([paused, 'paused']);
    await button('Play').click();
    await page.waitForFunction((from) => Number(document.querySelector('[data-testid="frame"]')!.textContent!.split(' / ')[0]) > from, paused);
    await button('Stop').click();
    expect([await frame(), await text('status')]).toEqual([0, 'stopped']);
    expect(errors).toEqual([]);
  });

  it('scrubs to any frame and draws the same picture again', async () => {
    await open();
    await slider().fill('345');
    expect([await frame(), await text('scene-frame'), await visibleScenes()]).toEqual([345, '45 / 149', ['scene-003']]);
    const first = await stage();
    await slider().fill('60');
    expect((await stage()).equals(first)).toBe(false);
    await slider().fill('345');
    expect((await stage()).equals(first)).toBe(true);
    await slider().press('ArrowRight');
    expect(await frame()).toBe(346);
  });

  it('shows the caption of the shown frame while scrubbing, playing, pausing and changing scene', async () => {
    await open();
    const captions = () => page.locator('[data-caption]').evaluateAll((nodes) =>
      nodes.filter((n) => n.getClientRects().length > 0).map((n) => n.getAttribute('data-caption')));
    for (const [at, expected] of [[19, []], [20, ['cap-1']], [144, ['cap-1']], [145, []], [230, ['cap-2']], [340, ['cap-3']], [420, ['cap-4']]] as const) {
      await slider().fill(String(at));
      expect(await captions(), `frame ${at}`).toEqual([...expected]);
    }
    // A scene change shows that scene's first frame, which has no caption.
    await page.getByLabel('Scene', { exact: true }).selectOption('scene-001');
    expect(await captions()).toEqual([]);
    await slider().fill('15');
    await button('Play').click();
    await page.waitForFunction(() => Number(document.querySelector('[data-testid="frame"]')!.textContent!.split(' / ')[0]) >= 25);
    await button('Pause').click();
    expect(await captions()).toEqual(['cap-1']);
    expect(errors).toEqual([]);
  });

  it('switches scenes with the selector and follows playback across a cut', async () => {
    await open();
    const selector = page.getByLabel('Scene', { exact: true });
    await selector.selectOption('scene-002');
    expect([await frame(), await visibleScenes()]).toEqual([150, ['scene-002']]);
    await slider().fill('297');
    await button('Play').click();
    await page.waitForFunction(() => document.querySelector('select')!.value === 'scene-003');
    expect(await visibleScenes()).toEqual(['scene-003']);
  });

  it('sounds one source while playing and none otherwise, through every control', async () => {
    // Counts the sources that are sounding in the real Web Audio implementation.
    await page.addInitScript(() => {
      const live = new Set<AudioBufferSourceNode>();
      Object.assign(window, { live });
      const { start, stop } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (...args) { live.add(this); return start.apply(this, args); };
      AudioBufferSourceNode.prototype.stop = function (...args) { live.delete(this); return stop.apply(this, args); };
    });
    await open();
    const sounding = () => page.evaluate(() => (window as unknown as { live: Set<unknown> }).live.size);
    const check = async (status: string) => expect([await text('status'), await sounding()]).toEqual([status, status === 'playing' ? 1 : 0]);
    await check('stopped');
    for (let i = 0; i < 3; i++) {
      await button('Play').click();
      await check('playing');
      await button('Pause').click();
      await check('paused');
      await button('Play').click();
      await slider().fill(String(30 + i * 140));
      await check('playing');
      await page.getByLabel('Scene', { exact: true }).selectOption('scene-002');
      await check('playing');
      await button('Restart').click();
      await check('playing');
      expect(await frame()).toBeLessThan(60);
      await button('Stop').click();
      await check('stopped');
    }
    expect(errors).toEqual([]);
  });

  it('stays usable and says so when the browser has no Web Audio', async () => {
    await page.addInitScript(() => { Object.assign(window, { AudioContext: undefined }); });
    await open();
    expect(await text('sound')).toBe('silent');
    expect(await page.getByText('The preview is silent').count()).toBe(1);
    await button('Play').click();
    await page.waitForFunction(() => Number(document.querySelector('[data-testid="frame"]')!.textContent!.split(' / ')[0]) >= 5);
  });

  it('fits the stage to the window at 9:16', async () => {
    await open();
    for (const size of [{ width: 900, height: 1000 }, { width: 390, height: 800 }]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(100);
      const box = (await page.getByTestId('stage').boundingBox())!;
      expect(box.width / box.height).toBeCloseTo(9 / 16, 2);
      expect(box.width).toBeLessThanOrEqual(size.width);
      expect(box.height).toBeGreaterThan(200);
      const scene = (await page.locator('[data-cas-scene="scene-001"]').boundingBox())!;
      expect(scene.width).toBeCloseTo(box.width, 0);
      expect(scene.height).toBeCloseTo(box.height, 0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  it('reports a package that fails validation', async () => {
    await page.route(/torso.*\.svg/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg/>' }));
    await page.goto(`${url}#preview`);
    const alert = await page.getByRole('alert').innerText();
    expect(alert).toContain('ASSET_SIZE_MISMATCH');
    expect(await button('Play').count()).toBe(0);
  });
});

describe('dev server', () => {
  it('serves the package files unchanged', async () => {
    const dev = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
    await dev.listen();
    try {
      await open(dev.resolvedUrls!.local[0]!);
      await slider().fill('200');
      expect(await visibleScenes()).toEqual(['scene-002']);
      expect(await page.locator('[data-caption="cap-2"]').evaluate((n) => n.getClientRects().length)).toBe(1);
      expect(errors).toEqual([]);
    } finally {
      await dev.close();
    }
  }, 90_000);
});
