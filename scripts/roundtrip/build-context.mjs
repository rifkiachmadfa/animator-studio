#!/usr/bin/env node
/** Fase 2: susun context uji secara manual. Usage: node build-context.mjs <narration.wav> <folder-kosong> */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [audio, out] = process.argv.slice(2);
if (!audio || !out || existsSync(out)) {
  console.error('Usage: node build-context.mjs <narration.wav> <folder yang belum ada>');
  process.exit(1);
}
const here = import.meta.dirname;
const root = join(here, '../..');
const sample = join(root, 'cas-first-horror');
const copy = (from, to) => {
  mkdirSync(dirname(join(out, to)), { recursive: true });
  cpSync(from, join(out, to), { recursive: true });
};

for (const name of ['PROMPT.md', 'SERIES_BIBLE.md', 'EPISODE_BRIEF.md']) copy(join(here, name), name);
copy(audio, 'audio/narration.wav');
copy(join(root, 'docs/PACKAGE_SPEC.md'), 'PACKAGE_SPEC.md');
copy(join(root, 'schemas/v1'), 'schemas/v1');
copy(join(root, 'production/sfx-library/catalog.json'), 'sfx/catalog.json');
copy(join(root, 'production/sfx-library/files'), 'sfx/files');
copy(sample, 'example');

// Karakter dan aset "disetujui" diambil dari paket contoh; WAV contoh tidak ikut (SFX ada di katalog).
const index = JSON.parse(readFileSync(join(sample, 'assets.json'), 'utf8'));
const items = [];
const add = (id, type, version, path, license) => {
  const bytes = readFileSync(join(sample, path));
  copy(join(sample, path), `library/${path}`);
  items.push({ id, type, version, path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), license });
};
const character = 'characters/sari/character.json';
add('sari', 'character', JSON.parse(readFileSync(join(sample, character), 'utf8')).designVersion, character);
for (const a of index.assets) if (a.type !== 'audio') add(a.id, a.type, 1, a.path, a.license);
writeFileSync(join(out, 'library/library.json'), `${JSON.stringify({ items }, null, 2)}\n`);
console.log(`${out}: ${items.length} item library`);
