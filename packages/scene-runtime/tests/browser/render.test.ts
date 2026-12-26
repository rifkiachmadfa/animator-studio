import { createHash } from 'node:crypto';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Documents } from '../fixture.js';
import { fill, files, H, mount, pixels, plane, rect, screenshot, show, startBrowser, svg, W, type Rgb } from './harness.js';

let browser: Awaited<ReturnType<typeof startBrowser>>;
let page: Page;
beforeAll(async () => { browser = await startBrowser(); page = await browser.page(); });
afterAll(async () => { await browser?.close(); });

function near(actual: Rgb, expected: number[], tolerance = 2) {
  const off = actual.some((v, i) => Math.abs(v - expected[i]!) > tolerance);
  expect(off, `got ${actual}, expected ${expected.map(Math.round)} ±${tolerance}`).toBe(false);
}
const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

const background = (color: string) => fill('bg', W / 2, H / 2, W, H, color);

/** Character fixture with one color per part. Canvas 200×400, anchor bottom center at (100,400). */
const colored = (d: Documents) => {
  const size: Record<string, [number, number, string]> = {
    'torso-base': [100, 100, '#ff0000'], 'head-base': [80, 80, '#00ff00'], 'arm-base': [20, 120, '#0000ff'],
    'hand-open': [20, 20, '#ffff00'], 'hand-fist': [20, 20, '#ff00ff'],
    'mouth-normal': [20, 10, '#000000'], 'mouth-open': [20, 10, '#ffffff'],
    'eyes-normal': [40, 10, '#00ffff'], 'eyes-wide': [40, 10, '#808080'],
  };
  for (const [id, [w, h, color]] of Object.entries(size)) d.media[`characters/test-mannequin/parts/${id}.svg`] = rect(w, h, color);
};
const actor = (extra: object = {}) => ({ id: 'actor', type: 'character', characterId: 'test-mannequin', x: 100, y: 400, ...extra });
const character = (spec: { element?: object; cues?: object[] } = {}, edit?: (d: Documents) => void) =>
  files({ planes: [plane('stage', [actor(spec.element)])], cues: spec.cues ?? [] }, (d) => { colored(d); edit?.(d); });

// Pivots at rest: torso (100,250), head (100,150), arm (140,170), hand (140,260).
const AT = { torso: [80, 230], head: [70, 100], arm: [145, 255], hand: [140, 270], mouth: [100, 135], eyes: [100, 110] } satisfies Record<string, [number, number]>;

describe('stage and layers', () => {
  it('sizes the stage from the render profile and the scale option, and clips to it', async () => {
    const spec = files({ background: '#102030', planes: [plane('p', [fill('big', 100, 400, 1000, 100, '#ff0000')])] });
    await mount(page, spec);
    expect(await page.locator('#host > div').boundingBox()).toMatchObject({ width: W, height: H });
    const [inside, outside] = await pixels(page, [[5, 5], [300, 390]], 400, H);
    near(inside!, [16, 32, 48]);
    near(outside!, WHITE);
    await mount(page, spec, { scale: 0.5 });
    expect(await page.locator('#host > div').boundingBox()).toMatchObject({ width: 100, height: 200 });
  });

  it('paints planes back to front and elements in list order', async () => {
    await mount(page, files({ planes: [
      plane('back', [fill('a', 100, 100, 100, 100, '#ff0000'), fill('b', 120, 100, 100, 100, '#00ff00')]),
      plane('front', [fill('c', 140, 100, 60, 60, '#0000ff')]),
    ] }));
    const [a, b, c] = await pixels(page, [[60, 100], [90, 100], [130, 100]]);
    near(a!, RED); near(b!, GREEN); near(c!, BLUE);
  });

  it('applies anchor, rotation, scale and visibility', async () => {
    await mount(page, files({
      planes: [plane('p', [
        fill('turned', 100, 100, 80, 20, '#ff0000', { anchorX: 0, anchorY: 0, rotation: 90 }),
        fill('mirrored', 100, 200, 40, 20, '#00ff00', { anchorX: 0, anchorY: 0, scaleX: -2 }),
        fill('hidden', 100, 300, 40, 40, '#0000ff', { visible: false }),
      ])],
      cues: [{ id: 'on', type: 'set', target: { elementId: 'hidden' }, property: 'visible', startFrame: 5, to: true }],
    }));
    const points: [number, number][] = [[90, 140], [110, 140], [30, 210], [130, 210], [100, 300]];
    const [down, right, left, unmirrored, hidden] = await pixels(page, points);
    near(down!, RED); near(right!, BLACK); near(left!, GREEN); near(unmirrored!, BLACK); near(hidden!, BLACK);
    await show(page, 5);
    near((await pixels(page, [[100, 300]]))[0]!, BLUE);
  });

  it('stretches SVG images to the element box', async () => {
    await mount(page, files(
      { planes: [plane('p', [{ id: 'img', type: 'image', assetId: 'torso-base', x: 100, y: 200, width: 180, height: 40 }])] },
      colored,
    ));
    const [left, right, above] = await pixels(page, [[15, 200], [185, 200], [100, 170]]);
    near(left!, RED); near(right!, RED); near(above!, BLACK);
  });
});

describe('raster and captions', () => {
  it('stretches a PNG image to the element box', async () => {
    const spec = character();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4XmNk+M/AwMDABCIYGAAMHgEDvep2xQAAAABJRU5ErkJggg==', 'base64');
    const read = (path: string) => JSON.parse(Buffer.from(spec[path]!, 'base64').toString());
    const write = (path: string, value: object) => { spec[path] = Buffer.from(JSON.stringify(value)).toString('base64'); };
    const assets = read('assets.json');
    assets.assets.push({ id: 'pix', type: 'image', path: 'props/pix.png', bytes: png.length, sha256: createHash('sha256').update(png).digest('hex') });
    write('assets.json', assets);
    const scene = read('scenes/scene-001.json');
    scene.planes[0].elements.push({ id: 'img', type: 'image', assetId: 'pix', x: 100, y: 50, width: 160, height: 40 });
    write('scenes/scene-001.json', scene);
    spec['props/pix.png'] = png.toString('base64');
    await mount(page, spec);
    for (const p of await pixels(page, [[30, 40], [170, 60]])) near(p, GREEN);
  });

  it('reports captions as not drawn', async () => {
    await mount(page, character({}, (d) => {
      d.media['fonts/a.woff2'] = 'not a real font';
      d.assetIndex.assets.push({ id: 'font-a', type: 'font', path: 'fonts/a.woff2', bytes: 0, sha256: '' });
      d.scenes[0].captions = [{ id: 'c', startFrame: 0, durationFrames: 10, text: 'Halo', fontAssetId: 'font-a', fontSize: 20, color: '#FFFFFF', y: 300 }];
    }));
    expect(await page.evaluate(() => (window as any).renderer.unsupported)).toEqual(['captions']);
  });
});

describe('camera and parallax (V8)', () => {
  it.each([
    [0, 1], [0.5, 1], [1, 1], [2, 1], [0, 4], [0.5, 4], [1, 0.25], [2, 4],
  ])('parallax %s, zoom %s', async (parallax, zoom) => {
    const camera = { x: 110, y: 195, zoom };
    await mount(page, files({ camera, planes: [plane('p', [fill('marker', 100, 200, 10, 10, '#ff0000')], { parallax })] }));
    const box = await page.locator('[data-element="marker"]').evaluate((n) => n.getBoundingClientRect().toJSON());
    const s = zoom ** parallax;
    expect(box.x + box.width / 2).toBeCloseTo(100 + s * (100 - 100 - parallax * 10), 0);
    expect(box.y + box.height / 2).toBeCloseTo(200 + s * (200 - 200 - parallax * -5), 0);
    expect(box.width).toBeCloseTo(10 * s, 0);
  });

  it('follows animated camera cues', async () => {
    await mount(page, files({
      planes: [plane('near', [fill('n', 100, 100, 20, 20, '#ff0000')]), plane('far', [fill('f', 100, 300, 20, 20, '#00ff00')], { parallax: 0.5 })],
      cues: [{ id: 'pan', type: 'tween', target: { camera: true }, property: 'x', startFrame: 0, durationFrames: 10, to: 180, easing: 'linear' }],
    }));
    await show(page, 10);
    const [near1, far, gone] = await pixels(page, [[20, 100], [60, 300], [100, 100]]);
    near(near1!, RED); near(far!, GREEN); near(gone!, BLACK);
  });
});

describe('fill paint (V3, V4)', () => {
  const box = (paint: object, extra: object = {}) =>
    files({ planes: [plane('p', [{ id: 'g', type: 'fill', x: 100, y: 200, width: 160, height: 80, paint, ...extra }])] });
  const gray = (t: number) => Array(3).fill(255 * Math.min(1, Math.max(0, t)));

  it('projects a diagonal linear gradient in box pixels, also when rotated', async () => {
    const paint = { type: 'linear', from: { x: 0.25, y: 0.25 }, to: { x: 0.75, y: 0.75 },
      stops: [{ offset: 0, color: '#000000' }, { offset: 1, color: '#FFFFFF' }] };
    const samples: [number, number][] = [[20, 20], [60, 30], [80, 40], [100, 50], [150, 70]];
    // from (40,20) to (120,60) in box pixels.
    const t = ([x, y]: [number, number]) => ((x + 0.5 - 40) * 80 + (y + 0.5 - 20) * 40) / (80 * 80 + 40 * 40);
    await mount(page, box(paint));
    const flat = await pixels(page, samples.map(([x, y]) => [20 + x, 160 + y]));
    samples.forEach((p, i) => near(flat[i]!, gray(t(p)), 3));
    // Turned 180 degrees about the center, the same box points land opposite.
    await mount(page, box(paint, { rotation: 180 }));
    const turned = await pixels(page, samples.map(([x, y]) => [179 - x, 239 - y]));
    samples.forEach((p, i) => near(turned[i]!, gray(t(p)), 3));
  });

  it('draws elliptical radial gradients', async () => {
    await mount(page, box({ type: 'radial', center: { x: 0.5, y: 0.5 }, radiusX: 0.5, radiusY: 0.5,
      stops: [{ offset: 0, color: '#FFFFFF' }, { offset: 1, color: '#000000' }] }));
    const samples: [number, number][] = [[120, 200], [100, 220], [60, 180]];
    const got = await pixels(page, samples);
    samples.forEach(([x, y], i) => near(got[i]!, gray(1 - Math.hypot((x + 0.5 - 100) / 80, (y + 0.5 - 200) / 40)), 3));
  });

  it('interpolates premultiplied colors', async () => {
    await mount(page, box({ type: 'linear', from: { x: 0, y: 0 }, to: { x: 1, y: 0 },
      stops: [{ offset: 0, color: '#FF0000FF' }, { offset: 1, color: '#0000FF00' }] }));
    const t = (100.5 - 20) / 160;
    // Straight-alpha interpolation would leak blue into the middle.
    near((await pixels(page, [[100, 200]]))[0]!, [255 * (1 - t), 0, 0]);
  });
});

describe('compositing (V7)', () => {
  it.each([['normal', 0.65], ['multiply', 0.6], ['screen', 0.85]])('%s plane over 0.8 with half alpha', async (blendMode, expected) => {
    for (const extra of [{}, { opacity: 0.5, blur: 4 }]) {
      // Alpha 0.5 comes from the color, or from the plane when it also blurs.
      const color = 'opacity' in extra ? '#808080' : '#80808080';
      await mount(page, files({ background: '#CCCCCC', planes: [plane('p', [fill('f', 100, 200, 400, 600, color)], { blendMode, ...extra })] }));
      near((await pixels(page, [[100, 200]]))[0]!, Array(3).fill(expected * 255));
    }
  });

  it('applies plane opacity to the plane as one group', async () => {
    await mount(page, files({ planes: [plane('p', [fill('a', 100, 200, 80, 80, '#ff0000'), fill('b', 100, 200, 80, 80, '#00ff00')], { opacity: 0.5 })] }));
    near((await pixels(page, [[100, 200]]))[0]!, [0, 128, 0]);
  });
});

describe('blur (V5)', () => {
  /** Gaussian step response. */
  const cdf = (z: number) => {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const tail = Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z >= 0 ? 1 - tail : tail;
  };
  const half = (sigma: number, camera = { x: 100, y: 200, zoom: 1 }) =>
    files({ camera, planes: [plane('p', [fill('f', 0, 200, 200, 1200, '#ffffff')], { blur: sigma })] });
  // The white area ends at x = 100 (camera zoom 1), or at x = -100 + 100 * 2 = 100 (zoom 2).
  const offsets = [-20, -10, 0, 10, 20];

  it.each([1, 2])('has a sigma in screen pixels at camera zoom %s', async (zoom) => {
    await mount(page, half(10, { x: 100, y: 200, zoom }));
    const got = await pixels(page, offsets.map((d) => [100 + d, 200]));
    offsets.forEach((d, i) => near(got[i]!, Array(3).fill(255 * (1 - cdf((d + 0.5) / 10))), 4));
  });

  it('scales with the output scale', async () => {
    await mount(page, half(10), { scale: 2 });
    const got = await pixels(page, offsets.map((d) => [200 + d * 2, 400]), 400, 800);
    offsets.forEach((d, i) => near(got[i]!, Array(3).fill(255 * (1 - cdf((d * 2 + 0.5) / 20))), 4));
  });

  it('does not fade at the stage edge when content extends past it', async () => {
    await mount(page, files({ planes: [plane('p', [fill('f', 100, 200, 600, 1200, '#ffffff')], { blur: 16 })] }));
    for (const p of await pixels(page, [[0, 0], [199, 200], [100, 399]])) near(p, WHITE);
  });
});

describe('characters', () => {
  it('places the hierarchy, mirrored or not, in draw order', async () => {
    await mount(page, character());
    const names = Object.keys(AT) as (keyof typeof AT)[];
    const got = await pixels(page, names.map((n) => AT[n]));
    const colors = { torso: RED, head: GREEN, arm: BLUE, hand: [255, 255, 0], mouth: BLACK, eyes: [0, 255, 255] };
    names.forEach((n, i) => near(got[i]!, colors[n]));
    // Torso draws over the arm (drawOrder 10 over 5) where both cover (145,200).
    near((await pixels(page, [[145, 175]]))[0]!, RED);
    await mount(page, character({ element: { scaleX: -1 } }));
    near((await pixels(page, [[55, 255]]))[0]!, BLUE);
  });

  it('moves children with their parent', async () => {
    await mount(page, character({ cues: [{ id: 'w', type: 'tween', target: { elementId: 'actor', partId: 'arm' },
      property: 'rotation', startFrame: 0, durationFrames: 10, to: -90, easing: 'linear' }] }));
    await show(page, 10);
    // Hand pivot turns from 90 below the arm pivot to 90 to its right: (230,170), off stage.
    near((await pixels(page, [AT.hand]))[0]!, BLACK);
    const box = await page.locator('[data-part="hand"][data-variant="open"]').evaluate((n) => n.getBoundingClientRect().toJSON());
    expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([230, 160, 20, 20]);
  });

  it('switches pose and expression variants', async () => {
    await mount(page, character({ cues: [
      { id: 'e', type: 'expression', target: { elementId: 'actor' }, expression: 'scared', startFrame: 5 },
      { id: 'h', type: 'set', target: { elementId: 'actor', partId: 'hand' }, property: 'variant', startFrame: 5, to: 'fist' },
    ] }));
    const points = [AT.mouth, AT.eyes, AT.hand];
    await show(page, 5);
    const changed = await pixels(page, points);
    near(changed[0]!, WHITE); near(changed[1]!, [128, 128, 128]); near(changed[2]!, [255, 0, 255]);
    await show(page, 4);
    near((await pixels(page, points))[0]!, BLACK);
  });

  it('applies element opacity to the finished figure, without see-through joints (V9)', async () => {
    await mount(page, character({ element: { opacity: 0.5 } }));
    // Torso over arm at (145,200): only the torso color, at half strength.
    near((await pixels(page, [[145, 200]]))[0]!, [128, 0, 0]);
  });

  it('applies part opacity to each part separately', async () => {
    await mount(page, character({ cues: [{ id: 'o', type: 'set', target: { elementId: 'actor', partId: 'torso' }, property: 'opacity', startFrame: 0, to: 0.5 }] }));
    // Inherited 0.5 on torso and arm: the arm shows through the torso.
    near((await pixels(page, [[145, 200]]))[0]!, [128, 0, 64]);
  });
});

describe('transitions (V10)', () => {
  const faded = (durationFrames: number) => files({ background: '#ffffff', planes: [] }, (d) => {
    d.scenes[0].planes = [plane('p', [background('#ffffff'), actor({ visible: false })])];
    d.manifest.scenes[0].transitionIn = { type: 'fade', durationFrames };
  });

  it('fades from black', async () => {
    await mount(page, faded(4));
    for (const [frame, value] of [[0, 0], [1, 64], [2, 128], [4, 255]] as const) {
      await show(page, frame);
      near((await pixels(page, [[100, 200]]))[0]!, Array(3).fill(value));
    }
  });

  it('fades out to a fully black last frame, then the next scene mounts', async () => {
    const spec = files({ planes: [plane('p', [background('#ffffff'), actor({ visible: false })])] },
      (d) => { d.manifest.scenes[0].transitionOut = { type: 'fade', durationFrames: 60 }; d.scenes[1].backgroundColor = '#0000ff'; });
    await mount(page, spec);
    await show(page, 59);
    near((await pixels(page, [[100, 200]]))[0]!, BLACK);
    await mount(page, spec, { sceneId: 'scene-002' });
    near((await pixels(page, [[100, 200]]))[0]!, BLUE);
  });
});

describe('determinism (V11)', () => {
  it('gives the same pixels forward, backward, shuffled and freshly mounted', async () => {
    const spec = files({
      background: '#203040',
      planes: [
        plane('far', [fill('f', 60, 100, 90, 90, '#884422', { rotation: 17 })], { parallax: 0.4, blur: 3 }),
        plane('stage', [actor({ opacity: 0.8 })]),
      ],
      cues: [
        { id: 'z', type: 'tween', target: { camera: true }, property: 'zoom', startFrame: 0, durationFrames: 40, to: 1.7, easing: 'sine-in-out' },
        { id: 'w', type: 'pose', target: { elementId: 'actor' }, pose: 'wave', startFrame: 5, durationFrames: 20, easing: 'quad-in-out' },
        { id: 'e', type: 'expression', target: { elementId: 'actor' }, expression: 'scared', startFrame: 20 },
      ],
    }, colored);
    const frames = [0, 7, 20, 33, 59];
    const single = new Map<number, Buffer>();
    for (const frame of frames) {
      await mount(page, spec);
      await show(page, frame);
      single.set(frame, await screenshot(page));
    }
    await mount(page, spec);
    for (const frame of [...frames, ...[...frames].reverse(), 33, 0, 59, 7, 20]) {
      await show(page, frame);
      expect((await screenshot(page)).equals(single.get(frame)!), `frame ${frame}`).toBe(true);
    }
    expect(single.get(0)!.equals(single.get(33)!)).toBe(false);
  });
});

describe('isolation and safety', () => {
  const gradient = (color: string) => svg(100, 100,
    `<defs><linearGradient id="g"><stop stop-color="${color}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/>`);

  it('keeps internal SVG ids apart between files and repeated mounts (V2)', async () => {
    await mount(page, files({ planes: [plane('p', [
      { id: 'a', type: 'image', assetId: 'torso-base', x: 50, y: 100, width: 50, height: 50 },
      { id: 'b', type: 'image', assetId: 'head-base', x: 150, y: 100, width: 50, height: 50 },
      { id: 'c', type: 'image', assetId: 'torso-base', x: 100, y: 300, width: 50, height: 50 },
    ])] }, (d) => {
      d.media['characters/test-mannequin/parts/torso-base.svg'] = gradient('#ff0000');
      d.media['characters/test-mannequin/parts/head-base.svg'] = gradient('#00ff00');
    }));
    const [a, b, c] = await pixels(page, [[50, 100], [150, 100], [100, 300]]);
    near(a!, RED); near(b!, GREEN); near(c!, RED);
  });

  it('does not run script in package SVG or put SVG markup in the page', async () => {
    await mount(page, character({}, (d) => {
      d.media['characters/test-mannequin/parts/torso-base.svg'] = svg(100, 100,
        '<script>window.top.pwned = 1</script><rect width="100" height="100" fill="#ff0000" onload="window.top.pwned = 1"/>');
    }));
    expect(await page.evaluate(() => (window as any).pwned)).toBeUndefined();
    expect(await page.locator('svg').count()).toBe(0);
  });

  it('ignores page styles', async () => {
    await mount(page, character());
    const before = await screenshot(page);
    const style = await page.addStyleTag({ content: 'div{filter:invert(1);padding:9px;mix-blend-mode:difference}img{max-width:1px;opacity:.1;border:3px solid red}' });
    // Only the host is left to the page; the stage itself must not change.
    await page.addStyleTag({ content: '#host{filter:none!important;padding:0!important;mix-blend-mode:normal!important}' });
    expect((await screenshot(page)).equals(before)).toBe(true);
    await style.evaluate((n) => (n as Element).remove());
  });

  it('rejects foreign states and use after destroy, and removes its DOM', async () => {
    await mount(page, character());
    const result = await page.evaluate(() => {
      const w = window as any;
      const code = (fn: () => void) => { try { fn(); return 'none'; } catch (e) { return (e as any).code; } };
      const foreign = code(() => w.renderer.render(w.cas.evaluate(w.pkg.scene('scene-002'), w.pkg.characters, 0)));
      const state = w.cas.evaluate(w.pkg.scene('scene-001'), w.pkg.characters, 0);
      w.renderer.destroy();
      w.renderer.destroy();
      return [foreign, code(() => w.renderer.render(state)), document.getElementById('host')!.childElementCount];
    });
    expect(result).toEqual(['STATE_MISMATCH', 'RENDERER_DESTROYED', 0]);
  });

  it.each<[string, string]>([
    ['not XML', '<svg'],
    ['no size', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['different variant size', rect(30, 30, '#000000')],
  ])('fails to mount on unusable SVG: %s', async (_name, content) => {
    const spec = character({}, (d) => { d.media['characters/test-mannequin/parts/hand-fist.svg'] = content; });
    await expect(mount(page, spec)).rejects.toThrow(/viewBox|well-formed/);
    expect(await page.locator('#host > *').count()).toBe(0);
  });
});
