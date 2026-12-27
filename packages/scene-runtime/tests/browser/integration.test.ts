/**
 * End to end over the Phase 1 sample package, unchanged: assets, every frame of every
 * scene, camera and parallax as laid out by the browser, every cue, and seeking.
 */
import { createHash } from 'node:crypto';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sampleFiles, screenshot, startBrowser } from './harness.js';

/** Half size of the 1080×1920 stage. */
const [W, H] = [540, 960];

let browser: Awaited<ReturnType<typeof startBrowser>>;
const errors: string[] = [];

/** A page with window.pkg, window.player and a manual clock. */
async function open(): Promise<Page> {
  const page = await browser.page();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: W, height: H });
  await page.evaluate(async (packageFiles) => {
    const w = window as any;
    const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    w.pkg = await w.cas.loadPackage(new Map(Object.entries(packageFiles).map(([p, b]) => [p, bytes(b)])));
    let now = 0;
    let pending: (() => void)[] = [];
    w.advance = (ms: number) => { now += ms; const due = pending; pending = []; due.forEach((f) => f()); };
    const clock = { now: () => now, requestFrame: (f: () => void) => pending.push(f), cancelFrame: () => { pending = []; } };
    w.player = await w.cas.createPlayer(document.getElementById('host'), w.pkg, { scale: 0.5, clock });
  }, sampleFiles());
  return page;
}

let page: Page;
beforeAll(async () => { browser = await startBrowser(); page = await open(); });
afterAll(async () => { await browser?.close(); });

const hash = async (target: Page) => createHash('sha256').update(await screenshot(target, W, H)).digest('hex');
const seek = (target: Page, frame: number) => target.evaluate((f) => (window as any).player.seek(f), frame);

describe('package and assets', () => {
  it('loads without warnings: 3 scenes, 1 character, 450 frames', async () => {
    expect(await page.evaluate(() => {
      const { pkg } = window as any;
      return [pkg.warnings, pkg.scenes.map((s: any) => [s.id, s.startFrame, s.durationFrames]), [...pkg.characters.keys()], pkg.totalFrames];
    })).toEqual([[], [['scene-001', 0, 150], ['scene-002', 150, 150], ['scene-003', 300, 150]], ['sari'], 450]);
  });

  it('decodes every listed asset: images, the font and the audio', async () => {
    // The player only decodes what it draws, so fonts and audio are checked here.
    const result = await page.evaluate(async () => {
      const { pkg } = window as any;
      const counts: Record<string, number> = {};
      const failed: string[] = [];
      for (const id of pkg.assets.ids) {
        const asset = pkg.assets.resolve(id);
        try {
          if (asset.type === 'font') await new FontFace(id, asset.bytes).load();
          else if (asset.type === 'audio') {
            const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(asset.bytes.buffer);
            if (!(audio.length > 0)) throw new Error('empty');
          } else {
            const image = new Image();
            image.src = URL.createObjectURL(new Blob([asset.bytes], { type: asset.mimeType }));
            await image.decode();
            URL.revokeObjectURL(image.src);
          }
          counts[asset.type] = (counts[asset.type] ?? 0) + 1;
        } catch (error) {
          failed.push(`${id}: ${error}`);
        }
      }
      return { failed, counts, listed: pkg.assets.ids.length };
    });
    expect(result.failed).toEqual([]);
    expect(Object.keys(result.counts).sort()).toEqual(['audio', 'font', 'image', 'svg']);
    expect(Object.values(result.counts).reduce((a, b) => a + b)).toBe(result.listed);
  });

  it('mounts every element and every character part of every scene, decoded', async () => {
    const problems = await page.evaluate(() => {
      const { pkg } = window as any;
      const found: string[] = [];
      for (const scene of pkg.scenes) {
        const root = document.querySelector(`[data-cas-scene="${scene.id}"]`)!;
        for (const [id, { element }] of scene.elements) {
          const node = root.querySelector(`[data-element="${id}"]`);
          if (!node) found.push(`${scene.id}/${id}`);
          if (element.type !== 'character') continue;
          for (const part of pkg.character(element.characterId).data.parts) {
            const count = node!.querySelectorAll(`img[data-part="${part.id}"]`).length;
            if (count !== Object.keys(part.variants).length) found.push(`${scene.id}/${id}/${part.id}`);
          }
        }
        for (const img of Array.from(root.querySelectorAll('img'))) if (!(img.naturalWidth > 0)) found.push(`${scene.id}: ${img.dataset['asset']} not decoded`);
      }
      return found;
    });
    expect(problems).toEqual([]);
  });
});

describe('playback over the whole package', () => {
  it('shows every frame once, in order, with its scene, and pauses on the last one', async () => {
    const result = await page.evaluate(() => {
      const { player, advance } = window as any;
      const wrong: string[] = [];
      const frames: number[] = [0];
      player.stop();
      player.play();
      for (let i = 1; i < 450; i++) {
        advance(1000 / 30);
        const state = player.getState();
        frames.push(state.frame);
        const shown = Array.from(document.querySelectorAll<HTMLElement>('[data-cas-scene]')).filter((n) => n.getClientRects().length > 0);
        if (shown.length !== 1 || shown[0]!.dataset['casScene'] !== state.sceneId) wrong.push(`frame ${state.frame}`);
      }
      const end = [player.getState().status, player.getState().frame];
      player.play();
      const restarted = [player.getState().status, player.getState().frame];
      player.stop();
      return { wrong, frames, end, restarted };
    });
    expect(result.wrong).toEqual([]);
    expect(result.frames).toEqual(Array.from({ length: 450 }, (_, i) => i));
    expect(result.end).toEqual(['paused', 449]);
    expect(result.restarted).toEqual(['playing', 0]);
  });

  it('lays out camera and parallax as PACKAGE_SPEC section 8 says, on every frame', async () => {
    const result = await page.evaluate(() => {
      const { player, pkg, cas } = window as any;
      let worst = 0;
      const moved: Record<string, Record<number, number>> = {};
      for (let frame = 0; frame < pkg.totalFrames; frame++) {
        player.seek(frame);
        const { sceneIndex, sceneFrame, sceneId } = player.getState();
        const { camera } = cas.evaluate(pkg.scenes[sceneIndex], pkg.characters, sceneFrame);
        for (const plane of pkg.scenes[sceneIndex].data.planes) {
          const node = document.querySelector(`[data-cas-scene="${sceneId}"] [data-plane="${plane.id}"]`)!.firstElementChild as HTMLElement;
          const actual = new DOMMatrix(getComputedStyle(node).transform);
          // Written out from the spec, not taken from the runtime's matrix code.
          const p = plane.parallax;
          const s = camera.zoom ** p;
          const x = 540 + s * (-540 - p * (camera.x - 540));
          const y = 960 + s * (-960 - p * (camera.y - 960));
          worst = Math.max(worst, Math.abs(actual.a - s), Math.abs(actual.d - s), Math.abs(actual.e - x) / 100, Math.abs(actual.f - y) / 100);
          const byScene = (moved[sceneId] ??= {});
          byScene[p] = Math.max(byScene[p] ?? 0, Math.abs(actual.a - 1) + Math.abs(actual.e) / 1000);
        }
      }
      player.stop();
      return { worst, moved };
    });
    // Computed styles keep about six significant digits.
    expect(result.worst).toBeLessThan(1e-4);
    for (const [scene, byParallax] of Object.entries(result.moved)) {
      const amounts = Object.entries(byParallax).sort(([a], [b]) => Number(a) - Number(b)).map(([, v]) => v);
      expect(byParallax[0], `${scene}: screen-fixed plane`).toBe(0);
      expect(amounts.length, scene).toBeGreaterThan(3);
      expect(amounts, `${scene}: nearer planes move more`).toEqual([...amounts].sort((a, b) => a - b));
      expect(amounts.at(-1), scene).toBeGreaterThan(0.01);
    }
  });
});

describe('captions', () => {
  it('shows each caption on exactly its global frames, and it reaches the picture', async () => {
    const shown = await page.evaluate(() => {
      const { player } = window as any;
      const frames: Record<string, number[]> = {};
      for (let frame = 0; frame < 450; frame++) {
        player.seek(frame);
        const visible = Array.from(document.querySelectorAll('[data-caption]')).filter((n) => n.getClientRects().length > 0);
        for (const node of visible) (frames[node.getAttribute('data-caption')!] ??= []).push(frame);
      }
      player.stop();
      return Object.entries(frames).map(([id, list]) => [id, list[0], list.at(-1), list.length]);
    });
    // Scene start (0, 150, 300) plus startFrame, for durationFrames.
    expect(shown).toEqual([['cap-1', 20, 144, 125], ['cap-2', 195, 294, 100], ['cap-3', 308, 373, 66], ['cap-4', 394, 445, 52]]);
    for (const frame of [60, 230, 340, 420]) {
      await seek(page, frame);
      const drawn = await hash(page);
      const style = await page.addStyleTag({ content: '#host [data-caption]{display:none!important}' });
      expect(await hash(page), `frame ${frame}`).not.toBe(drawn);
      await style.evaluate((n) => (n as Element).remove());
    }
  });
});

describe('cues', () => {
  it('every cue of every scene changes at least one picture', async () => {
    const target = await browser.page();
    await target.setViewportSize({ width: W, height: H });
    const files = sampleFiles();
    const scenes = await page.evaluate(() => (window as any).pkg.scenes.map((s: any) => ({
      id: s.id, D: s.durationFrames, cues: s.data.cues,
    })));
    const invisible: string[] = [];
    let total = 0;
    for (const scene of scenes) {
      await target.evaluate(async ({ files, id }) => {
        const w = window as any;
        const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        w.renderer?.destroy();
        w.pkg = await w.cas.loadPackage(new Map(Object.entries(files).map(([p, b]) => [p, bytes(b)])));
        w.renderer = await w.cas.mountScene(document.getElementById('host'), w.pkg, id, { scale: 0.5 });
      }, { files, id: scene.id });
      /** Draws a frame, optionally as if one cue did not exist. */
      const draw = async (frame: number, without?: string) => {
        await target.evaluate(({ frame, without }) => {
          const { pkg, renderer, cas } = window as any;
          const real = pkg.scene(renderer.sceneId);
          const channels = new Map([...real.channels].map(([key, list]: any) => [key, list.filter((c: any) => c.cueId !== without)]));
          renderer.render(cas.evaluate({ ...real, channels }, pkg.characters, frame));
        }, { frame, without });
        return hash(target);
      };
      for (const cue of scene.cues) {
        total++;
        const length = cue.durationFrames ?? 1;
        // Then every 10th frame: a change made during a blackout only shows later.
        const later = Array.from({ length: Math.ceil((scene.D - cue.startFrame) / 10) }, (_, i) => cue.startFrame + i * 10);
        const probes = [cue.startFrame + Math.floor(length / 2), cue.startFrame + length - 1, cue.startFrame + length, ...later];
        let visible = false;
        for (const frame of new Set(probes.filter((f) => f < scene.D))) {
          if ((await draw(frame)) !== (await draw(frame, cue.id))) {
            visible = true;
            break;
          }
        }
        if (!visible) invisible.push(`${scene.id}/${cue.id}`);
      }
    }
    await target.close();
    expect(total).toBeGreaterThan(0);
    expect(invisible).toEqual([]);
  }, 240_000);
});

describe('seek', () => {
  it('draws the same picture in playing order, shuffled, and in a fresh page', async () => {
    // Every 9th frame plus both sides of each scene boundary.
    const frames = [...new Set([...Array.from({ length: 50 }, (_, i) => i * 9), 149, 150, 299, 300, 449])].sort((a, b) => a - b);
    const forward = new Map<number, string>();
    for (const frame of frames) {
      await seek(page, frame);
      forward.set(frame, await hash(page));
    }
    // 37 is coprime with the length, so this visits every frame once, far from its neighbours.
    const shuffled = frames.map((_, i) => frames[(i * 37) % frames.length]!);
    expect(new Set(shuffled).size).toBe(frames.length);
    for (const frame of shuffled) {
      await seek(page, frame);
      expect(await hash(page), `frame ${frame}`).toBe(forward.get(frame));
    }
    const fresh = await open();
    for (const frame of [441, 351, 207, 99]) {
      await seek(fresh, frame);
      expect(await hash(fresh), `fresh page, frame ${frame}`).toBe(forward.get(frame));
    }
    await fresh.close();
  }, 240_000);

  it('raised no page or console errors during the whole run', () => {
    expect(errors).toEqual([]);
  });
});
