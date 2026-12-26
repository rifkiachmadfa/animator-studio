import * as validators from './generated/validators.js';
import { IssueList, type Issue } from './issues.js';
import { JsonError, parseStrictJson } from './json.js';
import { checkSemantics } from './semantics.js';
import type { AssetIndex, Character, Manifest, PackageDocuments, RenderProfile, Scene } from './types.js';

/**
 * Raised when the validator accepts different input or reports different issues for the same
 * `schemaVersion`. Changes are listed in docs/COMPATIBILITY.md.
 */
export const VALIDATOR_VERSION = '0.2.0';

export type DocumentValidation =
  | { valid: true; documents: PackageDocuments; errors: []; warnings: Issue[] }
  | { valid: false; errors: Issue[]; warnings: Issue[] };

/**
 * Validates the JSON documents, their cross references and the audio files.
 * NOT a complete package validator: ZIP safety, SVG rules and the signatures of
 * media other than WAV are not checked here.
 */
export function validateDocuments(files: ReadonlyMap<string, Uint8Array>): DocumentValidation {
  const issues = new IssueList();
  const fail = (): DocumentValidation => ({ valid: false, errors: issues.sorted('error'), warnings: issues.sorted('warning') });

  function read<T>(path: string, validator: validators.SchemaValidator): T | undefined {
    const bytes = files.get(path);
    if (!bytes) return void issues.error('REF_FILE_MISSING', path, '', 'Referenced file is not in the package');
    let data: unknown;
    try {
      data = parseStrictJson(bytes);
    } catch (e) {
      if (!(e instanceof JsonError)) throw e;
      return void issues.error(e.code, path, '', e.message);
    }
    const version = (data as { schemaVersion?: unknown } | null)?.schemaVersion;
    if (typeof version === 'string' && !/^1\.0\./.test(version)) {
      return void issues.error('VERSION_UNSUPPORTED', path, '/schemaVersion', `Unsupported schema version "${version}"`);
    }
    if (!validator(data)) {
      for (const e of validator.errors ?? []) {
        const extra = e.params['additionalProperty'];
        issues.error('SCHEMA_INVALID', path, e.instancePath, `${e.message ?? e.keyword}${typeof extra === 'string' ? ` "${extra}"` : ''}`);
      }
      return undefined;
    }
    return data as T;
  }

  const manifest = read<Manifest>('manifest.json', validators.manifest);
  if (!manifest) return fail();
  const assetIndex = read<AssetIndex>(manifest.assetIndex, validators.assetIndex);
  const renderProfile = read<RenderProfile>(manifest.renderProfile, validators.renderProfile);
  const scenes = manifest.scenes.map((s) => read<Scene>(s.path, validators.scene));
  const characters = manifest.characters.map((c) => read<Character>(c.path, validators.character));
  if (issues.hasErrors || !assetIndex || !renderProfile) return fail();

  const documents: PackageDocuments = { manifest, assetIndex, renderProfile, scenes: scenes as Scene[], characters: characters as Character[] };
  checkSemantics(documents, files, issues);
  if (issues.hasErrors) return fail();
  return { valid: true, documents, errors: [], warnings: issues.sorted('warning') };
}
