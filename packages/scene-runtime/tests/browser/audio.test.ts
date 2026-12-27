/** Preview sound in headless Chromium with a real AudioContext (TEST_PLAN B1-B4). */
import type { Page } from 'playwright';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sampleFiles, startBrowser } from './harness.js';

let browser: Awaited<ReturnType<typeof startBrowser>>;
let page: Page;
beforeAll(async () => { browser = await startBrowser(); });
afterAll(async () => { await browser?.close(); });
afterEach(async () => { await page.close(); });

beforeEach(async () => {
  page = await browser.page();
  await page.evaluate(async (packageFiles) => {
    const w = window as any;
    const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    w.pkg = await w.cas.loadPackage(new Map(Object.entries(packageFiles).map(([p, b]) => [p, bytes(b)])));
    // Records every source the real context makes.
    w.live = [];
    w.starts = [];
    w.createContext = () => {
      const context = new AudioContext({ sampleRate: 48_000 });
      const make = context.createBufferSource.bind(context);
      context.createBufferSource = () => {
        const source = make();
        const start = source.start.bind(source);
        const stop = source.stop.bind(source);
        source.start = (when = 0, offset = 0) => { w.live.push(source); w.starts.push({ when, offset }); start(when, offset); };
        source.stop = () => { w.live.splice(w.live.indexOf(source), 1); stop(); };
        return source;
      };
      w.context = context;
      return context;
    };
  }, sampleFiles());
});

/**
 * A player with sound, started by a real click. Playwright's evaluate already counts as a
 * user gesture, so waiting for permission is tested with a fake device (S14), not here.
 */
async function start(createContext = 'createContext') {
  await page.evaluate(async (name) => {
    const w = window as any;
    w.player = await w.cas.createPlayer(document.getElementById('host'), w.pkg, { scale: 0.25, audio: { createContext: w[name] } });
    document.querySelector('body > button')?.remove();
    const button = document.createElement('button');
    button.textContent = 'go';
    button.style.cssText = 'position:fixed;right:0;top:0;';
    button.onclick = () => w.player.play();
    document.body.append(button);
  }, createContext);
}
const play = () => page.getByRole('button', { name: 'go' }).click();
const run = <T>(script: string) => page.evaluate(script) as Promise<T>;

/**
 * Largest difference between the shown frame and the frame the audio is in, over `ms` of
 * playback. This check can run before the player's own tick, hence whole frames.
 */
const drift = (ms: number) => page.evaluate((ms) => new Promise<{ worst: number; samples: number }>((resolve) => {
  const w = window as any;
  const { when, offset } = w.starts.at(-1)!;
  const end = performance.now() + ms;
  let worst = 0;
  let samples = 0;
  const check = () => {
    const position = (offset + Math.max(0, w.context.currentTime - when)) * 30;
    worst = Math.max(worst, Math.abs(Math.floor(position + 1e-6) - w.player.getState().frame));
    samples++;
    if (performance.now() < end) requestAnimationFrame(check);
    else resolve({ worst, samples });
  };
  requestAnimationFrame(check);
}), ms);

describe('real AudioContext', () => {
  it('B1 keeps the frame within one frame of the audio through play, seek, pause and scenes', async () => {
    await start();
    await play();
    await page.waitForFunction('player.audio.getState().status === "ready" && player.getState().frame >= 3');
    const checks = [await drift(1500)];
    for (const jump of ['player.seek(300)', 'player.seek(40)', 'player.seekScene("scene-002", 20)', 'player.pause(); player.play()']) {
      await run(jump);
      await page.waitForFunction('context.currentTime > starts.at(-1).when + 0.1');
      checks.push(await drift(600));
      expect(await run('[live.length, player.getState().status]')).toEqual([1, 'playing']);
    }
    for (const { worst, samples } of checks) {
      expect(samples).toBeGreaterThan(10);
      expect(worst).toBeLessThanOrEqual(1);
    }
    await run('player.pause()');
    expect(await run('live.length')).toBe(0);
    console.log('largest difference in frames:', Math.max(...checks.map((c) => c.worst)));
  });

  it('B2 schedules the offset of the shown frame and ends after the last frame', async () => {
    await start();
    await run('player.seek(435)');
    await play();
    expect(await run('Math.round(starts[0].offset * 48000)')).toBe(435 * 1600);
    await page.waitForFunction('player.getState().status === "paused"');
    expect(await run('[player.getState().frame, live.length, context.currentTime >= starts[0].when + 0.5]')).toEqual([449, 0, true]);
  });

  it('B3 renders exactly the samples of the A1 mixer from the chosen frame', async () => {
    const different = await page.evaluate(async () => {
      const w = window as any;
      const { buildTimeline, createMixer, parseWav } = w.casAudio;
      const frame = 310;
      const count = 48_000;
      const offline = new OfflineAudioContext(2, count, 48_000);
      const device = {
        sampleRate: 48_000, currentTime: 0, state: 'running', destination: offline.destination,
        createBuffer: offline.createBuffer.bind(offline), createBufferSource: offline.createBufferSource.bind(offline),
        resume: async () => {}, close: async () => {}, addEventListener: () => {}, removeEventListener: () => {},
      };
      const sound = await w.cas.createPreviewAudio(w.pkg, {}, { createContext: () => device });
      const at = Math.round((sound.transport.start(frame) / 1000) * 48_000);
      const out = await offline.startRendering();

      const mixer = createMixer(
        buildTimeline({ manifest: w.pkg.manifest, scenes: w.pkg.scenes.map((s: any) => s.data) }),
        (id: string) => parseWav(w.pkg.assets.resolve(id, 'audio').bytes),
      );
      const expected = mixer.mix(frame * 1600, count - at);
      let wrong = 0;
      for (const [c, channel] of [expected.left, expected.right].entries()) {
        const got = out.getChannelData(c);
        for (let i = 0; i < count; i++) {
          const want = i < at ? 0 : Math.fround(channel[i - at]);
          if (Math.abs(got[i]! - want) > 1e-6) wrong++;
        }
      }
      return { wrong, loud: expected.left.some((v: number) => Math.abs(v) > 0.05), at };
    });
    expect(different).toEqual({ wrong: 0, loud: true, at: 960 });
  });

  it('B4 keeps drawing when no audio device can be made, and closes it on destroy', async () => {
    await page.evaluate(() => { (window as any).broken = () => { throw new Error('no device'); }; });
    await start('broken');
    expect(await run('player.audio.getState()')).toEqual({ status: 'unavailable', reason: 'no device' });
    await play();
    await page.waitForFunction('player.getState().frame >= 6');
    await run('player.destroy()');

    await start();
    await play();
    await run('player.destroy()');
    await page.waitForFunction('context.state === "closed"');
    expect(await run('live.length')).toBe(0);
  });
});
