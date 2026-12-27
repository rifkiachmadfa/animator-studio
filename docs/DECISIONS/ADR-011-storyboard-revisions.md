# ADR-011: Saving storyboard edits as package revisions

Status: **Proposed.** Implemented on the feature branch with Phase 4C; needs owner approval before merge. No Package 1.0 schema, rig, renderer or Audio Engine change. No database migration.

## Context
Stored packages are immutable and a render draws only what is inside `package.zip`. No existing route can persist a scene edit. ADR-010 (composition) was only proposed.

## Decision
- `GET /v1/packages/:id/documents` returns the JSON documents and the two reports below.
- `POST /v1/packages/:id/revisions` builds a new package from the base package, the edited scenes and library selections, and stores it through the normal import and validation.
- `GET /v1/art/check` returns the measurable style checks and guidance of one library version. Read only.
- One pure function, `composePackage` in `@cas/contracts`, is used by the Studio preview and by the API save.
- `packageId` is kept; `packageVersion` becomes the highest of the episode plus one. The base package is never changed.
- Only the newest version of a `packageId` can be the base (`409 REVISION_CONFLICT`).
- Scene names and descriptions are stored in `reports/storyboard.json`, library pins in `reports/library-lock.json`. Reports cannot affect rendering (PACKAGE_SPEC section 1).

## Library rules
- A character can be added only at its approved version, unless the package already pins that version.
- Design asset versions count as approved: they exist only through an owner action.
- Content is copied by hash. The same bytes keep one package asset id; a taken id gets a suffix.
- One definition per character id per package. Choosing another version replaces it in all scenes, after confirmation. Art made unused by that replacement is removed. Nothing else is pruned.
- A missing version or file stops the save (`422 ASSET_UNAVAILABLE`). Nothing is substituted.
- After a save the ADR-008 episode pin is set to the version the package holds.

## Relation to ADR-010
This implements the two ADR-010 proposals for content used by the scene editor. It answers their questions: raise `packageVersion`; rename a colliding asset id; only approved character versions.

## Consequences
- Each save stores a whole ZIP (uncompressed). Old versions can only be removed with the episode.
- A new episode still needs one imported package; there is no blank package.
- Episode-wide audio keeps its global frames when scenes move. The Studio warns and trims only on request.
