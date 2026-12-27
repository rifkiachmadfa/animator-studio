/** Checks for content stored outside a package, with the same rules packages get. */
import { parseWav } from '@cas/audio';
import * as validators from './generated/validators.js';
import { IssueList, type Issue } from './issues.js';
import { checkCharacter } from './semantics.js';
import type { AssetType, Character } from './types.js';

/** `assets` maps the asset ids the character may name to their types. */
export function validateCharacter(data: unknown, assets: ReadonlyMap<string, AssetType>): Issue[] {
  const issues = new IssueList();
  const validator = validators.character;
  const version = (data as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof version === 'string' && !/^1\.0\./.test(version)) {
    issues.error('VERSION_UNSUPPORTED', 'character.json', '/schemaVersion', `Unsupported schema version "${version}"`);
  } else if (!validator(data)) {
    for (const e of validator.errors ?? []) issues.error('SCHEMA_INVALID', 'character.json', e.instancePath, e.message ?? e.keyword);
  } else {
    checkCharacter(data as Character, 'character.json', issues, (id, types, file, pointer) => {
      const type = assets.get(id);
      if (!type) issues.error('REF_ASSET_MISSING', file, pointer, `Unknown asset "${id}"`);
      else if (!types.includes(type)) issues.error('REF_ASSET_TYPE', file, pointer, `Asset "${id}" must be ${types.join(' or ')}`);
    });
  }
  return issues.sorted('error');
}

/** Schema check of one scene, before code walks an edited scene from a request. */
export function validateScene(data: unknown): Issue[] {
  const issues = new IssueList();
  const validator = validators.scene;
  if (!validator(data)) {
    for (const e of validator.errors ?? []) issues.error('SCHEMA_INVALID', 'scene.json', e.instancePath, e.message ?? e.keyword);
  }
  return issues.sorted('error');
}

/** Throws if the bytes are not a WAV that a package would accept. */
export const checkWav = (bytes: Uint8Array): void => void parseWav(bytes);
