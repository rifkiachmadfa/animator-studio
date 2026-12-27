# ADR-010: Composing episode packages from the library

Status: **Proposed. Not implemented.** Needs owner approval.

## Context
A pinned character version is only a record (ADR-008). A render draws what is inside `package.zip`. Package 1.0 is closed (`additionalProperties: false`), packages are immutable, and an import is rejected if the same `packageVersion` has other content.

## Proposal
Composition is an explicit action that turns a stored base package plus library selections into a **new** package. No schema change.

1. **Resolve.** Input: a base package record, the episode's character pins, and chosen design asset versions. Every file is read by hash and verified.
2. **Characters.** The pinned definition replaces `characters/<id>.json` with the same character id; a new character is added to the manifest.
3. **Asset bytes.** Each file is written under `assets/` and listed in the asset index with `sha256`, `bytes` and license. If a local asset id is already used by other bytes, it becomes `<character>-<id>` and the definition's variants are rewritten.
4. **Design assets** replace an asset whose package id equals the design asset key. Scenes are not otherwise edited.
5. **Pinning.** `reports/composition.json` in the ZIP records base package hash, character versions, design asset versions and hashes. `packageVersion` becomes the episode's highest for that `packageId` plus one.
6. **Validation.** The result goes through the normal import. Missing files, hash mismatches, or a pose, expression, part or variant used by a cue but absent in the new version stop composition; nothing is stored.
7. **Rendering** reads only the composed ZIP. No library lookup happens at render time.

## Compatibility
Old packages are never changed. The output is plain Package 1.0, readable by the current renderer.

## Questions for the owner
- Is matching design assets by package asset id enough, or should the owner map them by hand?
- Should a composed package raise `packageVersion`, or take a new `packageId`?
- Should only approved character versions be composable?
