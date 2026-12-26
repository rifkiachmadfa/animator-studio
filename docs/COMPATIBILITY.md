# Package Compatibility Policy

## Version number
`schemaVersion` is `MAJOR.MINOR.PATCH`.

| Part | Meaning | Changes accepted input? |
|---|---|---|
| MAJOR | Field removed, renamed or reinterpreted | Yes |
| MINOR | New optional fields or new allowed values | Yes |
| PATCH | Wording and descriptions only | **No** |

## Reader rules
1. A reader supports an explicit list of `MAJOR.MINOR` versions.
2. A package is validated with the schema and semantics of **exactly** its declared `MAJOR.MINOR`. A 1.0 document using a 1.1 field is invalid.
3. An unsupported `MAJOR.MINOR` is rejected with `VERSION_UNSUPPORTED`.
4. PATCH is ignored. Each `MAJOR.MINOR` has one schema, so PATCH cannot change validation.
5. All documents in a package declare the same `MAJOR.MINOR`.

## Schema layout
`schemas/v1/1.0/`, `schemas/v1/1.1/`, and so on. A released directory is frozen except for descriptions. A later minor must accept every document of the earlier minor after only its version string is changed, with the same visual result.

1.0 is a draft until Phase 1 is complete, and may change without a version bump until then.

## Migration
Migration is an explicit, separate step that produces a **new package** with a new `schemaVersion`, `packageVersion` and hash. The importer never converts silently, and the original is kept. A new major needs an ADR, a migration note and, where feasible, a converter.

## Security rules are not schema versions
A validator may become stricter to close a vulnerability without changing `schemaVersion`. Such a change raises `validatorVersion`, is recorded in a changelog with its error code, and may reject a previously accepted package. Stored packages are revalidated before rendering when `validatorVersion` has changed.

## Stored packages and rendering
Imported packages are immutable. Each render records package hash, `schemaVersion`, `validatorVersion`, engine version and render profile. A runtime change that alters frames for an unchanged package requires a new engine version and a changelog note.
