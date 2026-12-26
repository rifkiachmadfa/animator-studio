/**
 * Turns package assets into object URLs for <img>. Package SVG is never inlined: as an
 * image document it cannot run script or load external files, and its IDs cannot collide.
 */
import { RuntimeError } from '../errors.js';
import type { ResolvedAsset } from '../assets.js';

export interface ViewBox { readonly width: number; readonly height: number }

export interface Media {
  readonly url: string;
  /** SVG only. */
  readonly viewBox?: ViewBox;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function prepareSvg(asset: ResolvedAsset): { blob: Blob; viewBox: ViewBox } {
  const fail = (reason: string) => new RuntimeError('ASSET_INVALID', `SVG asset "${asset.id}" ${reason}`);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(asset.bytes);
  } catch {
    throw fail('is not UTF-8');
  }
  const document = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = document.documentElement;
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg' || document.getElementsByTagName('parsererror').length > 0) {
    throw fail('is not a well-formed SVG document');
  }

  const declared = root.getAttribute('viewBox');
  const numbers = declared === null
    ? [0, 0, Number(root.getAttribute('width')), Number(root.getAttribute('height'))]
    : declared.trim().split(/[\s,]+/).map(Number);
  const [minX, minY, width, height] = numbers;
  if (numbers.length !== 4 || !numbers.every(Number.isFinite) || !(width! > 0) || !(height! > 0)) {
    throw fail('needs a viewBox');
  }

  // The element box decides the size on stage, so the intrinsic size follows the viewBox.
  root.setAttribute('viewBox', `${minX} ${minY} ${width} ${height}`);
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  root.setAttribute('preserveAspectRatio', 'none');
  const blob = new Blob([new XMLSerializer().serializeToString(document)], { type: asset.mimeType });
  return { blob, viewBox: { width: width!, height: height! } };
}

export function createMedia(asset: ResolvedAsset): Media {
  if (asset.type !== 'svg') return { url: URL.createObjectURL(new Blob([asset.bytes], { type: asset.mimeType })) };
  const { blob, viewBox } = prepareSvg(asset);
  return { url: URL.createObjectURL(blob), viewBox };
}
