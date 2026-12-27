import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';

const made: string[] = [];
afterEach(() => {
  for (const directory of made.splice(0)) rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
});

/** A directory removed after the test. */
export function tempDir(): string {
  const directory = mkdtempSync(join(tmpdir(), 'cas-api-'));
  made.push(directory);
  return directory;
}
