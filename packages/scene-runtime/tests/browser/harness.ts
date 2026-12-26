/** Runs the bundled runtime in headless Chromium and reads back pixels. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';
import { makeFiles, type Documents } from '../fixture.js';

export const W = 200;
export const H = 400;
export type Rgb = [number, number, number];

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`;
export const rect = (w: number, h: number, color: string) => svg(w, h, `<rect width="${w}" height="${h}" fill="${color}"/>`);
export { svg };

export const fill = (id: string, x: number, y: number, width: number, height: number, color: string, extra: object = {}) =>
  ({ id, type: 'fill', x, y, width, height, paint: { type: 'solid', color }, ...extra });
export const plane = (id: string, elements: object[], extra: object = {}) =>
  ({ id, role: 'mid', parallax: 1, elements, ...extra });

export interface SceneSpec {
  planes: object[];
  background?: string;
  camera?: { x: number; y: number; zoom: number };
  cues?: object[];
}

/** The unit fixture on a 200×400 stage with scene-001 replaced. */
export function files(spec: SceneSpec, edit?: (d: Documents) => void): Record<string, string> {
  const map = makeFiles((d) => {
    d.manifest.stage = { width: W, height: H };
    d.manifest.scenes[0].transitionIn = { type: 'cut' };
    Object.assign(d.profile, { width: W, height: H });
    const [first, second] = d.scenes;
    Object.assign(first, {
      backgroundColor: spec.background ?? '#000000',
      camera: spec.camera ?? { x: W / 2, y: H / 2, zoom: 1 },
      planes: spec.planes,
      cues: spec.cues ?? [],
    });
    second.camera = { x: W / 2, y: H / 2, zoom: 1 };
    second.planes = [];
    second.cues = [];
    edit?.(d);
    // Tests may change media, so declared sizes and hashes are recomputed.
    for (const asset of d.assetIndex.assets) {
      const bytes = Buffer.from(d.media[asset.path]!);
      asset.bytes = bytes.length;
      asset.sha256 = createHash('sha256').update(bytes).digest('hex');
    }
  });
  return Object.fromEntries(Array.from(map, ([path, bytes]) => [path, Buffer.from(bytes).toString('base64')]));
}

/** The repository's sample package, read as it is: path -> base64. */
export function sampleFiles(): Record<string, string> {
  const root = fileURLToPath(new URL('../../../../cas-first-horror', import.meta.url));
  return Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const path = join(e.parentPath, e.name);
      return [relative(root, path), readFileSync(path).toString('base64')];
    }));
}

export async function startBrowser() {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('./entry.ts', import.meta.url))],
    bundle: true, format: 'iife', platform: 'browser', write: false,
  });
  const script = bundle.outputFiles[0]!.text;
  // Partial raster reuses tiles of the previous frame, which made pixels depend on the seek history (±1).
  const browser: Browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--disable-gpu', '--disable-partial-raster'] });

  return {
    close: () => browser.close(),
    async page(): Promise<Page> {
      const page = await browser.newPage({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 1 });
      // A https origin for Web Crypto. Every other request fails: scenes need no network.
      await page.route('**/*', (route) => (route.request().url() === 'https://cas.test/'
        ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"><div id="host"></div>' })
        : route.abort()));
      await page.goto('https://cas.test/');
      await page.addScriptTag({ content: script });
      return page;
    },
  };
}

/** Loads the files in the page and mounts scene-001 as window.renderer. */
export async function mount(page: Page, packageFiles: Record<string, string>, options: { scale?: number; sceneId?: string } = {}) {
  await page.evaluate(async ({ packageFiles, options }) => {
    const w = window as any;
    const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    w.renderer?.destroy();
    w.pkg = await w.cas.loadPackage(new Map(Object.entries(packageFiles).map(([p, b]) => [p, bytes(b)])));
    w.renderer = await w.cas.mountScene(
      document.getElementById('host'), w.pkg, options.sceneId ?? 'scene-001',
      options.scale === undefined ? {} : { scale: options.scale },
    );
  }, { packageFiles, options });
}

export async function show(page: Page, frame: number): Promise<void> {
  await page.evaluate((frame) => {
    const w = window as any;
    w.renderer.render(w.cas.evaluate(w.pkg.scene(w.renderer.sceneId), w.pkg.characters, frame));
  }, frame);
}

export const screenshot = (page: Page, width = W, height = H) => page.screenshot({ clip: { x: 0, y: 0, width, height } });

export async function pixels(page: Page, points: [number, number][], width = W, height = H): Promise<Rgb[]> {
  const png = (await screenshot(page, width, height)).toString('base64');
  return page.evaluate(async ({ png, points }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    // data: URLs are not routed, so this decodes without network access.
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return points.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3)) as [number, number, number]);
  }, { png, points });
}
