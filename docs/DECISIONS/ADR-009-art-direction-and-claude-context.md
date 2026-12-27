# ADR-009: Art direction and Claude context

Status: **Proposed**. Extends ADR-008 without changing its decisions. Package 1.0 is unchanged.

## Data (migration 6, additive)
- `series`: id, name. `projects` gains a nullable `series_id`.
- `style_documents`: scope `global` or `series`; insert-only versions; structured JSON plus free text.
- `design_standards`: per character identity or asset category, insert-only versions.
- `library_asset_items` and `library_asset_versions`: a stable asset id with numbered versions, each pointing to an existing SHA-256. Every asset already in the library becomes version 1.
- `references`: owner (style version, series version, character or asset, optionally one version), SHA-256, purpose (`front`, `side`, `back`, `expression`, `pose`, `silhouette`, `color`, `material`, `composition`, `lighting`), caption, order. The current character `references` are migrated.
- `proposals`: kind, target id, base version, content, state (`pending`, `revision`, `approved`, `rejected`), note.

## Rules
- Global **mandatory** rules (package limits, SVG rules, naming, rig rules) cannot be overridden. Global **defaults** can be overridden per field by a series.
- Permanent traits belong to identity or version. Expressions, poses and costume variants never create a new identity. An episode costume is an episode variant, not a canonical version.
- Existing library content is marked `approved` by the migration.
- After this ADR, imports from Claude only create proposals. The owner's own "Add to library" and upload stay direct.

## References Claude can see
An SVG given to Claude is read as markup, not seen as a picture. Every approved visual therefore needs a PNG or WebP reference. Studio renders one from the SVG once, stores it like any asset, and export copies those stored bytes.

## Context Pack
A ZIP for one series, optionally one episode: `CONTEXT_MANIFEST.json`, the style, series, character and asset guides (Markdown), `ASSET_REGISTRY.json`, `EPISODE_CONTEXT.md`, `references/`, and `package-contract/` (the released schemas and PACKAGE_SPEC).
- Includes approved versions only.
- Deterministic: sorted entries, fixed timestamps, stored without compression, no export time in the content.
- The manifest lists every id, version and SHA-256. No file system paths.
- Reference file names are unique, so the files still work if uploaded without folders. How the owner's Claude Project accepts them must be checked by hand before the format is accepted.

## Proposal import
A separate ZIP, never a package: `proposal.json` (its own schema, version 1.0) plus files.
| Item | Required | Result |
|---|---|---|
| existing | id, version, SHA-256 | resolved; nothing stored |
| new | proposed id, files | proposal |
| modified | id, base version, change note, files | proposal; never replaces a version |
| episode variant | id, base version, episode | proposal kept on the episode |

Errors: unknown id or version, hash mismatch, missing file or reference, duplicate content under another id, base version no longer newest, invalid file, unsupported proposal or package version. One error rejects the whole import.

## Validation and approval
Technical checks reuse the existing validators. Style checks cover only measurable facts: palette, dimensions and viewBox, required reference views, category, completeness, `designVersion` raised. Artistic similarity is judged by the owner in a side-by-side view. Nothing is approved automatically.

## Owner decisions needed
1. Is **series** a new entity above projects (proposed), or is one project one series?
2. Do the owner's own uploads stay direct (proposed), or also need approval?
3. Is a raster reference mandatory before a visual can be approved (proposed)?
