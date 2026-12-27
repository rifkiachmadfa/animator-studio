# ADR-008: Character and asset libraries

Status: **Proposed**, awaiting owner approval.

## Context
Package 1.0 gives characters an `id`, `name`, `designVersion` and `status`, and indexes assets with a SHA-256. Packages are stored unchanged per episode. There is no storage for tags or for reusable canonical assets.

## Part 1: read-only views (implemented with 4B, can be reverted on rejection)
Two `GET` routes read characters and asset bytes from a stored package (see API_CONTRACT.md). No database, package or render change. The Studio derives a project's library from its packages: assets are grouped by SHA-256, characters by `id` and content. Everything shown is episode-local.

## Part 2: managed library (not implemented)
- New migration: `library_assets` (project, SHA-256, name, type, license), `library_characters` (project, character id, design version, definition), `library_tags`.
- "Add to library" copies from an imported package. A canonical version is immutable; a change needs a higher `designVersion`.
- An episode refers to a canonical entry by matching SHA-256 and `(id, designVersion)`. Nothing is copied into or changed in a package, so Package 1.0 is unaffected.
- Uploading loose files is left out: assets enter only through validated package import.

## Decisions needed
1. Accept Part 1's routes.
2. Accept Part 2's storage and reference model.
3. Is the library per project (proposed) or shared by all projects?
