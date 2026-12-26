import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fill, files, pixels, plane, screenshot, startBrowser } from './harness.js';

/** The repository's sample package, read as it is. */
const SAMPLE = fileURLToPath(new URL('../../../../cas-first-horror', import.meta.url));
const sample = Object.fromEntries(readdirSync(SAMPLE, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => {
    const path = join(e.parentPath, e.name);
    return [relative(SAMPLE, path), readFileSync(path).toString('base64')];
  }));
/** Half size of the 1080×1920 stage. */
const [W, H] = [540, 960];

let browser: Awaited<ReturnType<typeof startBrowser>>;
let page: Page;
beforeAll(async () => { browser = await startBrowser(); });
beforeEach(async () => {
  await page?.close();
  page = await browser.page();
  await page.setViewportSize({ width: W, height: H });
});
afterAll(async () => { await browser?.close(); });

/** window.player, with window.advance(ms) driving a manual clock unless realClock. */
async function start(packageFiles: Record<string, string>, { scale = 0.5, realClock = false } = {}) {
  await page.evaluate(async ({ packageFiles, scale, realClock }) => {
    const w = window as any;
    const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    w.pkg = await w.cas.loadPackage(new Map(Object.entries(packageFiles).map(([p, b]) => [p, bytes(b as string)])));
    let now = 0;
    let pending: (() => void)[] = [];
    w.advance = (ms: number) => { now += ms; const due = pending; pending = []; due.forEach((f) => f()); };
    const clock = { now: () => now, requestFrame: (f: () => void) => pending.push(f), cancelFrame: () => { pending = []; } };
    w.player = await w.cas.createPlayer(document.getElementById('host'), w.pkg, { scale, ...(realClock ? {} : { clock }) });
  }, { packageFiles, scale, realClock });
}

const run = <T>(script: string) => page.evaluate(script) as Promise<T>;
const visibleScenes = () => page.locator('[data-cas-scene]').evaluateAll((nodes) =>
  nodes.filter((n) => n.getClientRects().length > 0).map((n) => (n as HTMLElement).dataset['casScene']));

describe('scene switching', () => {
  const colors = () => files({ planes: [plane('p', [fill('f', 100, 200, 200, 400, '#ff0000')])] }, (d) => {
    d.manifest.scenes[1].transitionIn = { type: 'cut' };
    d.scenes[1].planes = [plane('p', [fill('g', 100, 200, 200, 400, '#0000ff')])];
  });
  const center = async () => (await pixels(page, [[100, 200]], 200, 400))[0];

  it('shows exactly one scene, forward, backward and during playback', async () => {
    await start(colors(), { scale: 1 });
    expect([await visibleScenes(), await center()]).toEqual([['scene-001'], [255, 0, 0]]);
    await run('player.seek(60)');
    expect([await visibleScenes(), await center()]).toEqual([['scene-002'], [0, 0, 255]]);
    await run('player.seek(59)');
    expect([await visibleScenes(), await center()]).toEqual([['scene-001'], [255, 0, 0]]);
    await run('player.play(); advance(100)');
    expect([await visibleScenes(), await center()]).toEqual([['scene-002'], [0, 0, 255]]);
    await run('player.stop()');
    expect(await visibleScenes()).toEqual(['scene-001']);
  });

  it('removes everything on destroy', async () => {
    await start(colors(), { scale: 1 });
    await run('player.destroy()');
    expect(await page.locator('#host > *').count()).toBe(0);
  });
});

describe('sample package cas-first-horror', () => {
  it('loads and reports what is not drawn', async () => {
    await start(sample);
    expect(await run('[player.getState().totalFrames, player.getState().duration, pkg.warnings.length, player.unsupported]'))
      .toEqual([450, 15, 0, ['captions']]);
  });

  it('gives the same pixels after seeking across scenes in any order', async () => {
    await start(sample);
    const frames = [60, 149, 150, 299, 300, 420];
    const first = new Map<number, Buffer>();
    for (const frame of frames) {
      await run(`player.seek(${frame})`);
      first.set(frame, await screenshot(page, W, H));
    }
    for (const frame of [300, 60, 420, 149, 299, 150, 60]) {
      await run(`player.seek(${frame})`);
      expect((await screenshot(page, W, H)).equals(first.get(frame)!), `frame ${frame}`).toBe(true);
    }
    // 149 and 150 are the two sides of a cut between matching shots; all others differ.
    expect(first.get(149)!.equals(first.get(150)!)).toBe(true);
    expect(new Set([...first.values()].map((b) => b.toString('base64'))).size).toBe(frames.length - 1);
  });

  it('starts and ends black because of its fades', async () => {
    await start(sample);
    const points: [number, number][] = [[270, 480], [100, 800]];
    expect(await pixels(page, points, W, H)).toEqual([[0, 0, 0], [0, 0, 0]]);
    await run('player.seek(449)');
    expect(await pixels(page, points, W, H)).toEqual([[0, 0, 0], [0, 0, 0]]);
  });

  it('plays with the real browser clock, pauses and resumes', async () => {
    await start(sample, { realClock: true });
    await run('player.play()');
    await page.waitForFunction('player.getState().frame >= 6');
    await run('player.pause()');
    const paused = await run<number>('player.getState().frame');
    await page.waitForTimeout(300);
    expect(await run('player.getState().frame')).toBe(paused);
    // Resume near the end of scene 1: playback crosses the cut on its own.
    await run('player.seek(147); player.play()');
    await page.waitForFunction('player.getState().sceneId === "scene-002"');
    expect(await visibleScenes()).toEqual(['scene-002']);
  });
});
