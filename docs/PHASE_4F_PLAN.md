# Phase 4F — Art Direction & Production Continuity

Status: **Planned; not implemented.** This plan extends the owner-accepted Phase 4 Studio UI without reopening or changing the accepted 4A–4E scope.

Related decisions:
- [ADR-009: Art direction and Claude context](DECISIONS/ADR-009-art-direction-and-claude-context.md)
- [ADR-010: Composing library content into episode packages](DECISIONS/ADR-010-library-package-composition.md)
- [ADR-012: Exposing the render report and verifying the snapshot](DECISIONS/ADR-012-render-report.md) (adjacent reliability work; separate approval)

## 1. Goal

Make CAS a repeatable, local-first animation production system. An owner should be able to maintain a canonical character and series identity once, reuse approved character and asset versions across episodes, give Claude a deterministic context pack, and compose a self-contained episode package without re-uploading or silently mutating existing production assets.

The first proving workflow is a follow-up KISMIS episode that reuses an existing character and visual direction while preserving the original episode package and render reproducibility.

## 2. Scope and principles

### In scope
- Canonical character identity and immutable design versions.
- Series-level and global art direction documents.
- Visual reference images linked to characters, assets and style versions.
- Owner-reviewed proposals for Claude-generated or imported library changes.
- Deterministic context-pack export for Claude Projects.
- Composition of approved library versions into a new episode package.
- Compatibility, validation, migration and end-to-end tests.

### Out of scope
- Replacing React, TypeScript, Vite, Fastify, SQLite, the scene runtime, audio engine or renderer.
- Replacing Package 1.0 or changing its schema without a separately approved ADR.
- Automatic artistic approval or AI-based identity decisions.
- Multi-user SaaS, cloud storage, remote collaboration or authentication.
- Rebuilding the existing storyboard, timeline, audio or render queue.
- General scene prop/background authoring beyond the character and existing-art composition defined by ADR-010.

## 3. Delivery sequence

### 4F.0 — Discovery, owner decisions and baseline
**Purpose:** turn the existing proposals into an implementation-ready contract.

Tasks:
- Audit the current 4B library, character editor, reference manager, package composer and database migrations.
- Map existing character and asset records to the proposed stable identity/version model.
- Confirm whether a Series is an entity above Projects or whether one Project is one Series.
- Confirm whether owner uploads remain direct while Claude imports create proposals.
- Confirm whether a raster reference is mandatory for approval of a visual.
- Resolve ADR-009 and ADR-010; record any changed decisions in new or amended ADRs before implementation.
- Define migration rollback and backup procedures.

Exit criteria:
- Owner decisions recorded; no unresolved schema ambiguity.
- A migration design and compatibility test matrix are reviewed.
- Existing projects, characters, packages and renders remain readable.

### 4F.1 — Canonical character and asset versioning
**Purpose:** stable identities with traceable, immutable versions.

Tasks:
- Implement stable character identity separately from design version.
- Add immutable, numbered versions for library assets; each version points to an existing content hash.
- Keep permanent traits in canonical identity/version data; keep pose, expression and episode costume as variants rather than new identities.
- Migrate existing library items as version 1 without changing their content hashes.
- Show current version, approval state and version history in the library UI.
- Prevent overwriting bytes referenced by a released version or package.

Exit criteria:
- Existing library content migrates and remains usable.
- New versions are additive; old versions remain addressable.
- Duplicate content and conflicting IDs are detected.
- Migration is repeatable in tests and has a documented recovery path.

### 4F.2 — Art direction, references and review
**Purpose:** make visual continuity explicit and reviewable.

Tasks:
- Add global and series-scoped style documents with insert-only versions.
- Support references for front, side, back, expression, pose, silhouette, color, material, composition and lighting.
- Store reference image bytes by SHA-256 and preserve captions and ordering.
- Render approved SVG assets to stored PNG/WebP references where needed; Claude must receive viewable raster references rather than SVG markup alone.
- Add proposal states: pending, revision, approved and rejected.
- Reuse technical validators for measurable checks; keep artistic similarity as an owner decision with side-by-side comparison.
- Display mandatory global rules separately from overridable series defaults.

Exit criteria:
- A character or asset can be inspected with its versioned visual references.
- Approval does not mutate an existing version.
- Invalid or incomplete references cannot be approved.
- Owner review actions and notes are persisted and auditable.

### 4F.3 — Deterministic Claude Context Pack
**Purpose:** export the minimum authoritative context needed to create a compatible follow-up episode.

Tasks:
- Export a ZIP containing CONTEXT_MANIFEST.json, global/series/character/asset guides, ASSET_REGISTRY.json, EPISODE_CONTEXT.md, references and the released package contract.
- Include approved versions only.
- Include IDs, version numbers and SHA-256 values in the manifest; do not include machine-specific filesystem paths.
- Make output deterministic: sorted entries, fixed timestamps and stable file naming.
- Include only selected series and optional episode context; avoid exporting unrelated/private library content.
- Validate the ZIP and manifest before download.
- Document and manually verify the Claude Project upload workflow before treating the format as stable.

Exit criteria:
- Re-exporting unchanged inputs produces byte-identical output.
- Every manifest hash resolves to exactly one included file.
- No pending/rejected proposal or unrelated private asset is included.
- The exported package can be consumed using the documented Claude Project workflow.

### 4F.4 — Safe proposal import
**Purpose:** accept Claude-produced changes without allowing imports to overwrite canon.

Tasks:
- Define and validate a separate proposal ZIP format; never treat a proposal as an episode package.
- Resolve existing items by ID, version and SHA-256.
- Represent new, modified and episode-variant content as proposals.
- Require base-version and change-note information for modifications.
- Reject the entire import on unknown IDs/versions, hash mismatch, missing references/files, duplicate content under another ID, stale base versions, invalid files or unsupported schema versions.
- Enforce archive path, size, entry-count and decompression safety limits.
- Require explicit owner approval before a proposal becomes approved library content.

Exit criteria:
- Malformed or hostile archives are rejected without partial writes or path traversal.
- Importing a proposal never replaces an approved version.
- Stale proposals cannot silently overwrite newer work.
- Regression tests cover all rejection cases.

### 4F.5 — Episode Library Composition
**Purpose:** use approved canon in a new, self-contained episode package.

Tasks:
- Let the owner select a base package and exact approved character/asset versions.
- Compose a new package through the API; never mutate the base package.
- Copy character definitions and required art from the selected library versions.
- Resolve new asset IDs and hashes deterministically.
- Reject conflicting asset IDs with different bytes, missing poses/expressions/files and any invalid composed package.
- Raise packageVersion while preserving packageId, following ADR-010.
- Record a library lock report containing selected IDs, versions, hashes and base package hash.
- Run the normal package import and validation path before storing the composed result.
- Keep rendering independent of the live library: the renderer consumes only the self-contained package.

Exit criteria:
- The composed package validates and renders without reading the library.
- Replacing a character does not leave stale unused art.
- Base packages and previous renders remain unchanged.
- A library version change after composition does not alter the composed package.

### 4F.6 — Integration, reliability and release
**Purpose:** prove the complete continuity workflow and close known gaps.

Tasks:
- Add unit, migration, API, browser and integration tests for versioning, references, proposals, context export and composition.
- Add a golden workflow: existing character → new approved version/proposal → context export → new episode composition → render.
- Verify deterministic context ZIP and package composition.
- Test old Package 1.0 fixtures and previously saved projects.
- Add backup/restore coverage for database and referenced asset files.
- Add render snapshot/hash verification as a separate approved reliability change (ADR-012); do not silently bundle it into a contract change.
- Update architecture, API, repository structure, local usage and milestone documentation to match shipped behavior.
- Run the full CI suite and record test limits accurately.

Exit criteria:
- The golden workflow passes on a clean local setup.
- Existing 4A–4E workflows remain green.
- No package contract change is made without an approved ADR and compatibility plan.
- Release notes list migrations, backup instructions, known limitations and recovery steps.

## 4. Dependencies and implementation order

The intended dependency chain is:

`4F.0 → 4F.1 → 4F.2 → 4F.3 → 4F.4 → 4F.5 → 4F.6`

Some UI work can proceed in parallel after its data contracts are accepted, but proposal import must not precede immutable versioning and approval rules. Composition must not precede stable version references. Context export must use the same canonical data model as composition.

## 5. Cross-cutting acceptance requirements

- **Local-first:** retain the single-owner local workflow; no SaaS dependency.
- **Package compatibility:** Package 1.0 remains unchanged unless a separately approved ADR explicitly changes it.
- **Immutability:** published versions and package snapshots are never overwritten.
- **Content integrity:** file identity is SHA-256 based; manifests and locks are verifiable.
- **Determinism:** stable ordering and fixed metadata for exports/composition.
- **Security:** treat ZIPs, imported JSON and asset metadata as untrusted input.
- **Traceability:** every approval, version and composition identifies its source.
- **Recoverability:** migrations and asset changes have tested backup/restore procedures.
- **Honest coverage:** distinguish automated checks from manual artistic review and manual Claude Project verification.

## 6. Suggested implementation tickets

1. ADR-009 owner decisions and ADR-010 review.
2. Current 4B data-model and migration audit.
3. Migration for series/style documents and versioned library assets.
4. Character/asset version history UI.
5. Reference manager and raster reference generation.
6. Proposal schema, ZIP validator and approval UI.
7. Deterministic Context Pack exporter and manifest validator.
8. Claude Project manual compatibility test.
9. Episode package composer and library lock report.
10. Golden workflow, migration/restore tests and documentation refresh.

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Existing library data is lost or re-keyed | Additive migration, backup, hash preservation and rollback test |
| Claude changes canonical character identity | Proposal-only import and owner approval |
| SVG context is misunderstood by Claude | Include stored raster references with explicit captions |
| Package depends on mutable library state | Compose a self-contained package and record a library lock |
| ZIP import causes path traversal or resource exhaustion | Strict archive validation and bounded extraction |
| Context export leaks unrelated assets | Explicit series/episode selection and approved-only export |
| Scope expands into a new editor or cloud platform | Enforce out-of-scope list and preserve current stack |

## 8. Definition of done

Phase 4F is complete only when an owner can take a previously produced episode, reuse its canonical character and visual rules, export a deterministic Claude context pack, safely review proposed changes, compose a new self-contained episode package, and render it—while all previous packages and renders remain unchanged and the existing 4A–4E regression suite passes.

This document is a plan, not a claim that any 4F feature has been implemented or accepted.
