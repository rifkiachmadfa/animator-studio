# ADR-012: Exposing the render report and verifying the snapshot

Status: **Proposed. Not implemented.** Needs owner approval. No Package 1.0 change, no database migration.

## Context
The worker writes `render.json` (package hash, engine versions, profile, output details) next to each video. The API does not serve it, and nothing compares the ZIP that was rendered with the hash recorded at import.

## Proposal
1. `GET /v1/renders/:id/report` returns `render.json` of a completed job; `404 OUTPUT_MISSING` if absent.
2. The runner passes the recorded package hash to the worker, which fails the job with `PACKAGE_HASH_MISMATCH` (not retryable) when the file differs.

Recording the Series Bible version per job would need a column in `render_jobs` and is left for a separate decision.
