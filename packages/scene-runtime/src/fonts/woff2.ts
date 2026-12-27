/**
 * Reads single tables from a WOFF2 file (https://www.w3.org/TR/WOFF2/). Only tables
 * that WOFF2 stores unchanged can be read; glyf, loca and hmtx may be transformed.
 * Every read is bounds checked: bad input throws, it never reads past the data.
 */
import { decompress } from 'brotli/decompress.js';

/** PACKAGE_SPEC section 16: declared decompressed size of a WOFF2 file. */
const MAX_DECOMPRESSED = 50 * 1_048_576;
const HEADER = 48;
const COLLECTION = 0x74746366; // ttcf

/** The known table tags of WOFF2 section 4.1, in index order. */
const TAGS = ('cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX '
  + 'vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar '
  + 'hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill').match(/.{4} ?/g)!.map((tag) => tag.slice(0, 4));

interface Entry { readonly tag: string; readonly offset: number; readonly length: number; readonly transformed: boolean }

export function woff2Tables(bytes: Uint8Array, wanted: readonly string[]): Map<string, DataView> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < HEADER || view.getUint32(0) !== 0x774f4632) throw new Error('not a WOFF2 file');
  if (view.getUint32(4) === COLLECTION) throw new Error('font collections are not supported');
  const numTables = view.getUint16(12);
  const compressedSize = view.getUint32(20);

  let position = HEADER;
  const byte = () => view.getUint8(position++);
  /** UIntBase128 of section 3.1. */
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const next = byte();
      if (i === 0 && next === 0x80) break;
      value = value * 128 + (next & 0x7f);
      if (value > 0xffffffff) break;
      if ((next & 0x80) === 0) return value;
    }
    throw new Error('bad table directory');
  };

  const entries: Entry[] = [];
  let total = 0;
  for (let i = 0; i < numTables; i++) {
    const flags = byte();
    const index = flags & 0x3f;
    const tag = index < 63 ? TAGS[index]! : String.fromCharCode(byte(), byte(), byte(), byte());
    const version = flags >> 6;
    const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    const originalLength = base128();
    const length = transformed ? base128() : originalLength;
    entries.push({ tag, offset: total, length, transformed });
    total += length;
    if (total > MAX_DECOMPRESSED) throw new Error('decompressed size is over 50 MB');
  }

  if (position + compressedSize > bytes.byteLength) throw new Error('compressed data is truncated');
  // The output buffer is exactly `total` bytes, so more data than declared is an error.
  const data = decompress(bytes.subarray(position, position + compressedSize), total);
  if (data.byteLength !== total) throw new Error('decompressed size does not match the table directory');

  return new Map(wanted.map((tag) => {
    const entry = entries.find((e) => e.tag === tag);
    if (!entry || entry.transformed) throw new Error(`table "${tag}" is missing`);
    return [tag, new DataView(data.buffer, data.byteOffset + entry.offset, entry.length)];
  }));
}
