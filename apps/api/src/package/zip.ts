/**
 * Strict in-memory ZIP reader (PACKAGE_SPEC section 16). Nothing is written to disk,
 * so no entry name ever becomes a file system path.
 */
import { promisify } from 'node:util';
import { crc32, inflateRaw } from 'node:zlib';
import { MAX_ENTRIES, MAX_EXPANDED_BYTES, MAX_RATIO, MAX_ZIP_BYTES, maxFileBytes, RATIO_APPLIES_OVER, SafetyError } from './limits.js';

const inflate = promisify(inflateRaw);
const SEGMENT = /^[a-z0-9][a-z0-9._-]*$/;

interface Entry {
  name: string;
  nameBytes: Buffer;
  directory: boolean;
  flags: number;
  method: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
}

const fail = (code: string, message: string, file = ''): never => {
  throw new SafetyError(code, file, message);
};

function checkExtra(extra: Buffer, file: string): void {
  for (let at = 0; at < extra.length; ) {
    if (at + 4 > extra.length) fail('ZIP_STRUCTURE', 'Damaged extra field', file);
    const id = extra.readUInt16LE(at);
    if (id === 0x0001) fail('ZIP_ZIP64', 'ZIP64 is not allowed', file);
    if (id === 0x7075) fail('ZIP_UNICODE_PATH', 'Unicode path extra field is not allowed', file);
    at += 4 + extra.readUInt16LE(at + 2);
    if (at > extra.length) fail('ZIP_STRUCTURE', 'Damaged extra field', file);
  }
}

function checkName(name: string, directory: boolean): void {
  const path = directory ? name.slice(0, -1) : name;
  const bad = () => fail('PATH_INVALID', 'Path is not allowed', name.slice(0, 200));
  if (path === 'README.md' && !directory) return;
  const segments = path.split('/');
  if (path.length > 180 || segments.length > 6 || !segments.every((s) => SEGMENT.test(s))) bad();
  if (directory) return;
  const report = path.startsWith('reports/') && /\.(json|md)$/.test(path);
  if (!report && !/\.(json|svg|png|webp|wav|woff2)$/.test(path)) fail('PATH_EXTENSION', 'File type is not allowed', path);
}

function centralDirectory(zip: Buffer): { entries: Entry[]; start: number } {
  let end = -1;
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 22 - 0xffff); at--) {
    if (zip.readUInt32LE(at) === 0x06054b50 && at + 22 + zip.readUInt16LE(at + 20) === zip.length) {
      end = at;
      break;
    }
  }
  if (end < 0) fail('ZIP_STRUCTURE', 'Not a ZIP file, or data follows the end record');
  if (end >= 20 && zip.readUInt32LE(end - 20) === 0x07064b50) fail('ZIP_ZIP64', 'ZIP64 is not allowed');
  const count = zip.readUInt16LE(end + 10);
  const size = zip.readUInt32LE(end + 12);
  const start = zip.readUInt32LE(end + 16);
  if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) fail('ZIP_ZIP64', 'ZIP64 is not allowed');
  if (zip.readUInt16LE(end + 4) !== 0 || zip.readUInt16LE(end + 6) !== 0 || zip.readUInt16LE(end + 8) !== count) fail('ZIP_MULTIDISK', 'Multi-disk ZIP is not allowed');
  if (count > MAX_ENTRIES) fail('LIMIT_ENTRIES', `More than ${MAX_ENTRIES} entries`);
  if (start + size !== end) fail('ZIP_STRUCTURE', 'Data before the first entry or between directory and end record');

  const entries: Entry[] = [];
  let at = start;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || zip.readUInt32LE(at) !== 0x02014b50) fail('ZIP_STRUCTURE', 'Damaged central directory');
    const nameLength = zip.readUInt16LE(at + 28);
    const extraLength = zip.readUInt16LE(at + 30);
    const next = at + 46 + nameLength + extraLength + zip.readUInt16LE(at + 32);
    if (next > end) fail('ZIP_STRUCTURE', 'Damaged central directory');
    const nameBytes = zip.subarray(at + 46, at + 46 + nameLength);
    const name = nameBytes.toString('latin1');
    const entry: Entry = {
      name,
      nameBytes,
      directory: name.endsWith('/'),
      flags: zip.readUInt16LE(at + 8),
      method: zip.readUInt16LE(at + 10),
      crc: zip.readUInt32LE(at + 16),
      compressed: zip.readUInt32LE(at + 20),
      size: zip.readUInt32LE(at + 24),
      offset: zip.readUInt32LE(at + 42),
    };
    checkName(name, entry.directory);
    if (entry.compressed === 0xffffffff || entry.size === 0xffffffff || entry.offset === 0xffffffff) fail('ZIP_ZIP64', 'ZIP64 is not allowed', name);
    if (zip.readUInt16LE(at + 34) !== 0) fail('ZIP_MULTIDISK', 'Multi-disk ZIP is not allowed', name);
    if (entry.flags & (0x0001 | 0x0040 | 0x2000)) fail('ZIP_ENCRYPTED', 'Encrypted entries are not allowed', name);
    if (entry.method !== 0 && entry.method !== 8) fail('ZIP_METHOD', 'Only store and deflate are allowed', name);
    const kind = (zip.readUInt32LE(at + 38) >>> 16) & 0o170000;
    if (kind !== 0 && kind !== (entry.directory ? 0o040000 : 0o100000)) fail('ZIP_SPECIAL_FILE', 'Symlinks and special files are not allowed', name);
    checkExtra(zip.subarray(at + 46 + nameLength, at + 46 + nameLength + extraLength), name);
    entries.push(entry);
    at = next;
  }
  if (at !== end) fail('ZIP_STRUCTURE', 'Central directory size does not match its entries');
  return { entries, start };
}

function checkNames(entries: readonly Entry[]): void {
  const files = new Set<string>();
  const directories = new Set<string>();
  const seen = new Set<string>();
  for (const entry of entries) {
    const path = (entry.directory ? entry.name.slice(0, -1) : entry.name).toLowerCase();
    const key = entry.directory ? `${path}/` : path;
    if (seen.has(key)) fail('PATH_DUPLICATE', 'Duplicate name', entry.name);
    seen.add(key);
    const segments = path.split('/');
    for (let i = 1; i < segments.length; i++) directories.add(segments.slice(0, i).join('/'));
    (entry.directory ? directories : files).add(path);
  }
  for (const path of files) if (directories.has(path)) fail('PATH_CONFLICT', 'Name is both a file and a directory', path);
}

/** Checks the local header against the central one and returns the data range. */
function locate(zip: Buffer, entry: Entry, limit: number): { from: number; to: number; end: number } {
  const bad = (message: string) => fail('ZIP_HEADER_MISMATCH', message, entry.name);
  const at = entry.offset;
  if (at + 30 > limit || zip.readUInt32LE(at) !== 0x04034b50) bad('Missing local header');
  const nameLength = zip.readUInt16LE(at + 26);
  const extraLength = zip.readUInt16LE(at + 28);
  const from = at + 30 + nameLength + extraLength;
  const to = from + entry.compressed;
  if (to > limit) bad('Entry data runs past the central directory');
  if (zip.readUInt16LE(at + 6) !== entry.flags || zip.readUInt16LE(at + 8) !== entry.method) bad('Flags or method differ');
  if (!zip.subarray(at + 30, at + 30 + nameLength).equals(entry.nameBytes)) bad('Name differs');
  checkExtra(zip.subarray(at + 30 + nameLength, from), entry.name);

  const expected = [entry.crc, entry.compressed, entry.size];
  const local = [14, 18, 22].map((o) => zip.readUInt32LE(at + o));
  if (!(entry.flags & 0x0008)) {
    if (local.some((v, i) => v !== expected[i])) bad('CRC or size differs');
    return { from, to, end: to };
  }
  if (local.some((v, i) => v !== 0 && v !== expected[i])) bad('CRC or size differs');
  const matches = (o: number) => o + 12 <= limit && expected.every((v, i) => zip.readUInt32LE(o + i * 4) === v);
  if (to + 4 <= limit && zip.readUInt32LE(to) === 0x08074b50 && matches(to + 4)) return { from, to, end: to + 16 };
  if (matches(to)) return { from, to, end: to + 12 };
  return bad('Data descriptor differs');
}

async function expand(zip: Buffer, entry: Entry, from: number, to: number): Promise<Buffer> {
  const data = zip.subarray(from, to);
  const mismatch = () => fail('ZIP_SIZE_MISMATCH', 'Declared size or CRC does not match the data', entry.name);
  let out: Buffer;
  if (entry.method === 0) {
    out = Buffer.from(data);
  } else {
    try {
      // maxOutputLength bounds the bytes actually produced, whatever the header claims.
      const result = (await inflate(data, { maxOutputLength: Math.max(1, entry.size), info: true })) as unknown as { buffer: Buffer; engine: { bytesWritten: number } };
      if (result.engine.bytesWritten !== data.length) mismatch();
      out = result.buffer;
    } catch (error) {
      if (error instanceof SafetyError) throw error;
      return mismatch();
    }
  }
  if (out.length !== entry.size || crc32(out) !== entry.crc) mismatch();
  return out;
}

export interface ZipContents {
  files: Map<string, Uint8Array>;
  entries: number;
  expandedBytes: number;
}

export async function readZip(zip: Buffer): Promise<ZipContents> {
  if (zip.length > MAX_ZIP_BYTES) fail('LIMIT_ZIP_SIZE', 'ZIP exceeds 200 MB');
  const { entries, start } = centralDirectory(zip);
  checkNames(entries);

  let total = 0;
  for (const entry of entries) {
    if (entry.directory && entry.size !== 0) fail('ZIP_DIRECTORY', 'Directory entries must be empty', entry.name);
    if (entry.size > maxFileBytes(entry.name)) fail('LIMIT_FILE_SIZE', 'File is too large', entry.name);
    if (entry.size > RATIO_APPLIES_OVER && entry.size > MAX_RATIO * entry.compressed) fail('LIMIT_RATIO', 'Compression ratio is too high', entry.name);
    total += entry.size;
  }
  if (total > MAX_EXPANDED_BYTES) fail('LIMIT_EXPANDED_SIZE', 'Expanded size exceeds 400 MB');

  const files = new Map<string, Uint8Array>();
  let previousEnd = 0;
  for (const entry of [...entries].sort((a, b) => a.offset - b.offset)) {
    const { from, to, end } = locate(zip, entry, start);
    if (previousEnd === 0 && entry.offset !== 0) fail('ZIP_STRUCTURE', 'Data before the first entry', entry.name);
    if (entry.offset < previousEnd) fail('ZIP_OVERLAP', 'Entries overlap', entry.name);
    previousEnd = end;
    const data = await expand(zip, entry, from, to);
    if (!entry.directory) files.set(entry.name, data);
  }
  return { files, entries: entries.length, expandedBytes: total };
}
