/** Errors of the input or the installation: another attempt would fail the same way. */
export class JobError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
