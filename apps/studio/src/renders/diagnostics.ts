/** What a user can do about each error code of the render worker and queue. */
const HINTS: Record<string, string> = {
  BROWSER_NOT_INSTALLED: 'Run "pnpm --filter @cas/render-worker install-browser", then create a new job.',
  FFMPEG_NOT_FOUND: 'Install FFmpeg with libx264 and put ffmpeg and ffprobe on PATH (apps/api/README.md).',
  FFMPEG_UNSUPPORTED: 'This FFmpeg build cannot encode the output. Install one with libx264 and AAC.',
  PACKAGE_INVALID: 'The stored package cannot be loaded. Import or save a corrected package version.',
  PACKAGE_FILE_MISSING: 'The stored package.zip is gone from the data folder. Import the package again.',
  FRAME_COUNT_MISMATCH: 'The stored package no longer matches its record. Import it again.',
  OUTPUT_INVALID: 'The encoded video failed validation and was not kept.',
  OUTPUT_ERROR: 'The video could not be stored. Check free disk space and permissions of the data folder.',
  WORKER_LOST: 'The worker stopped or CAS was closed during the render.',
  WORKER_START_FAILED: 'The worker process could not start. Run "pnpm build" and restart the API.',
  RENDER_ERROR: 'The browser or encoder failed. The API log has the full message.',
};

export const hintFor = (code: string) => HINTS[code] ?? 'See the API log for details.';
