/**
 * The repository's sample package, bundled with the app. It is the only package the
 * preview opens: uploads need the ZIP and SVG checks, which do not exist yet.
 */
import type { PackageFiles } from '@cas/scene-runtime';

const ROOT = '../../../cas-first-horror/';
const urls = import.meta.glob<string>('../../../cas-first-horror/**/*.{json,svg,png,webp,wav,woff2,md}', {
  query: '?url',
  import: 'default',
  eager: true,
});

export async function loadSampleFiles(signal: AbortSignal): Promise<PackageFiles> {
  const entries = await Promise.all(Object.entries(urls).map(async ([key, url]) => {
    const path = key.slice(ROOT.length);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`Cannot fetch ${path}: HTTP ${response.status}`);
    return [path, new Uint8Array(await response.arrayBuffer())] as const;
  }));
  return new Map(entries);
}
