/**
 * Loads package fonts as FontFace objects under private family names, so that neither an
 * installed font nor a page font of the same name can take their place. Scenes of one
 * package share one face per asset.
 */
import type { AssetResolver } from '../assets.js';
import { RuntimeError } from '../errors.js';
import { parseFont, type FontInfo } from '../fonts/font.js';

export interface LoadedFont {
  readonly family: string;
  readonly info: FontInfo;
  /** Removes the face from the document once every user has released it. */
  release(): void;
}

interface Entry {
  users: number;
  readonly loaded: Promise<{ face: FontFace; family: string; info: FontInfo }>;
}

const stores = new WeakMap<Document, WeakMap<AssetResolver, Map<string, Entry>>>();
let families = 0;

async function load(document: Document, assets: AssetResolver, assetId: string) {
  const { bytes } = assets.resolve(assetId, 'font');
  const family = `cas-font-${++families}`;
  try {
    const info = parseFont(bytes);
    const FontFaceOfPage = document.defaultView!.FontFace;
    const face = await new FontFaceOfPage(family, bytes).load();
    document.fonts.add(face);
    return { face, family, info };
  } catch (error) {
    throw new RuntimeError('ASSET_INVALID', `Font asset "${assetId}" cannot be used: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Resolves when the font is ready to draw with. */
export async function acquireFont(document: Document, assets: AssetResolver, assetId: string): Promise<LoadedFont> {
  let perDocument = stores.get(document);
  if (!perDocument) stores.set(document, (perDocument = new WeakMap()));
  let store = perDocument.get(assets);
  if (!store) perDocument.set(assets, (store = new Map()));
  let entry = store.get(assetId);
  if (!entry) store.set(assetId, (entry = { users: 0, loaded: load(document, assets, assetId) }));
  entry.users++;

  try {
    const { face, family, info } = await entry.loaded;
    let released = false;
    return Object.freeze({
      family,
      info,
      release() {
        if (released) return;
        released = true;
        if (--entry.users > 0) return;
        store.delete(assetId);
        document.fonts.delete(face);
      },
    });
  } catch (error) {
    store.delete(assetId);
    throw error;
  }
}
