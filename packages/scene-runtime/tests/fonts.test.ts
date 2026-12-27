/** The WOFF2 reader behind the caption glyph check (TEST_PLAN F-cases of A3). */
import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseFont } from '../src/fonts/font.js';

const oswald = new Uint8Array(readFileSync(new URL('../../../cas-first-horror/fonts/oswald-latin-600-normal.woff2', import.meta.url)));
const code = (character: string) => character.codePointAt(0)!;

const u16 = (...values: number[]) => values.flatMap((v) => [(v >> 8) & 0xff, v & 0xff]);
const u32 = (...values: number[]) => values.flatMap((v) => u16(v >>> 16, v & 0xffff));
/** UIntBase128, enough for the small tables built here. */
const base128 = (v: number) => (v < 128 ? [v] : [0x80 | (v >> 7), v & 0x7f]);

/** A WOFF2 file holding only the three tables the reader uses. */
function woff2(subtable: number[], platform = [3, 10], flavor = 0x00010000): Uint8Array {
  const cmap = [...u16(0, 1, ...platform), ...u32(12), ...subtable];
  const head = [...u16(0, 0, 0, 0, 0, 0, 0, 0, 0), ...u16(1000), ...u16(...Array<number>(17).fill(0))];
  const hhea = [...u16(1, 0, 800, -200 & 0xffff), ...u16(...Array<number>(14).fill(0))];
  const tables = [cmap, head, hhea];
  // Known tag indexes: cmap 0, head 1, hhea 2. Transform version 0 means unchanged.
  const directory = tables.flatMap((table, index) => [index, ...base128(table.length)]);
  const data = brotliCompressSync(Buffer.from(tables.flat()));
  return new Uint8Array([
    ...u32(0x774f4632, flavor, 48 + directory.length + data.length), ...u16(tables.length, 0), ...u32(0, data.length),
    ...u16(1, 0), ...u32(0, 0, 0, 0, 0), ...directory, ...data,
  ]);
}

describe('parseFont with the sample font', () => {
  // The numbers and the coverage were compared with fontTools when this was written.
  it('reads the metrics and the character map', () => {
    const font = parseFont(oswald);
    expect([font.unitsPerEm, font.ascender, font.descender]).toEqual([1000, 1193, -289]);
    for (const c of 'AZaz09 .,éÀñüçÚ—’…') expect(font.has(code(c)), c).toBe(true);
    for (const c of ['Ж', 'α', '中', '😱', '\t', '\u0378']) expect(font.has(code(c)), JSON.stringify(c)).toBe(false);
    let mapped = 0;
    for (let c = 0; c <= 0x10ffff; c++) if (font.has(c)) mapped++;
    expect(mapped).toBe(225);
  });
});

describe('cmap formats', () => {
  const has = (subtable: number[], platform?: number[]) => {
    const font = parseFont(woff2(subtable, platform));
    return (c: number) => font.has(c);
  };

  it('format 0', () => {
    const glyphs = Array<number>(256).fill(0);
    glyphs[65] = 3;
    const check = has([...u16(0, 262, 0), ...glyphs], [0, 3]);
    expect([65, 66, 300].map(check)).toEqual([true, false, false]);
  });

  it('format 4, with deltas and a glyph array that maps to .notdef', () => {
    // Segments: 65..66 by delta, 70..71 by array (71 -> glyph 0), then the end marker.
    const check = has([
      ...u16(4, 0, 0, 6, 0, 0, 0), ...u16(66, 71, 0xffff, 0), ...u16(65, 70, 0xffff),
      ...u16((-60) & 0xffff, 0, 1), ...u16(0, 4, 0), ...u16(9, 0),
    ], [3, 1]);
    expect([64, 65, 66, 67, 70, 71, 72, 0xffff, 0x10041].map(check)).toEqual([false, true, true, false, true, false, false, false, false]);
  });

  it('format 6', () => {
    const check = has(u16(6, 14, 0, 65, 2, 5, 0), [0, 3]);
    expect([64, 65, 66, 67].map(check)).toEqual([false, true, false, false]);
  });

  it('format 12, beyond the basic plane', () => {
    const check = has([...u16(12, 0), ...u32(28, 0, 1, 0x1f600, 0x1f601, 4)]);
    expect([0x1f5ff, 0x1f600, 0x1f601, 0x1f602].map(check)).toEqual([false, true, true, false]);
  });
});

describe('unusable input throws', () => {
  const valid = woff2(u16(6, 12, 0, 65, 1, 5));
  const change = (at: number, ...bytes: number[]) => {
    const copy = valid.slice();
    copy.set(bytes, at);
    return copy;
  };

  it.each<[string, Uint8Array, RegExp]>([
    ['not WOFF2', new TextEncoder().encode('not a real font'), /not a WOFF2/],
    ['a collection', woff2(u16(6, 12, 0, 65, 1, 5), [3, 1], 0x74746366), /collections/],
    ['truncated', valid.slice(0, valid.length - 4), /truncated/],
    ['an unknown cmap format', woff2(u16(2, 0)), /format 2/],
    ['a symbol font', woff2(u16(6, 12, 0, 65, 1, 5), [3, 0]), /no Unicode/],
    ['a huge declared table', change(48, 0, 0x8f, 0xff, 0xff, 0xff, 0x7f), /over 50 MB|table directory/],
  ])('%s', (_name, bytes, message) => {
    expect(() => parseFont(bytes)).toThrow(message);
  });
});
