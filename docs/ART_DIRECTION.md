# Art direction data model (migration 6, ADR-009)

| Table | Key | Holds |
|---|---|---|
| `art_documents` | kind, subject, version | JSON content. Kinds: studio (subject empty), series (project id), character (library id), asset-category |
| `design_assets` | key | name, category, description |
| `design_asset_versions` | asset key, version | hash of a `library_assets` file, note |
| `art_references` | id | subject type and id, version (0 = all), file hash, purpose, note |
| `art_proposals` | id | project, ZIP hash, title |
| `art_proposal_items` | proposal, ordinal | classification, item JSON, diagnostics, status, comment |

Document content: `sections` (named text), `palette`, `requiredViews`, `requiredParts`, `allowedKinds`, `locked` (studio), `width`, `height`, `approvedVersion` (character).

Style checks: palette (hex colours in SVG), dimensions (SVG, PNG and character canvas), reference views, rig parts, specification completeness (identity, proportions, permanent traits), allowed category. They cannot judge artistic similarity.
