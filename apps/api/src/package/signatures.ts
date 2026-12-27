/** Binary signatures of PACKAGE_SPEC section 16. WAV is checked by the document validator. */
import { MAX_FONT_DECOMPRESSED, MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE } from './limits.js';

export interface SignatureProblem { code: string; message: string }

const bad = (message: string): SignatureProblem => ({ code: 'ASSET_SIGNATURE', message });
const size = (width: number, height: number): SignatureProblem | undefined =>
  width < 1 || height < 1 || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS
    ? { code: 'LIMIT_IMAGE_SIZE', message: `Image is ${width}×${height}` }
    : undefined;

function png(b: Buffer): SignatureProblem | undefined {
  if (b.length < 45 || b.toString('hex', 0, 8) !== '89504e470d0a1a0a' || b.toString('latin1', 12, 16) !== 'IHDR' || b.readUInt32BE(8) !== 13) return bad('Not a PNG');
  for (let at = 8; at + 12 <= b.length; ) {
    const length = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    if (['acTL', 'iCCP', 'gAMA', 'cHRM', 'eXIf'].includes(type)) return bad(`PNG chunk ${type} is not allowed`);
    at += 12 + length;
    if (type === 'IEND') return at === b.length ? size(b.readUInt32BE(16), b.readUInt32BE(20)) : bad('Data after IEND');
  }
  return bad('PNG does not end at IEND');
}

function webp(b: Buffer): SignatureProblem | undefined {
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP' || b.readUInt32LE(4) + 8 !== b.length) return bad('Not a WebP, or wrong size');
  const sizes: [number, number][] = [];
  for (let at = 12; at < b.length; ) {
    if (at + 8 > b.length) return bad('Damaged WebP chunk');
    const type = b.toString('latin1', at, at + 4);
    const length = b.readUInt32LE(at + 4);
    const data = b.subarray(at + 8, at + 8 + length);
    if (data.length !== length) return bad('Damaged WebP chunk');
    if (['ANIM', 'ANMF', 'ICCP', 'EXIF'].includes(type)) return bad(`WebP chunk ${type} is not allowed`);
    if (type === 'VP8X' && length >= 10) sizes.push([data.readUIntLE(4, 3) + 1, data.readUIntLE(7, 3) + 1]);
    if (type === 'VP8 ' && length >= 10) sizes.push([data.readUInt16LE(6) & 0x3fff, data.readUInt16LE(8) & 0x3fff]);
    if (type === 'VP8L' && length >= 5) sizes.push([(data.readUInt32LE(1) & 0x3fff) + 1, ((data.readUInt32LE(1) >>> 14) & 0x3fff) + 1]);
    at += 8 + length + (length % 2);
  }
  if (sizes.length === 0) return bad('WebP has no image data');
  return sizes.map(([w, h]) => size(w, h)).find(Boolean);
}

function woff2(b: Buffer): SignatureProblem | undefined {
  if (b.length < 48 || b.toString('latin1', 0, 4) !== 'wOF2' || b.readUInt32BE(8) !== b.length) return bad('Not a WOFF2, or wrong length');
  if (b.readUInt32BE(16) > MAX_FONT_DECOMPRESSED) return { code: 'LIMIT_FONT_SIZE', message: 'Font is too large when decompressed' };
  return undefined;
}

export function checkSignature(path: string, bytes: Uint8Array): SignatureProblem | undefined {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (path.endsWith('.png')) return png(b);
  if (path.endsWith('.webp')) return webp(b);
  if (path.endsWith('.woff2')) return woff2(b);
  return undefined;
}
