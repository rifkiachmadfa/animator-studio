export { analyzeVoiceOver, SILENCE_THRESHOLD_DB, MIN_SILENCE_SAMPLES, type SampleRange, type VoiceOverAnalysis } from './analyze.js';
export { buildPackage, planBuild, type BuildInput, type BuildReport, type CueChange, type PackageFiles, type Provenance, type SceneChange, type VoiceOverInput } from './build.js';
export { AuthoringError, type AuthoringErrorCode } from './errors.js';
export { packageCaptionContext } from './build.js';
export { sha256 } from './hash.js';
export { checkTranscript, END_TOLERANCE_MS, type Language, type TimedText, type Transcript } from './transcript.js';
export { createMockTranscriber, runTranscription, type CloudConsent, type Transcriber, type TranscriberResult, type TranscriptionRequest } from './transcriber.js';
export * from './captions.js';
export {
  inspectSfx, parseSfxCatalog, searchSfx, verifySfx, SfxError,
  type LicenseId, type SfxAudioFormat, type SfxCatalog, type SfxErrorCode, type SfxFacts, type SfxFilter,
  type SfxLicense, type SfxRejection, type SfxRole, type SfxSound, type SfxStorage,
} from './sfx/catalog.js';
export type { SfxChange, SfxPlacement } from './sfx/place.js';
export { analyzeScene } from './horror/analyze.js';
export { suggestSfx, RULES_VERSION, type SuggestOptions, type Suggestions } from './horror/engine.js';
export * from './horror/model.js';
export { reviewItems, toPlacement, type Decision, type Decisions, type ReviewItem, type ReviewState } from './horror/review.js';
