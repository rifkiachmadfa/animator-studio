/** Caption drawing (PACKAGE_SPEC section 12) in headless Chromium, measured on screenshots. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Documents } from '../fixture.js';
import { fill, files, H, mount, pixels, plane, screenshot, show, startBrowser, W, type Rgb, type SceneSpec } from './harness.js';

const OSWALD = readFileSync(new URL('../../../../cas-first-horror/fonts/oswald-latin-600-normal.woff2', import.meta.url));
const FONT_PATH = 'fonts/a.woff2';
/** Oswald metrics in em: hhea ascender and descender, and cap height. */
const [ASCENT, DESCENT, CAP] = [1.193, 0.289, 0.81];
/** Distance from the top of a line box to the top and bottom of a capital. */
const capTop = (size: number) => 0.625 * size + ((ASCENT - DESCENT) / 2 - CAP) * size;
const capBottom = (size: number) => capTop(size) + CAP * size;

let browser: Awaited<ReturnType<typeof startBrowser>>;
let page: Page;
beforeAll(async () => { browser = await startBrowser(); page = await browser.page(); });
afterAll(async () => { await browser?.close(); });
beforeEach(async () => {
  await page.evaluate(() => {
    const w = window as any;
    w.player?.destroy();
    w.renderer?.destroy();
    w.player = w.renderer = undefined;
  });
});

const caption = (extra: object = {}) =>
  ({ id: 'cap', startFrame: 0, durationFrames: 60, text: 'HALO', fontAssetId: 'font-a', fontSize: 40, color: '#FFFFFF', y: 100, ...extra });

/** The binary font goes in after the JSON documents are built, with its real size and hash. */
function withFont(built: Record<string, string>, bytes: Buffer = OSWALD): Record<string, string> {
  const assets = JSON.parse(Buffer.from(built['assets.json']!, 'base64').toString());
  Object.assign(assets.assets.find((a: any) => a.id === 'font-a'), { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  return { ...built, 'assets.json': Buffer.from(JSON.stringify(assets)).toString('base64'), [FONT_PATH]: bytes.toString('base64') };
}

const listFont = (d: Documents) => {
  d.media[FONT_PATH] = '';
  d.assetIndex.assets.push({ id: 'font-a', type: 'font', path: FONT_PATH, bytes: 0, sha256: '' });
};

function captioned(captions: object[], spec: Partial<SceneSpec> = {}, edit?: (d: Documents) => void, font?: Buffer) {
  return withFont(files({ planes: [], ...spec }, (d) => {
    listFont(d);
    d.scenes[0].captions = captions;
    edit?.(d);
  }), font);
}

interface Ink { count: number; left: number; top: number; right: number; bottom: number }

/** Counts pixels matching a color class on a screenshot and returns their bounding box (exclusive right and bottom). */
async function ink(match: 'lit' | 'white' | 'red' | 'green' = 'lit', width = W, height = H, target = page): Promise<Ink> {
  const png = (await screenshot(target, width, height)).toString('base64');
  return target.evaluate(async ({ png, match }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: image.width, height: image.height });
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const box = { count: 0, left: image.width, top: image.height, right: 0, bottom: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      const hit = match === 'lit' ? Math.max(r, g, b) > 127
        : match === 'white' ? Math.min(r, g, b) > 127
        : match === 'red' ? r > 127 && g < 100 && b < 100
        : g > 127 && r < 100 && b < 100;
      if (!hit) continue;
      const x = (i / 4) % image.width;
      const y = Math.floor(i / 4 / image.width);
      box.count++;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x + 1);
      box.bottom = Math.max(box.bottom, y + 1);
    }
    return box;
  }, { png, match });
}

const within = (actual: number, expected: number, tolerance = 1.5) =>
  expect(Math.abs(actual - expected), `got ${actual}, expected ${expected} ±${tolerance}`).toBeLessThanOrEqual(tolerance);

const fontFaces = () => page.evaluate(() => [...document.fonts].map((f) => f.status));

describe('timing', () => {
  it('shows a caption on [startFrame, startFrame + durationFrames) only', async () => {
    await mount(page, captioned([caption({ startFrame: 10, durationFrames: 5 })]));
    for (const [frame, shown] of [[0, false], [9, false], [10, true], [14, true], [15, false], [59, false], [10, true]] as const) {
      await show(page, frame);
      expect((await ink()).count > 0, `frame ${frame}`).toBe(shown);
    }
  });

  it('keeps captions with a repeated ID apart', async () => {
    await mount(page, captioned([caption({ durationFrames: 5 }), caption({ startFrame: 5, durationFrames: 5, y: 300 })]));
    expect((await ink()).bottom).toBeLessThan(200);
    await show(page, 5);
    expect((await ink()).top).toBeGreaterThan(300);
  });
});

describe('layout', () => {
  it.each([8, 20, 40, 72, 160])('places a %s px line in its box, centered', async (size) => {
    await mount(page, captioned([caption({ text: 'H', fontSize: size, y: 100 })]));
    const box = await ink();
    within(box.top, 100 + capTop(size));
    within(box.bottom, 100 + capBottom(size));
    within((box.left + box.right) / 2, W / 2);
  });

  it('draws the largest size', async () => {
    await mount(page, captioned([caption({ text: 'I', fontSize: 512, y: -100 })]));
    const box = await ink();
    within(box.top, -100 + capTop(512));
    within((box.left + box.right) / 2, W / 2);
  });

  it('centers each line, also one wider than the stage', async () => {
    await mount(page, captioned([caption({ text: 'H\nHHH' })]));
    const box = await ink();
    within(box.top, 100 + capTop(40));
    within(box.bottom, 150 + capBottom(40));
    within((box.left + box.right) / 2, W / 2);
    await mount(page, captioned([caption({ text: 'HHHHHHHHHHHHHHHHHHHHHHHHH', fontSize: 60 })]));
    const wide = await ink();
    expect([wide.left < 10, wide.right > W - 10]).toEqual([true, true]);
  });

  it('breaks only at newlines, keeping empty lines and spaces, up to 6 lines', async () => {
    await mount(page, captioned([caption({ text: 'H\nH\nH\nH\nH\nH', y: 0 })]));
    const six = await ink();
    within(six.top, capTop(40));
    within(six.bottom, 5 * 50 + capBottom(40));
    await mount(page, captioned([caption({ text: 'H\n\nH' })]));
    within((await ink()).bottom, 100 + 2 * 50 + capBottom(40));
    // No wrapping: a long line with spaces stays one line.
    await mount(page, captioned([caption({ text: 'HH HH HH HH HH HH HH HH' })]));
    within((await ink()).bottom, 100 + capBottom(40));
    // Leading spaces take part in the centering.
    await mount(page, captioned([caption({ text: '    H' })]));
    expect((await ink()).left).toBeGreaterThan(W / 2);
  });

  it('follows the output scale', async () => {
    await mount(page, captioned([caption({ text: 'H', y: 100 })]), { scale: 2 });
    const box = await ink('lit', 400, 800);
    within(box.top, 2 * (100 + capTop(40)), 2);
    within(box.bottom, 2 * (100 + capBottom(40)), 2);
  });
});

describe('color and outline', () => {
  it('draws the outline fontSize / 12 outside the glyphs, behind the fill', async () => {
    const spec = (extra: object) => captioned([caption({ text: 'H', fontSize: 120, ...extra })]);
    await mount(page, spec({}));
    const plain = await ink('white');
    await mount(page, spec({ outlineColor: '#FF0000' }));
    const fillBox = await ink('white');
    const red = await ink('red');
    // The fill is not eaten by the outline.
    expect(Math.abs(fillBox.count - plain.count) / plain.count).toBeLessThan(0.02);
    within(red.left, plain.left - 10);
    within(red.right, plain.right + 10);
    within(red.top, plain.top - 10);
    within(red.bottom, plain.bottom + 10);
    // Round joins: the corner of the outline is cut off.
    near((await pixels(page, [[red.left, red.top]]))[0]!, [0, 0, 0]);
  });

  it('draws every outline of a caption before its fills', async () => {
    // At 1.25 line height the outline of an accent can reach the line above; the fill stays on top.
    await mount(page, captioned([caption({ text: 'g\nÉ', fontSize: 96, outlineColor: '#FF0000', y: 40 })]));
    const both = await ink('white');
    await mount(page, captioned([caption({ text: 'g\nÉ', fontSize: 96, y: 40 })]));
    expect(Math.abs(both.count - (await ink('white')).count) / both.count).toBeLessThan(0.02);
  });

  it('applies alpha to the caption as one group', async () => {
    await mount(page, captioned([caption({ text: 'I', fontSize: 160, color: '#FFFFFF80' })]));
    const box = await ink('lit');
    expect(box.count).toBeGreaterThan(0);
    near((await pixels(page, [[Math.floor((box.left + box.right) / 2), Math.floor((box.top + box.bottom) / 2)]]))[0]!, [128, 128, 128]);
  });
});

function near(actual: Rgb, expected: number[], tolerance = 2) {
  const off = actual.some((v, i) => Math.abs(v - expected[i]!) > tolerance);
  expect(off, `got ${actual}, expected ${expected} ±${tolerance}`).toBe(false);
}

/** A point inside the left stem of a centered 160 px "H" whose line box starts at y = 100. */
async function insideStem(): Promise<[number, number]> {
  const box = await ink('lit');
  return [box.left + 8, Math.floor((box.top + box.bottom) / 2)];
}

describe('order and screen space', () => {
  const big = (extra: object = {}) => caption({ text: 'H', fontSize: 160, ...extra });

  it('draws captions above every plane, whatever its blur, blend or opacity', async () => {
    await mount(page, captioned([big()]));
    const at = await insideStem();
    await mount(page, captioned([big()], { planes: [
      plane('a', [fill('red', 100, 200, 600, 1200, '#ff0000')], { blur: 6 }),
      plane('b', [fill('green', 100, 200, 200, 400, '#00ff00')], { blendMode: 'screen', role: 'overlay' }),
    ] }));
    near((await pixels(page, [at]))[0]!, [255, 255, 255]);
    near((await pixels(page, [[5, 5]]))[0]!, [255, 255, 0]);
  });

  it('draws captions in list order', async () => {
    await mount(page, captioned([big()]));
    const at = await insideStem();
    for (const [first, second, expected] of [['#FF0000', '#00FF00', [0, 255, 0]], ['#00FF00', '#FF0000', [255, 0, 0]]] as const) {
      await mount(page, captioned([big({ id: 'one', color: first }), big({ id: 'two', color: second })]));
      near((await pixels(page, [at]))[0]!, [...expected]);
    }
  });

  it('is not moved or scaled by the camera or parallax', async () => {
    await mount(page, captioned([caption({ text: 'Halo\ndunia', outlineColor: '#000000' })], {
      planes: [plane('far', [fill('f', 30, 30, 10, 10, '#ff0000')], { parallax: 0.5 })],
      cues: [
        { id: 'z', type: 'tween', target: { camera: true }, property: 'zoom', startFrame: 0, durationFrames: 20, to: 3, easing: 'linear' },
        { id: 'x', type: 'tween', target: { camera: true }, property: 'x', startFrame: 0, durationFrames: 20, to: 190, easing: 'linear' },
      ],
    }));
    const first = await ink('white');
    for (const frame of [5, 20, 40]) {
      await show(page, frame);
      expect(await ink('white'), `frame ${frame}`).toEqual(first);
    }
  });
});

describe('transitions', () => {
  it('lies under the fade layer at both ends', async () => {
    await mount(page, captioned([caption({ text: 'H', fontSize: 160 })], {}, (d) => {
      d.manifest.scenes[0].transitionIn = { type: 'fade', durationFrames: 4 };
      d.manifest.scenes[0].transitionOut = { type: 'fade', durationFrames: 4 };
    }));
    await show(page, 10);
    const at = await insideStem();
    for (const [frame, value] of [[0, 0], [1, 64], [2, 128], [10, 255], [56, 191], [58, 64], [59, 0]] as const) {
      await show(page, frame);
      near((await pixels(page, [at]))[0]!, [value, value, value]);
    }
  });
});

describe('fonts and glyphs', () => {
  /** `sceneOne: false` when only another scene has the problem, which mountScene cannot see. */
  const failure = async (spec: Record<string, string>, sceneOne = true) => {
    if (sceneOne) await expect(mount(page, spec)).rejects.toThrow();
    await page.evaluate(() => { (window as any).renderer?.destroy(); });
    const result = await page.evaluate(async (packageFiles) => {
      const w = window as any;
      const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      try {
        const pkg = await w.cas.loadPackage(new Map(Object.entries(packageFiles).map(([p, b]) => [p, bytes(b as string)])));
        await w.cas.createPlayer(document.getElementById('host'), pkg);
        return { code: 'none', message: '' };
      } catch (error: any) {
        return { code: error.code as string, message: error.message as string };
      }
    }, spec);
    // Nothing half mounted and no font left behind.
    expect(await page.locator('#host > *').count()).toBe(0);
    expect(await fontFaces()).toEqual([]);
    return result;
  };

  it('rejects a package whose caption font is not listed', async () => {
    const { code, message } = await failure(captioned([caption({ fontAssetId: 'font-b' })]));
    expect(code).toBe('PACKAGE_INVALID');
    expect(message).toContain('captions/0/fontAssetId');
  });

  it('rejects a package whose font file is absent', async () => {
    const spec = captioned([caption()]);
    delete spec[FONT_PATH];
    expect((await failure(spec)).message).toContain('REF_FILE_MISSING');
  });

  it.each<[string, Buffer]>([
    ['not a font', Buffer.from('not a real font')],
    ['truncated', OSWALD.subarray(0, 2000)],
  ])('reports an unusable font file: %s', async (_name, bytes) => {
    const { code, message } = await failure(captioned([caption()], {}, undefined, Buffer.from(bytes)));
    expect(code).toBe('ASSET_INVALID');
    expect(message).toContain('font-a');
  });

  it.each([['Ж', 'U+0416'], ['😱', 'U+1F631'], ['\t', 'U+0009'], ['中', 'U+4E2D']])(
    'reports a missing glyph instead of using another font: %s', async (character, codePoint) => {
      // Also on a later caption, so the error comes at load and not in the middle of playback.
      const { code, message } = await failure(captioned([caption(), caption({ id: 'late', startFrame: 50, durationFrames: 5, text: `ok ${character}` })]));
      expect(code).toBe('GLYPH_MISSING');
      expect(message).toContain(codePoint);
      expect(message).toContain('"late"');
    });

  it('finds a missing glyph in a scene that is not shown first', async () => {
    const { code } = await failure(captioned([], {}, (d) => { d.scenes[1].captions = [caption({ text: 'Ж', durationFrames: 10 })]; }), false);
    expect(code).toBe('GLYPH_MISSING');
  });

  it('has the font loaded when mount resolves, and frees it on destroy', async () => {
    await mount(page, captioned([caption()]));
    expect(await fontFaces()).toEqual(['loaded']);
    const immediately = await screenshot(page);
    await page.waitForTimeout(300);
    expect((await screenshot(page)).equals(immediately)).toBe(true);
    await page.evaluate(() => (window as any).renderer.destroy());
    expect(await fontFaces()).toEqual([]);
  });

  it('is not changed by page styles', async () => {
    await mount(page, captioned([caption({ text: 'Halo', outlineColor: '#FF0000' })]));
    const before = await screenshot(page);
    const style = await page.addStyleTag({ content: 'text{fill:green;font-family:serif;letter-spacing:9px;font-weight:100}svg,g{display:none;transform:scale(2)}' });
    expect((await screenshot(page)).equals(before)).toBe(true);
    await style.evaluate((n) => (n as Element).remove());
  });

  it('rejects a state with a caption of another scene', async () => {
    await mount(page, captioned([caption()]));
    expect(await page.evaluate(() => {
      const w = window as any;
      const state = w.cas.evaluate(w.pkg.scene('scene-001'), w.pkg.characters, 0);
      try { w.renderer.render({ ...state, captions: [{ ...state.captions[0], text: 'lain' }] }); return 'none'; } catch (e: any) { return e.code; }
    })).toBe('STATE_MISMATCH');
  });
});

describe('determinism and playback', () => {
  const two = () => captioned(
    [caption({ id: 'a', text: 'Satu\ndua', outlineColor: '#000000', startFrame: 5, durationFrames: 30 })],
    { background: '#203040', planes: [plane('p', [fill('f', 100, 130, 150, 90, '#884422', { rotation: 9 })])] },
    (d) => {
      // Scene 2 reuses the font with another text; scene 3, added below, has no caption.
      d.scenes[1].captions = [caption({ id: 'b', text: 'Tiga', color: '#FFFF00', y: 250, durationFrames: 10 })];
      d.manifest.scenes.push({ id: 'scene-003', path: 'scenes/scene-003.json' });
    },
  );

  /** files() writes two scene documents, so the third is added here. */
  const threeScenes = () => {
    const spec = two();
    const scene = JSON.parse(Buffer.from(spec['scenes/scene-002.json']!, 'base64').toString());
    spec['scenes/scene-003.json'] = Buffer.from(JSON.stringify({ ...scene, id: 'scene-003', captions: [], cues: [] })).toString('base64');
    return spec;
  };

  const start = async (spec: Record<string, string>) => {
    await page.evaluate(async (packageFiles) => {
      const w = window as any;
      const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      w.pkg = await w.cas.loadPackage(new Map(Object.entries(packageFiles).map(([p, b]) => [p, bytes(b as string)])));
      let now = 0;
      let pending: (() => void)[] = [];
      w.advance = (ms: number) => { now += ms; const due = pending; pending = []; due.forEach((f) => f()); };
      const clock = { now: () => now, requestFrame: (f: () => void) => pending.push(f), cancelFrame: () => { pending = []; } };
      w.player = await w.cas.createPlayer(document.getElementById('host'), w.pkg, { clock });
    }, spec);
  };
  const run = (script: string) => page.evaluate(script);

  it('gives the same pixels on play, pause, any seek and a fresh mount, with nothing left over between scenes', async () => {
    const spec = threeScenes();
    await start(spec);
    expect(await fontFaces()).toEqual(['loaded']);
    const frames = [0, 5, 20, 35, 60, 70, 90];
    const first = new Map<number, Buffer>();
    for (const frame of frames) {
      await run(`player.seek(${frame})`);
      first.set(frame, await screenshot(page));
    }
    for (const frame of [90, 20, 60, 5, 0, 70, 35, 20, 20]) {
      await run(`player.seek(${frame})`);
      expect((await screenshot(page)).equals(first.get(frame)!), `seek ${frame}`).toBe(true);
    }
    // Scene 3 has no caption: nothing from scene 2 stays.
    await run('player.seek(60)');
    expect((await ink()).count).toBeGreaterThan(0);
    await run('player.seek(90)');
    expect((await ink()).count).toBe(0);

    await run('player.seek(0); player.play(); advance(20 * 1000 / 30); player.pause()');
    expect(await run('player.getState().frame')).toBe(20);
    expect((await screenshot(page)).equals(first.get(20)!)).toBe(true);
    await run('player.play(); advance(40 * 1000 / 30)');
    expect((await screenshot(page)).equals(first.get(60)!)).toBe(true);

    await run('player.destroy()');
    expect(await fontFaces()).toEqual([]);
    await start(spec);
    await run('player.seek(20)');
    expect((await screenshot(page)).equals(first.get(20)!)).toBe(true);
  });

  it('draws a package without captions and loads no font', async () => {
    await mount(page, files({ planes: [plane('p', [fill('f', 100, 200, 50, 50, '#ff0000')])] }));
    expect(await fontFaces()).toEqual([]);
    expect(await page.locator('[data-caption]').count()).toBe(0);
    near((await pixels(page, [[100, 200]]))[0]!, [255, 0, 0]);
  });
});
