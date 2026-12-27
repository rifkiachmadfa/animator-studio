import type { Issue } from '@cas/contracts';

export type RuntimeErrorCode = 'PACKAGE_INVALID' | 'ASSET_NOT_FOUND' | 'ASSET_TYPE' | 'SCENE_NOT_FOUND' | 'CHARACTER_NOT_FOUND' | 'FRAME_OUT_OF_RANGE' | 'ASSET_INVALID' | 'GLYPH_MISSING' | 'STATE_MISMATCH' | 'RENDERER_DESTROYED' | 'PLAYER_DESTROYED';

export class RuntimeError extends Error {
  override readonly name: string = 'RuntimeError';
  constructor(readonly code: RuntimeErrorCode, message: string) {
    super(message);
  }
}

/** The package cannot be loaded. `issues` uses the report shape of PACKAGE_SPEC section 17. */
export class PackageLoadError extends RuntimeError {
  override readonly name = 'PackageLoadError';
  constructor(readonly issues: readonly Issue[]) {
    const first = issues[0];
    super('PACKAGE_INVALID', first ? `${issues.length} error(s); first: ${first.code} ${first.file}${first.pointer}: ${first.message}` : 'Package is invalid');
  }
}
