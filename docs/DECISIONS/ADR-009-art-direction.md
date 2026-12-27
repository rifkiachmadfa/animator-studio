# ADR-009: Art direction, Claude Context Pack and asset proposals

Status: **Proposed.** Implemented on the owner's instruction (2026-12-27); awaiting owner review. Typecheck and build only.

## Context
ADR-008 gives CAS a shared library of content-addressed files and versioned characters. There is no place for visual standards, no stable asset identity apart from a file hash, and no defined way to give Claude the library or to take proposals back.

## Decision
- A **series is a project**. No separate series entity.
- Standards are versioned documents (`art_documents`): studio guide, series bible, character standard, asset category standard. Saving inserts a version.
- A series overrides studio defaults except fields the studio guide **locks**. Package rules (SVG safety, signatures, rig rules) are always mandatory.
- **Design assets** (`design_assets`) give a stable id and versions over library files. Library files are unchanged.
- **References** (`art_references`) attach library pictures, with a purpose, to the studio, a series, a character or an asset, for all versions or one. Older ADR-008 character references are kept and read as purpose `general`.
- A character's **approved design version** is part of its standard. It does not move episode pins.
- The **Context Pack** is a store-only ZIP without timestamps or local paths ([CONTEXT_PACK.md](../CONTEXT_PACK.md)).
- **Proposals** are a separate import ([ASSET_PROPOSALS.md](../ASSET_PROPOSALS.md)). The ZIP is stored outside the library; each item is copied in only when the owner approves it. There is no automatic approval.
- Style checks cover measurable rules only and never block; technical errors do.

## Consequences
- Migration 6. A migrated data directory cannot be opened by an older CAS; back it up first.
- Package 1.0, renderer and Audio Engine are unchanged.
- ADR-008 decisions are unchanged.
- Standards, assets and approved versions cannot be deleted. References can be removed.
- Proposal ZIPs stay in `<data>/proposals/`, also after their project is deleted.
- Episode variants are recorded as decisions only and are not yet reusable.
