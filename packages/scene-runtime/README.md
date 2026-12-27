# @cas/scene-runtime

Deterministic scene runtime. Uses a CAS-owned frame evaluator (ADR-003). Never executes package code.

Current state (A3): package loading, runtime model, asset resolution, errors, frame evaluator, scene renderer with captions, playback with sound.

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

The default size is the render profile; pass `{ scale }` for a smaller preview. One renderer draws one scene; to change scene, destroy it and mount the next. Package SVG is loaded through `<img>`, never inlined.

## Captions

Drawn per `PACKAGE_SPEC.md` section 12, above all planes and below the fade layer, in screen space. `evaluate()` alone decides which captions a frame shows.

- Each caption is one inline SVG built at mount: all outlines first, then all fills; round joins; lines split only at `\n`.
- The baseline centers the font's `hhea` ascent to descent span in the `1.25 * fontSize` line box.
- The referenced WOFF2 is loaded as a `FontFace` under a private family name before `mountScene` resolves, and removed on `destroy`.
- Before drawing, every character of every caption is looked up in the font's `cmap`. A missing one fails the mount with `GLYPH_MISSING` (caption ID, font asset and code point). An unusable font fails with `ASSET_INVALID`. `createPlayer` mounts every scene, so both appear at load.
- The check is per code point and does no Unicode normalization: a decomposed accent (letter plus combining mark) needs the mark in the font.
- Fonts must have a Unicode `cmap` of format 0, 4, 6 or 12. Font collections and symbol-only fonts are rejected.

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

The global integer frame is the only position. The clock only picks the frame that is due: a late tick skips frames. Reaching the last frame pauses, and `play()` then starts over. `createPlaybackController` is the same logic without a DOM.

## Sound

```ts
const player = await createPlayer(host, pkg, { audio: true }); // resolves when the mix is ready
player.audio.getState(); // none | ready | suspended | unavailable (with reason)
player.audio.subscribe((state) => {});
```

Silent unless `audio` is given. `@cas/audio` mixes the whole timeline once into one `AudioBuffer`; each play or seek starts one source at sample `frame * spf`, after stopping the previous one. While sound works, the audio device's time is the playback clock (ADR-004 section 6), and the last frame lasts its full duration. `play()` must be called from a user gesture the first time, or the browser keeps the device suspended and the picture waits. If sound cannot be prepared or started, the picture plays on the normal clock and the state gives the reason.

A package the validator rejects (a missing or invalid WAV, for example) still does not load at all.

Limits:
- The mix is held as 32-bit float stereo: about 230 MB for 10 minutes. Mixing 10 minutes took 1 to 4 s in Node on one core; browsers are not measured.
- The picture follows the device's processing time, not the speaker. On high-latency outputs (Bluetooth) the sound arrives after the picture; `outputLatency` is not compensated.

## Tests

`pnpm test` runs in Node. `pnpm test:browser` needs a built workspace and Chromium (`pnpm exec playwright install chromium`).

Golden frames in `tests/golden/linux-x64/` hold for Linux x64 with the pinned Playwright Chromium; on other platforms those tests are skipped. After an intended change of the pictures, run `UPDATE_GOLDEN=1 pnpm test:browser golden`, look at every changed image and record the change in `COMPATIBILITY.md`.
