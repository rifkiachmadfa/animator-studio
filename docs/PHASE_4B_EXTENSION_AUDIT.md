# Phase 4B extension: audit and plan (Art Direction and Claude continuity)

Date: 2026-12-27. Status: **plan only, awaiting owner approval.** No application code changed. Based on a source reading of `bda3ecc`; nothing was run for this audit.

## Already implemented (reuse)
| Area | Where | Reuse for |
|---|---|---|
| Content-addressed assets, upload checks | `apps/api/src/canonical.ts`, `library/<sha256>.<ext>` | all references and proposal files |
| Character identity and immutable versions, episode pin | migration 5 | character standards, composition |
| SVG, signature, WAV and rig validators | `package/svg.ts`, `signatures.ts`, `@cas/contracts` | technical validation |
| Strict ZIP reader | `package/zip.ts` | proposal import |
| Deterministic package composing, `packageVersion` rule | `packages/authoring/src/build.ts` | composition (ADR-010) |
| Studio shell, library pages, thumbnail | `apps/studio/src` | Art Direction screens, comparison view |
| Written baseline (short) | `production/studio-bible/` | first draft of the Global Style Guide, for owner review |

## Missing
Series, style guides, standards, reference metadata, approval state, proposals, context export, composition. Library assets have no stable identity or version: today the SHA-256 is the only id, and the asset ids used inside packages are not kept.

## Gaps in the current 4B
1. PACKAGE_SPEC section 6 requires a higher `designVersion` for any change to approved art or rig. The library editor does not enforce this.
2. "Add to library" publishes immediately. There is no proposal or approval step.
3. Asset categories lack `location`, `vehicle` and `decoration`.
4. Nothing can be deleted or withdrawn.
5. 4A and 4B have no automated tests, and neither has a recorded owner acceptance.

## Do not duplicate
Asset storage, validators, ZIP reading, the library tables, package composing logic, navigation.

## ADRs
- [ADR-009](DECISIONS/ADR-009-art-direction-and-claude-context.md): art direction data, Context Pack, proposals, approval.
- [ADR-010](DECISIONS/ADR-010-library-package-composition.md): library to package composition.

## Increments, each reviewed before the next
0. Tests for 4A and 4B; fix gap 1.
1. Migration 6: series, style documents, asset identities and versions, references, approval state.
2. Global Style Guide and Series Bible screens.
3. Visual Reference Manager.
4. Character and asset standards, with measurable style checks.
5. Context Pack export.
6. Proposal import.
7. Comparison and approval.
8. Composition (only after ADR-010 is accepted).

Each increment includes its tests, typecheck, build and documentation. Phase 4C does not start.
