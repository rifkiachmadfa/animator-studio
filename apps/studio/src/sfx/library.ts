/**
 * The repository's SFX library, bundled with the app. A later object store only needs
 * to replace `storage`; the catalog and every check stay the same.
 */
import { parseSfxCatalog, type SfxStorage } from '@cas/authoring';
import data from '../../../../production/sfx-library/catalog.json';

const ROOT = '../../../../production/sfx-library/';
const urls = import.meta.glob<string>('../../../../production/sfx-library/files/**/*.wav', { query: '?url', import: 'default', eager: true });

export const catalog = parseSfxCatalog(data);

export const storage: SfxStorage = {
  async read(file) {
    const url = urls[`${ROOT}${file}`];
    if (!url) throw new Error(`The library has no file ${file}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Cannot fetch ${file}: HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  },
};
