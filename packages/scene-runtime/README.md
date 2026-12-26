# @cas/scene-runtime

Deterministic scene runtime. Uses a CAS-owned frame evaluator (ADR-003). Never executes package code.

Current state (Phase 2B): package loading, runtime model, asset resolution, errors, frame evaluator. No renderer yet.

```ts
const pkg = await loadPackage(files); // Map<path, Uint8Array>; throws PackageLoadError
const state = evaluate(pkg.scene('scene-001'), pkg.characters, 12); // local frame
pkg.assets.resolve('torso-base', 'svg').bytes;
```

`loadPackage` needs Web Crypto (Node 22, or a browser on HTTPS or localhost). Load trusted packages only: ZIP, SVG and media safety checks are not implemented.

`evaluate` is a pure function returning plain data. Part transforms are offsets from rest, and part opacity is not yet multiplied down the hierarchy.
