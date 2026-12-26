# @cas/contracts

TypeScript types, JSON Schemas, ZIP package inspection and validation. This package is the canonical contract shared by Studio, API, worker and Claude-authored packages.

## Current state
Types and precompiled validators are generated from `schemas/v1/1.0/` (`pnpm generate`). `validateDocuments` checks JSON documents, references, timing and cue conflicts. ZIP inspection, SVG rules, media signatures and the report envelope are not implemented. See `docs/PHASE_2_PROGRESS.md`.
