import type { Issue } from '@cas/contracts';

export type AuthoringErrorCode =
  | 'VO_INVALID'
  | 'VO_EMPTY'
  | 'SFX_INVALID'
  | 'SCENE_UNKNOWN'
  | 'BASE_INVALID'
  | 'ID_CONFLICT'
  | 'LIMIT_DURATION'
  | 'RESULT_INVALID'
  | 'METADATA_MISSING'
  | 'TRANSCRIPT_INVALID'
  | 'TRANSCRIBER_UNAVAILABLE'
  | 'TRANSCRIPTION_FAILED'
  | 'CONSENT_REQUIRED'
  | 'CAPTIONS_INVALID'
  | 'MANUAL_EDITS';

export class AuthoringError extends Error {
  override readonly name = 'AuthoringError';
  constructor(readonly code: AuthoringErrorCode, message: string, readonly issues: readonly Issue[] = []) {
    super(message);
  }
}
