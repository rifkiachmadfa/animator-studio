# Claude Context Pack (format 1.0)

`GET /v1/art/context?projectId=&episodeId=` (Art Direction → Context pack). Claude Projects do not unpack archives: extract it first.

```text
claude-context/
  CONTEXT_MANIFEST.json   versions, and size and SHA-256 of every other file
  STUDIO_STYLE_GUIDE.md   SERIES_BIBLE.md   CHARACTER_GUIDE.md
  ASSET_GUIDE.md          ASSET_REGISTRY.json   EPISODE_CONTEXT.md
  references/             style/, characters/<id>/ (definition, art, references), props/, locations/, other/
  package-contract/       package-spec.json, PACKAGE_SPEC.md, PROPOSAL_FORMAT.md, schemas/
```

- Character version: the episode pin, else the approved version, else the latest (marked not approved).
- Design assets: their latest version. All library characters are included, as the library is shared.
- Library files without a design asset id are listed by hash in the registry; their bytes are included only if used by a character or a reference.
- Deterministic: no timestamps or local paths, sorted entries, no compression. The same stored versions and the same CAS repository give the same bytes.
