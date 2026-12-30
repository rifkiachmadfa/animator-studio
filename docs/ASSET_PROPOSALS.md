# Asset proposals (format 1.0)

Claude returns changes to the library as a ZIP, separate from episode packages. CAS follows the ZIP safety rules of PACKAGE_SPEC section 16: lowercase paths; only `.json`, `.svg`, `.png`, `.webp`, `.wav`, `.woff2`. At most 100 MB. Import it from a project’s **Aset** page.

`proposal.json` at the root:

```json
{
  "proposalVersion": "1.0",
  "packageSchemaVersion": "1.0.0",
  "title": "Episode 3 assets",
  "items": [
    { "type": "existing-asset", "assetId": "old-lantern", "version": 1 },
    { "type": "new-asset", "assetId": "rusty-key", "name": "Rusty key", "assetKind": "prop",
      "file": "files/rusty-key.svg", "license": "Original, made with Claude",
      "references": [{ "file": "refs/rusty-key-color.png", "purpose": "color" }] }
  ]
}
```

Unknown fields are errors. `sha256` is optional and checked when present. New files need `license`.

| `type` | Fields |
|---|---|
| `existing-asset` | `assetId`, `version`, `sha256?` |
| `existing-character` | `characterId`, `version` |
| `new-asset` | `assetId`, `name`, `assetKind`, `file`, `license`, `sha256?`, `description?`, `references?` |
| `asset-change` | `assetId`, `baseVersion`, `proposedVersion`, `description`, `file`, `license`, `sha256?`, `references?` |
| `new-character` | `definition`, `assets`, `license`, `description?`, `references?` |
| `character-change` | `characterId`, `baseVersion`, `proposedVersion`, `description`, `definition`, `assets`, `license`, `references?` |
| `reference` | `target: { type: studio, series, character or asset, id? }`, `file`, `purpose`, `license`, `note?` |
| `episode-variant` | `of: { characterId or assetId }`, `baseVersion`, `description`, `files?`, `license?` |

- `assetKind`: prop, background, location, vehicle, environment, decoration, effect, other.
- `purpose`: front, side, back, three-quarter, expression-sheet, pose-sheet, silhouette, color, material, composition, lighting, style, general.
- `definition` is a Package 1.0 character object, or the path of its JSON file in the ZIP.
- `assets` maps each local asset id to a path in the ZIP, or to `{ "sha256": "..." }` for a library file.
- `baseVersion` must be the latest version and `proposedVersion` the next one.

## Review
Items are `resolved` (existing), `invalid`, `pending`, `revision`, `approved` or `rejected`. Approval repeats all checks, so an item made stale by another approval is refused. A revision request is answered with a new proposal. Approving a character or a change to it also marks that version as the approved design. Approving an episode variant records the decision only.

Diagnostic codes include `ASSET_UNKNOWN`, `VERSION_UNKNOWN`, `VERSION_CONFLICT`, `FILE_MISSING`, `FILE_INVALID`, `HASH_MISMATCH`, `DUPLICATE_ASSET`, `DUPLICATE_ITEM`, `LICENSE_MISSING` and the Package 1.0 rig codes.

## Character identity

New characters follow one CAS identity (`apps/api/src/art/identity.ts`). The character prompt ZIP carries it as `CHARACTER_IDENTITY.md` with a neutral example rig in `example-character/`. It sends no old character art, style references, studio style guide or asset guide. Importing a new character without every standard expression or part gives a warning, not an error.
