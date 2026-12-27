# ADR-010: Composing library content into episode packages

Status: **Proposed**. No Package 1.0 schema, renderer or Audio Engine change.

## Decision
The API builds a **new, self-contained package** from an imported base package and chosen approved library versions. The result goes through the normal import and validation and is stored like any package. Rendering never reads the library.

1. The user picks a base package and library versions for one episode.
2. Character: its `character.json` and art are copied from the library version. New assets get ids from the version's asset map and hashes.
3. Same character id as in the base: the definition is replaced. Art no longer used is removed.
4. Same asset id with different bytes used elsewhere: the composition is refused.
5. Missing poses, expressions or files fail validation; nothing is stored.
6. `packageId` is kept and `packageVersion` is raised. The base package is never changed.
7. `reports/library-lock.json` records character and asset ids, versions, SHA-256 and the base package hash. PACKAGE_SPEC section 1 makes `reports/` informational, so it cannot affect rendering.

## Compatibility
The output is ordinary Package 1.0 and renders with the current engine. Old packages and their frames are unaffected. Placing a **new** element in a scene (a prop or background not already used) is scene editing and belongs to 4C; 4B composition only adds or replaces characters and replaces existing art.

## Consequence
The ADR-008 episode pin becomes real only once a composed package is rendered. Until then it stays a record, and Studio must say so.
