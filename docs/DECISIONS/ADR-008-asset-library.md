# ADR-008: Character and asset libraries

Status: **Accepted** by the owner (2026-12-27).

## Context
Package 1.0 gives characters an `id`, `name`, `designVersion` and `status`, and indexes assets with a SHA-256. Packages are stored unchanged per episode.

## Decision
- One library shared by all projects, in the existing SQLite database (migration 5) and data directory (`library/<sha256>.<ext>`).
- Assets are content addressed. Their bytes never change; name, category, tags and license can.
- A character's identity is its definition `id`, unique in the library. Name, description, tags and visual references belong to the identity.
- Versions (definition plus asset hashes) are only inserted. The library version number is separate from the definition's `designVersion`.
- An episode pins one version and moves only when asked.
- Uploads get the package checks: SVG rules, media signatures, WAV rules and the rig rules of `@cas/contracts`.
- Read-only routes expose characters and assets of stored packages, so they can be added to the library.

## Consequences
- Package 1.0, the renderer and the Audio Engine are unchanged.
- **A pinned version is a record only.** A render draws the character embedded in its package. Composing packages from the library needs its own decision.
- Two unrelated characters cannot share an `id`.
- Nothing can be deleted from the library yet.
- A data directory migrated to schema 5 cannot be opened by an older CAS. Back it up first.
