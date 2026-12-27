/**
 * Captions in screen space (PACKAGE_SPEC section 12). Each caption is one SVG built at
 * mount; drawing a frame only shows or hides it, so nothing depends on earlier frames.
 * SVG is used for the outline: round joins keep it exactly fontSize / 12 outside the glyphs.
 */
import type { Caption } from '@cas/contracts';
import type { AssetResolver } from '../assets.js';
import { RuntimeError } from '../errors.js';
import { acquireFont, type LoadedFont } from './fonts.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Page CSS must not reach the text. */
const RESET = 'all:initial;';

export interface CaptionLayer {
  /** Shows exactly these captions of the scene. */
  show(captions: readonly Readonly<Caption>[]): void;
  destroy(): void;
}

function assertGlyphs(caption: Caption, font: LoadedFont): void {
  for (const character of caption.text) {
    const codePoint = character.codePointAt(0)!;
    if (character === '\n' || font.info.has(codePoint)) continue;
    const hex = codePoint.toString(16).toUpperCase().padStart(4, '0');
    throw new RuntimeError('GLYPH_MISSING', `Caption "${caption.id}": font asset "${caption.fontAssetId}" has no glyph for U+${hex}`);
  }
}

function captionNode(document: Document, caption: Caption, font: LoadedFont, width: number, height: number): SVGSVGElement {
  const create = <K extends keyof SVGElementTagNameMap>(name: K, style: string) => {
    const node = document.createElementNS(SVG_NS, name);
    node.style.cssText = `${RESET}${style}`;
    return node;
  };

  const svg = create('svg', `display:block;position:absolute;left:0;top:0;overflow:visible;width:${width}px;height:${height}px;`);
  svg.setAttribute('data-caption', caption.id);

  const { fontSize } = caption;
  const lineHeight = 1.25 * fontSize;
  const { ascender, descender, unitsPerEm } = font.info;
  // The ascent to descent span is centered in the line box, as CSS does.
  const baseline = lineHeight / 2 + ((ascender + descender) * fontSize) / (2 * unitsPerEm);

  const textStyle = `display:inline;font-family:"${font.family}";font-size:${fontSize}px;font-synthesis:none;`
    + 'font-kerning:normal;text-rendering:geometricPrecision;text-anchor:middle;white-space:pre;';
  const lines = (paint: string) => {
    const group = create('g', 'display:inline;');
    caption.text.split('\n').forEach((line, i) => {
      const text = create('text', `${textStyle}${paint}`);
      text.setAttribute('x', String(width / 2));
      text.setAttribute('y', String(caption.y + i * lineHeight + baseline));
      text.textContent = line;
      group.append(text);
    });
    svg.append(group);
    return group;
  };

  // All outlines first, then all fills: one caption is one group.
  const outline = caption.outlineColor;
  if (outline !== undefined) {
    // The stroke is centered on the glyph edge, so half of it lies outside.
    lines(`fill:${outline};stroke:${outline};stroke-width:${fontSize / 6}px;stroke-linejoin:round;`);
  }
  const color = caption.color.slice(0, 7);
  const fill = lines(`fill:${color};stroke:none;`);
  // Alpha is applied to the finished group, so touching glyphs do not add up.
  if (caption.color.length === 9) fill.style.opacity = String(parseInt(caption.color.slice(7), 16) / 255);
  return svg;
}

/**
 * Loads the referenced fonts, checks every character and appends the captions to
 * `parent` in list order, hidden. Throws before anything is added if one cannot be drawn.
 */
export async function createCaptionLayer(
  parent: HTMLElement,
  assets: AssetResolver,
  captions: readonly Readonly<Caption>[],
  stage: { readonly width: number; readonly height: number },
): Promise<CaptionLayer> {
  const document = parent.ownerDocument;
  const fonts = new Map<string, LoadedFont>();
  const release = () => fonts.forEach((font) => font.release());

  try {
    for (const { fontAssetId } of captions) {
      if (!fonts.has(fontAssetId)) fonts.set(fontAssetId, await acquireFont(document, assets, fontAssetId));
    }
    for (const caption of captions) assertGlyphs(caption, fonts.get(caption.fontAssetId)!);

    // Caption IDs need not be unique, so captions are told apart by their content.
    const entries = captions.map((caption) => {
      const node = captionNode(document, caption, fonts.get(caption.fontAssetId)!, stage.width, stage.height);
      node.style.display = 'none';
      return { key: JSON.stringify(caption), node };
    });
    parent.append(...entries.map((e) => e.node));

    return Object.freeze({
      show(visible: readonly Readonly<Caption>[]) {
        const keys = visible.map((caption) => JSON.stringify(caption));
        // `visible` keeps the scene's list order.
        let next = 0;
        for (const { key, node } of entries) {
          const shown = keys[next] === key;
          if (shown) next++;
          node.style.display = shown ? 'block' : 'none';
        }
        if (next !== keys.length) {
          throw new RuntimeError('STATE_MISMATCH', `RenderState does not belong to this scene: caption "${visible[next]!.id}"`);
        }
      },
      destroy() {
        release();
      },
    });
  } catch (error) {
    release();
    throw error;
  }
}
