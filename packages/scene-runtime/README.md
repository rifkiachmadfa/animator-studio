# @cas/scene-runtime

Deterministic scene runtime. Uses a CAS-owned frame evaluator (ADR-003). Never executes package code.

Current state (Phase 2D): package loading, runtime model, asset resolution, errors, frame evaluator, scene renderer, playback. No preview page yet.

```ts
const pkg = await loadPackage(files); // Map<path, Uint8Array>; throws PackageLoadError
const state = evaluate(pkg.scene('scene-001'), pkg.characters, 12); // local frame
pkg.assets.resolve('torso-base', 'svg').bytes;
```

`loadPackage` needs Web Crypto (Node 22, or a browser on HTTPS or localhost). Load trusted packages only: ZIP, SVG and media safety checks are not implemented.

`evaluate` is a pure function returning plain data. Part transforms are offsets from rest, and part opacity is not yet multiplied down the hierarchy.

## Renderer

```ts
const renderer = await mountScene(host, pkg, 'scene-001'); // resolves when images are decoded; shows frame 0
renderer.render(evaluate(pkg.scene('scene-001'), pkg.characters, 12));
renderer.destroy(); // removes the DOM and revokes object URLs
```

The default size is the render profile; pass `{ scale }` for a smaller preview. One renderer draws one scene; to change scene, destroy it and mount the next. Captions are not drawn yet (`renderer.unsupported` says so). Package SVG is loaded through `<img>`, never inlined.

## Playback

```ts
const player = await createPlayer(host, pkg, { scale: 0.5 }); // every scene mounted; frame 0, stopped
player.subscribe((state) => {}); // status, frame, time, fps, duration, sceneId, sceneFrame, ...
player.play();
player.pause();
player.seek(200); // global frame
player.seekScene('scene-002', 10);
player.stop(); // back to global frame 0
player.destroy();
```

The global integer frame is the only position. The clock only picks the frame that is due: a late tick skips frames. Reaching the last frame pauses, and `play()` then starts over. `createPlaybackController` is the same logic without a DOM. Playback is silent.

## Tests

`pnpm test` runs in Node. `pnpm test:browser` needs a built workspace and Chromium (`pnpm exec playwright install chromium`).
