import { validateDocuments } from '@cas/contracts';
import { createAssetResolver } from './assets.js';
import { PackageLoadError } from './errors.js';
import { buildModel, type RuntimePackage } from './model.js';

/** Extracted package contents, keyed by package-relative path. */
export type PackageFiles = ReadonlyMap<string, Uint8Array>;

/**
 * Loads an extracted package. All or nothing: any error throws PackageLoadError.
 *
 * This does not read ZIP files and does not check SVG rules or media signatures.
 * Until the package validator exists, load trusted packages only.
 */
export async function loadPackage(files: PackageFiles): Promise<RuntimePackage> {
  // Snapshot the map and bytes so that later changes by the caller cannot alter the result.
  const snapshot = new Map(Array.from(files, ([path, bytes]) => [path, new Uint8Array(bytes)] as const));
  const validation = validateDocuments(snapshot);
  if (!validation.valid) throw new PackageLoadError(validation.errors);
  const { documents, warnings } = validation;
  const { resolver, errors } = await createAssetResolver(documents.assetIndex.assets, snapshot, documents.manifest.assetIndex);
  if (errors.length > 0) throw new PackageLoadError(errors);
  return buildModel(documents, resolver, warnings);
}
