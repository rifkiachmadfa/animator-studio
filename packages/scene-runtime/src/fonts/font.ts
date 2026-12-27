/**
 * What captions need from a font and the browser does not tell: which characters it has
 * (PACKAGE_SPEC section 12, no fallback) and the metrics that place the baseline.
 */
import { woff2Tables } from './woff2.js';

export interface FontInfo {
  readonly unitsPerEm: number;
  /** hhea ascender and descender in font units; descender is negative below the baseline. */
  readonly ascender: number;
  readonly descender: number;
  /** True when the font maps the code point to a glyph other than .notdef. */
  has(codePoint: number): boolean;
}

/** Unicode subtables, best first, as platform.encoding. */
const PREFERRED = ['3.10', '0.6', '0.4', '3.1', '0.3', '0.2', '0.1', '0.0'];

function glyphLookup(table: DataView, at: number): (codePoint: number) => number {
  const u16 = (offset: number) => table.getUint16(at + offset);
  const u32 = (offset: number) => table.getUint32(at + offset);
  const format = u16(0);

  if (format === 0) return (c) => (c < 256 ? table.getUint8(at + 6 + c) : 0);

  if (format === 4) {
    const size = u16(6); // segCount * 2
    return (c) => {
      if (c > 0xffff) return 0;
      for (let i = 0; i < size; i += 2) {
        if (u16(14 + i) < c) continue;
        const start = u16(16 + size + i);
        if (start > c) return 0;
        const delta = u16(16 + 2 * size + i);
        const rangeAt = 16 + 3 * size + i;
        const range = u16(rangeAt);
        if (range === 0) return (c + delta) & 0xffff;
        const glyph = u16(rangeAt + range + 2 * (c - start));
        return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
      }
      return 0;
    };
  }

  if (format === 6) {
    const first = u16(6);
    const count = u16(8);
    return (c) => (c >= first && c < first + count ? u16(10 + 2 * (c - first)) : 0);
  }

  if (format === 12) {
    const groups = u32(12);
    return (c) => {
      for (let i = 0; i < groups; i++) {
        const group = 16 + 12 * i;
        if (c >= u32(group) && c <= u32(group + 4)) return u32(group + 8) + (c - u32(group));
      }
      return 0;
    };
  }

  throw new Error(`cmap format ${format} is not supported`);
}

function unicodeGlyphs(cmap: DataView): (codePoint: number) => number {
  const subtables = new Map<string, number>();
  for (let i = 0; i < cmap.getUint16(2); i++) {
    const record = 4 + 8 * i;
    subtables.set(`${cmap.getUint16(record)}.${cmap.getUint16(record + 2)}`, cmap.getUint32(record + 4));
  }
  const chosen = PREFERRED.find((key) => subtables.has(key));
  if (chosen === undefined) throw new Error('no Unicode character map');
  return glyphLookup(cmap, subtables.get(chosen)!);
}

/**
 * Advance width of a code point in em (no kerning), for authoring-time line measurement.
 * Throws if the font stores `hmtx` transformed.
 */
export function fontAdvances(bytes: Uint8Array): (codePoint: number) => number {
  const tables = woff2Tables(bytes, ['cmap', 'head', 'hhea', 'hmtx']);
  const glyph = unicodeGlyphs(tables.get('cmap')!);
  const unitsPerEm = tables.get('head')!.getUint16(18);
  const count = tables.get('hhea')!.getUint16(34);
  const hmtx = tables.get('hmtx')!;
  if (unitsPerEm === 0 || count === 0) throw new Error('font metrics are unusable');
  return (codePoint) => hmtx.getUint16(4 * Math.min(glyph(codePoint), count - 1)) / unitsPerEm;
}

/** Throws if the bytes are not a readable WOFF2 font with a Unicode character map. */
export function parseFont(bytes: Uint8Array): FontInfo {
  const tables = woff2Tables(bytes, ['cmap', 'head', 'hhea']);
  const glyph = unicodeGlyphs(tables.get('cmap')!);

  const unitsPerEm = tables.get('head')!.getUint16(18);
  if (unitsPerEm === 0) throw new Error('unitsPerEm is 0');
  const hhea = tables.get('hhea')!;
  return Object.freeze({
    unitsPerEm,
    ascender: hhea.getInt16(4),
    descender: hhea.getInt16(6),
    has: (codePoint: number) => glyph(codePoint) !== 0,
  });
}
