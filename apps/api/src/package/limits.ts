/** PACKAGE_SPEC section 15. MB means 1 048 576 bytes. */
const MB = 1_048_576;

export const MAX_ZIP_BYTES = 200 * MB;
export const MAX_EXPANDED_BYTES = 400 * MB;
export const MAX_ENTRIES = 500;
export const MAX_RATIO = 100;
export const RATIO_APPLIES_OVER = 10 * MB;
export const MAX_IMAGE_SIDE = 8192;
export const MAX_IMAGE_PIXELS = 40_000_000;
export const MAX_FONT_DECOMPRESSED = 50 * MB;

export function maxFileBytes(path: string): number {
  if (path.endsWith('.json') || path.endsWith('.svg')) return MB;
  return path.endsWith('.wav') ? 120 * MB : 50 * MB;
}

/** A violation of a ZIP_, PATH_ or LIMIT_ rule. It stops validation. */
export class SafetyError extends Error {
  constructor(readonly code: string, readonly file: string, message: string) {
    super(message);
  }
}
