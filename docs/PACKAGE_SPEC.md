# CAS Production Package Specification 1.0

Status: Draft for approval. JSON Schemas under `schemas/v1/1.0/` will implement this document. Once they exist, schemas define structure and this document defines semantics. A conflict between them is a defect.

"Must" is normative. A violation is a validation error unless it is called a warning.

## 1. Layout

A package is a ZIP with `manifest.json` at its root (no wrapper folder).

```text
manifest.json
assets.json
render-profile.json
scenes/<sceneId>.json
characters/<characterId>/character.json
characters/<characterId>/parts/*.svg
backgrounds/  props/  audio/  fonts/
README.md          optional, informational
reports/           optional, informational (.json, .md)
```

- Allowed extensions: `.json .svg .png .webp .wav .woff2`, plus `.md` for `README.md` and `reports/`.
- Paths are relative and `/`-separated. Each segment matches `[a-z0-9][a-z0-9._-]*`. `README.md` at the root is the only exception.
- Maximum path length 180 characters, maximum depth 6 segments.
- Informational files must pass ZIP safety and size checks. Their content is never parsed for meaning and never affects rendering.

## 2. Conventions

- IDs match `^[a-z][a-z0-9_-]{0,63}$`.
- Every JSON document outside `reports/` has `schemaVersion` (see `COMPATIBILITY.md`).
- Unknown properties are errors.
- JSON is UTF-8 without BOM, maximum nesting depth 32, no duplicate object keys. Numbers must be finite.
- Time is an integer number of frames. `fps` is 24, 25, 30 or 60.
- Units are logical stage pixels. Origin is top-left, x points right, y points down. Rotation is in degrees, clockwise. Opacity is 0 to 1.
- Colors are sRGB, `#RRGGBB` or `#RRGGBBAA`, with straight (not premultiplied) alpha. Compositing is defined in section 8.

| Value | Range |
|---|---|
| stage width, height | integer, 16 to 4096 |
| x, y (any) | -100 000 to 100 000 |
| rotation | -36 000 to 36 000 |
| scaleX, scaleY | -100 to 100 |
| element width, height | greater than 0, up to 16 384 |

## 3. Timebase

One timebase, `manifest.fps`, applies to scenes, cues, captions, transitions, audio and the render.

- A scene with `durationFrames = D` consists of local frames `0 .. D-1`.
- Every interval is half-open: `[startFrame, startFrame + durationFrames)`, with `startFrame >= 0` and `durationFrames >= 1`.
- Scenes play in manifest order without gaps or overlap. Scene `i` starts at global frame `offset(i) = D(0) + ... + D(i-1)`.
- Total frames `T = sum of D`. The renderer outputs exactly the global frames `0 .. T-1`. There is no extra end frame, and audio never extends the video.
- Video duration is `T / fps` seconds. The audio mix is exactly `T * spf` samples, where `spf = 48000 / fps` (2000, 1920, 1600 or 800).

Scenes are independent: no animated state carries from one scene to the next.

## 4. Manifest

| Field | Required | Meaning |
|---|---|---|
| `schemaVersion` | yes | e.g. `"1.0.0"` |
| `packageId` | yes | Stable ID of the production |
| `packageVersion` | yes | Integer >= 1, raised on every new export |
| `title`, `language` | yes | 1 to 200 characters; BCP-47 tag |
| `fps` | yes | Timebase |
| `stage` | yes | `{ width, height }` |
| `renderProfile`, `assetIndex` | yes | Paths |
| `scenes` | yes | 1 or more `{ id, path, transitionIn?, transitionOut? }` |
| `characters` | yes | `{ id, path }`, may be empty |
| `audio` | no | Audio cues on the global timeline |

A manifest entry's `id` must equal the `id` inside the referenced document.

### Transitions

`{ "type": "cut" }` (default) or `{ "type": "fade", "durationFrames": n }` with `n >= 1`. A fade is a black layer above everything, including captions, with this alpha at local frame `f`:

```text
transitionIn :  f < n        alpha = 1 - f / n
transitionOut:  f >= D - n   alpha = (f - (D - n) + 1) / n
otherwise                    alpha = 0
```

The first frame of a fade-in and the last frame of a fade-out are fully black. `n_in + n_out <= D`. Transitions do not change durations or affect audio.

```json
{
  "schemaVersion": "1.0.0",
  "packageId": "sample-hallway",
  "packageVersion": 1,
  "title": "Sample Hallway",
  "language": "id",
  "fps": 30,
  "stage": { "width": 1080, "height": 1920 },
  "renderProfile": "render-profile.json",
  "assetIndex": "assets.json",
  "scenes": [
    { "id": "scene-001", "path": "scenes/scene-001.json",
      "transitionIn": { "type": "fade", "durationFrames": 15 } }
  ],
  "characters": [
    { "id": "test-mannequin", "path": "characters/test-mannequin/character.json" }
  ]
}
```

## 5. Assets and references

`assets.json` holds `assets[]` of `{ id, type, path, sha256, bytes, license? }`. `type` is `svg`, `image` (PNG, WebP), `audio` (WAV) or `font` (WOFF2). `sha256` is 64 lowercase hex characters. Hash, size, type and file signature must match the file.

Every reference must resolve:

| Reference | Must resolve to |
|---|---|
| manifest `renderProfile`, `assetIndex`, `scenes[].path`, `characters[].path` | a JSON file of that kind |
| part variant | asset of type `svg` |
| image element `assetId` | `svg` or `image` |
| `assetId` of an audio cue | `audio` |
| caption `fontAssetId` | `font` |
| element `characterId` | manifest character |
| `pose`, `expression`, anchor `partId`, part and variant names | defined in that character |
| cue `planeId`, `elementId`, `partId` | present in the same scene |

- Documents refer to media by asset ID, never by path or URL.
- Every JSON file outside `reports/` must be referenced by the manifest.
- Every media file must be listed in `assets.json`, and every listed path must exist once.
- An unused asset or character is a warning.
- An `audio` asset whose `license` is absent or blank is warning `ASSET_LICENSE_MISSING`. The package stays valid.

Uniqueness: asset, scene and character IDs per package; plane, element and cue IDs per scene; audio cue IDs per package.

## 6. Character

| Field | Meaning |
|---|---|
| `id`, `name` | Identity |
| `designVersion` | Integer >= 1; raised on any change to approved art or rig |
| `status` | `draft`, `approved` or `test-fixture` |
| `canvas` | `{ width, height }`: the character's layout box |
| `parts[]` | `{ id, parentId, position, pivot, drawOrder, variants, defaultVariant }` |
| `anchors[]` | `{ id, partId, x, y }`, named points in part coordinates; no rendering effect in 1.0 |
| `expressions` | name -> `{ partId: variantName }` |
| `poses` | name -> `{ partId: { x?, y?, rotation?, scaleX?, scaleY? } }` |
| `voice`, `usageNotes`, `palette` | Optional authoring metadata |

- 1 to 100 parts. Exactly one root (`parentId: null`); no cycles.
- All variants of one part have the same `viewBox`, starting at `0 0`. One viewBox unit is one asset pixel. Content outside the viewBox is clipped.
- `pivot` is in the part's asset coordinates. `position` places that pivot in the parent's asset coordinates (canvas coordinates for the root).
- Pose and cue transforms are **offsets from rest**: x, y and rotation are added (rest 0), scales multiply (rest 1). Omitted pose fields are rest.
- `drawOrder` is a unique integer within the character, independent of the hierarchy.
- The **pose domain** is every part named in any entry of `poses`. The **expression domain** is every part named in any entry of `expressions`. They limit what `pose` and `expression` cues write (section 10.1). Growing either domain requires a new `designVersion`.

## 7. Scene

`{ schemaVersion, id, durationFrames, backgroundColor, camera, planes[], cues[], captions[], audio[] }`. The arrays `cues`, `captions` and `audio` may be empty. `backgroundColor` must be opaque.

`planes[]` are listed back to front. Each is `{ id, role, parallax, blur?, opacity?, blendMode?, elements[] }`.

| Field | Meaning |
|---|---|
| `role` | `background`, `far`, `mid`, `character`, `foreground`, `overlay` (label only) |
| `parallax` | 0 to 2. `0` is fixed to the screen, `1` follows the camera exactly |
| `blur` | 0 to 64, default 0 (section 9) |
| `opacity` | default 1 |
| `blendMode` | `normal` (default), `multiply`, `screen` |

Elements draw in list order. Common fields: `id`, `type`, `x`, `y`, `rotation` (0), `scaleX` (1), `scaleY` (1), `opacity` (1), `visible` (true), `anchorX`, `anchorY` (0 to 1).

| `type` | Extra fields | Default anchor |
|---|---|---|
| `image` | `assetId`, `width`, `height` | 0.5, 0.5 |
| `character` | `characterId`, `pose?`, `expression?` | 0.5, 1 |
| `fill` | `width`, `height`, `paint` | 0.5, 0.5 |

An image is stretched to exactly `width × height`. Particle effects are not part of 1.0.

### Paint and gradient coordinates

Gradient coordinates are relative to the fill's own box: `(0,0)` top-left, `(1,1)` bottom-right. They transform with the element.

```text
{ "type": "solid",  "color": "#RRGGBBAA" }
{ "type": "linear", "from": {x,y}, "to": {x,y}, "stops": [...] }
{ "type": "radial", "center": {x,y}, "radiusX": r, "radiusY": r, "stops": [...] }
```

- Points are -10 to 10; `from` and `to` differ; radii are greater than 0 and at most 10, as fractions of box width and height.
- Linear: the gradient parameter is the projection of the point onto `from -> to`, measured in box pixels. Color is constant perpendicular to that line.
- Radial: the parameter is `sqrt((dx/rx)^2 + (dy/ry)^2)` with all values in box pixels.
- 2 to 8 stops `{ offset, color }`, offsets 0 to 1 and non-decreasing. Outside the range the end colors extend.
- `fill` gradients interpolate **premultiplied** colors. Gradients inside an SVG file follow SVG rules (straight alpha). A runtime must not draw a `fill` with SVG gradient interpolation.

## 8. Transforms, anchors, visibility, compositing

Column vectors; in a product the rightmost matrix applies first.

```text
element    M_e    = T(x, y) · R(rotation) · S(scaleX, scaleY) · T(-anchorX·w, -anchorY·h)
camera     M_cam  = T(C) · S(s) · T(-C - p·(camera - C))
root part  M_root = M_e · T(position + offset) · R · S · T(-pivot)
child part M_part = M_parent · T(position + offset) · R · S · T(-pivot)
screen point      = M_cam · (M_e or M_part) · local point
```

`C` is the stage center, `p` the plane's parallax, `s = zoom ^ p`. `camera` is `{ x, y, zoom }`: the stage point at the screen center, and a zoom from 0.25 to 4. Neutral is `(width/2, height/2, 1)`. Planes have no transform of their own. Output pixels are screen points times `profile.width / stage.width`.

**Anchors.** `(x, y)` places the element's anchor. Rotation and scale turn around it. For a character, `w × h` is `canvas`, not the bounds of the drawn art; poses never move the anchor. A negative scale mirrors around the anchor.

**Visibility.** `visible: false` draws nothing for the element, including all character parts. Its properties are still evaluated. Parts have no `visible` property.

**Clipping and masking.** The stage rectangle clips the final image. A part is clipped to its own viewBox. A character's canvas does not clip. There are no scene-level masks in 1.0; `clipPath` and `mask` work only inside one SVG file.

**Opacity.**
- Part opacity is multiplied down the hierarchy and applied to each part separately.
- Character element opacity applies to the finished character as one group, so overlapping joints do not show through.
- Element and plane opacity are group opacity.

### Compositing

All values are 0 to 1 in sRGB, without linearization. `(C, A)` is a **premultiplied** color and its alpha.

```text
premultiply    C = color * A
source-over    Co = Cs + Cb*(1 - As)        Ao = As + Ab*(1 - As)
opacity o      (C, A) -> (C*o, A*o)
```

A plane layer `(cs, as)` is combined with the backdrop color `cb`, which is always opaque:

| `blendMode` | Result `co`, per channel |
|---|---|
| `normal` | `cs + cb*(1 - as)` |
| `multiply` | `cb*(1 - as + cs)` |
| `screen` | `cb + cs*(1 - cb)` |

Example: `cb = 0.8`, source color 0.5 at alpha 0.5 (`cs = 0.25`) gives 0.65, 0.60 and 0.85.

**Order**, for each frame:
1. Backdrop = `backgroundColor`, alpha 1.
2. For each plane, back to front: start a transparent, unbounded layer. Render each element as its own group, apply its opacity, and composite it with source-over.
3. Blur the premultiplied layer, apply plane opacity, combine with the backdrop using `blendMode`, and clip to the stage.
4. Draw captions in list order. Each caption is one group (outline, then fill) composited with source-over.
5. Apply the transition: `co = c * (1 - alpha)`.

Inside a character, parts composite with source-over in `drawOrder`, each with its inherited opacity; element opacity then applies to the group.

A runtime must set isolation, blending and opacity explicitly and must not rely on browser defaults. The formulas are the reference in real numbers; 8-bit rounding is covered by test tolerances.

## 9. Blur

`blur` is the standard deviation of a Gaussian blur in logical stage pixels, measured on screen. It is not scaled by camera zoom. At output it is multiplied by `profile.width / stage.width`. Content is treated as transparent outside the plane's painted area, so a blurred full-frame image fades at the stage edges unless it is larger than the stage.

## 10. Animation cues

| `type` | Fields | Effect |
|---|---|---|
| `tween` | `target`, `property`, `startFrame`, `durationFrames`, `to`, `easing` | Interpolates to `to` |
| `set` | `target`, `property`, `startFrame`, `to` | Changes instantly |
| `pose` | `target`, `pose`, `startFrame`, `durationFrames`, `easing` | Tweens the pose domain |
| `expression` | `target`, `expression`, `startFrame` | Sets variants of the expression domain |

Every cue has an `id`. `startFrame < D` and, where present, `startFrame + durationFrames <= D`.

`target` is exactly one of `{ "camera": true }`, `{ "planeId" }`, `{ "elementId" }`, `{ "elementId", "partId" }`.

| Target | `tween` or `set` | `set` only |
|---|---|---|
| camera | `x y zoom` | |
| plane | `opacity blur` | |
| element | `x y rotation scaleX scaleY opacity` | `visible` (boolean) |
| part | `x y rotation scaleX scaleY opacity` | `variant` (name) |

`to` is absolute (not relative) and must be in the property's range. For parts it is an absolute offset from rest.

### 10.1 Channels and base values

A **channel** is one `(target, property)` pair. Before evaluation, expand:

- `pose` -> five tweens (`x y rotation scaleX scaleY`) for every part in the **pose domain**, using rest for parts and values the pose omits. Parts outside the domain are not written.
- `expression` -> one `variant` set for every part in the **expression domain**, using `defaultVariant` for parts the expression omits. Parts outside the domain keep their value.

The `target` of both is `{ "elementId" }` of a character element.

The base value of a channel comes only from package data:

| Channel | Base value |
|---|---|
| camera | `scene.camera` |
| plane | plane field or its default |
| element | element field or its default |
| part transform | element `pose`, otherwise rest |
| part opacity | 1 |
| part variant | element `expression`, otherwise `defaultVariant` |

### 10.2 Conflicts

After expansion, each cue occupies `[startFrame, end)` on its channel, where `end = startFrame + durationFrames` for tweens and `startFrame + 1` for sets. **Two intervals on one channel must not overlap.** Touching intervals (`a.end = b.startFrame`) are allowed. The validator sorts by channel, then `startFrame`, and compares neighbours. Array order of `cues` never affects the result.

### 10.3 Evaluation

`value(channel, f)` is defined as:

```text
cues = cues of the channel sorted by startFrame
v = base
for c in cues:
    if c.startFrame > f: break
    if c is set:                 v = c.to
    else:
        end = c.startFrame + c.durationFrames
        if f >= end:             v = c.to
        else:                    v = v + (c.to - v) * ease((f - c.startFrame) / c.durationFrames)
return v
```

- A tween's start value is the channel's value just before it: the previous cue's `to`, or the base. It is never read from the DOM or from an earlier render.
- After a tween or set, the value **holds** until the next cue on that channel or the end of the scene.
- Calculations use IEEE 754 doubles without intermediate rounding.
- The result depends only on the package and `f`. Frames may be rendered in any order.

### 10.4 Endpoints

A tween over `[s, s+d)` shows its start value at frame `s`. It reaches `to` at frame `s+d`. If `s+d = D`, that frame does not exist: the last frame shows `ease((d-1)/d)`, and no frame is added. This is valid and produces warning `TIMING_ENDPOINT_NOT_SHOWN`. To show the end value, use `s+d <= D-1`.

Example: base 0, tween A `[10, 20)` to 100, tween B `[20, 30)` to 50, linear. Frames 9, 10, 15, 20, 25, 30 give 0, 0, 50, 100, 75, 50.

### 10.5 Easing

| `easing` | `ease(t)` |
|---|---|
| `linear` | `t` |
| `quad-in` | `t*t` |
| `quad-out` | `1-(1-t)*(1-t)` |
| `quad-in-out` | `t<0.5 ? 2*t*t : 1-(-2*t+2)*(-2*t+2)/2` |
| `cubic-in` | `t*t*t` |
| `cubic-out` | `1-(1-t)*(1-t)*(1-t)` |
| `cubic-in-out` | `t<0.5 ? 4*t*t*t : 1-(-2*t+2)*(-2*t+2)*(-2*t+2)/2` |
| `sine-in-out` | `-(cos(pi*t)-1)/2` |

None overshoots, so values stay between their endpoints.

## 11. Audio

`{ id, assetId, bus, startFrame, durationFrames, trimStartFrames?, gainDb?, fadeInFrames?, fadeOutFrames?, loop? }`

| Field | Rule |
|---|---|
| `bus` | `narration`, `music`, `sfx` (label; no bus processing in 1.0) |
| `gainDb` | -60 to 12, default 0 |
| `trimStartFrames`, `fadeInFrames`, `fadeOutFrames` | >= 0, default 0 |
| `loop` | default false |

**Source format.** RIFF WAVE, PCM integer 16 or 24 bit (format tag 1, or `WAVE_FORMAT_EXTENSIBLE` with the PCM subformat), 48 000 Hz, mono or stereo. Chunk sizes must be consistent and the data size a whole number of sample frames. Mono plays equally on both channels.

**Placement.** Scene cues use local frames and must end within the scene. Manifest cues use global frames and must end within `T`. A scene cue starts at global sample `(offset + startFrame) * spf`.

**Trim and loop.** Let `L` be source length in samples, `a = trimStartFrames * spf`, `N = durationFrames * spf`, and `n` a sample index from `0` to `N-1`.

```text
a < L                      always required
loop = false:  require a + N <= ceil(L / spf) * spf
               sample = source[a + n] if a + n < L, else 0
loop = true :  sample = source[a + (n mod (L - a))]
```

Looping repeats the region from the trim point to the end of the file, with no crossfade. Without `loop`, only the last partial frame of the source is padded with zeros (less than one frame).

**Gain.** `g(n) = 10^(gainDb/20) * fadeIn(n) * fadeOut(n)`, where with `Ni`, `No` the fade lengths in samples: `fadeIn = n/Ni` if `n < Ni`, else 1; `fadeOut = (N-1-n)/No` if `n >= N-No`, else 1. `fadeInFrames + fadeOutFrames <= durationFrames`.

**Mix.** Integer samples are normalized by 32 768 (16 bit) or 8 388 608 (24 bit). Cues are summed in 64-bit floating point in ascending `id` order, without scaling by the number of inputs, then clipped to `[-1, 1]`. The render diagnostics report the number of clipped samples. No ducking, limiting or loudness normalization in 1.0.

**Encoded output.** AAC adds encoder delay and padding. The output must have exactly `T` video frames, and `0 <= decoded samples - T * spf < 1024`.

## 12. Captions

`{ id, startFrame, durationFrames, text, fontAssetId, fontSize, color, outlineColor?, y }`

- Same interval rules as cues; must end within the scene.
- Screen space: not affected by camera, planes or blur. Captions draw in list order.
- `text`: 1 to 200 characters, at most 6 lines, lines split only at `\n`; no automatic wrapping.
- `fontSize` 8 to 512. `y` is the top of the first line box; line height is `1.25 * fontSize`; each line is centered at `width / 2`.
- With `outlineColor`, both colors must be opaque. An outline of `fontSize / 12` outside the glyphs is drawn behind the fill.
- Only the referenced font is used. A missing glyph is a render error, never a fallback to a system font.
- `y` outside 10% to 80% of stage height is a warning.

## 13. Render profile

`{ schemaVersion, id, width, height, fps, container: "mp4", video: { codec: "h264", pixelFormat: "yuv420p", crf }, audio: { codec: "aac", bitrateKbps, sampleRate: 48000, channels: 2 }, color: "bt709" }`

**Color conversion.** Composited R'G'B' values are taken as BT.709 without a transfer conversion, converted to limited-range `yuv420p` with the **BT.709 matrix**, and the stream is tagged with BT.709 primaries, transfer and matrix. An encoder default must not be relied on.

`fps` must equal the manifest's. `width` and `height` are even, at most 4096, and `width * stage.height = height * stage.width`. `crf` is 0 to 51; `bitrateKbps` 64 to 320.

## 14. SVG rules

Violations are rejected, never repaired.

**Parsing.** UTF-8 only. The file is rejected if it contains a DOCTYPE or any markup declaration. The parser must have DTD processing and external entity resolution disabled. Only the five predefined XML entities and numeric character references are allowed. No processing instructions (other than the XML declaration), CDATA or XInclude.

**Content.**
- Elements: `svg g defs path rect circle ellipse line polyline polygon linearGradient radialGradient stop clipPath mask use title desc`, in the SVG namespace only.
- Attributes: an allowlist of geometry and presentation attributes, published with the schemas. No `style`, `on*` or `xlink:*`.
- `href` must be `#id`; `url()` must be exactly `url(#id)`. Targets must exist in the same file.
- No scripts, `foreignObject`, animation elements, text, raster images or external references.
- Maximum nesting depth 64 and 20 000 elements. No reference cycles. A `use` may not target content that contains another `use`; at most 1000 `use` elements.

The runtime must namespace internal IDs **per mounted instance**, including the same file mounted twice.

## 15. Limits

MB means 1 048 576 bytes.

| Item | Maximum |
|---|---|
| ZIP file / total expanded | 200 MB / 400 MB |
| Entries (files and directories) | 500 |
| Audio file | 120 MB and 10 minutes |
| Other binary file | 50 MB |
| JSON or SVG file | 1 MB |
| Compression ratio of any entry over 10 MB expanded | 100:1 |
| PNG or WebP | 8192 px per side and 40 megapixels |
| Scenes / cues per scene (before expansion) / captions per scene | 100 / 2000 / 200 |
| Audio cues per package / sounding at once | 500 / 16 |
| Total duration | 600 × fps frames (10 minutes) |

## 16. ZIP and file safety

**Structure.** Reject: ZIP64, multi-disk, encrypted entries, methods other than store and deflate, data before the first entry or after the end record, overlapping entry data, local headers that disagree with the central directory (name, method, and CRC and sizes, or the data descriptor when used), and the Unicode path extra field.

**Names.** Checked on the raw bytes before any file system use. Reject absolute paths, `..`, `.`, backslashes, NUL, duplicate names (also compared case-insensitively), and a name that is both a file and a directory. Directory entries must be empty and follow the path rules.

**Types.** Reject symlinks and special files.

**Extraction.** Limits are enforced on **bytes actually produced** while decompressing; the stream is aborted as soon as a per-file or total limit is exceeded. Declared sizes are only used to reject early, and a mismatch with actual size or CRC-32 is an error. Files are created exclusively in a new temporary directory, which is removed on any failure.

**Signatures.** Content must match the extension:

| Type | Check |
|---|---|
| PNG | signature, `IHDR`, ends at `IEND`; no `acTL`, `iCCP`, `gAMA`, `cHRM` or `eXIf` chunk |
| WebP | `RIFF....WEBP`, consistent size; no animation, `ICCP` or `EXIF` chunk |
| WAV | section 11 |
| WOFF2 | `wOF2`, header length equals file size, declared decompressed size at most 50 MB |
| SVG | XML with an `svg` root (section 14) |
| JSON | parses under section 2 |

Nothing from a package is executed, imported or evaluated.

## 17. Validation report

`{ valid, schemaVersion, validatorVersion, packageHash, errors[], warnings[], stats }`

Each issue is `{ code, severity, file, pointer, message }`, where `pointer` is a JSON Pointer or empty. Prefixes: `ZIP_ PATH_ VERSION_ SCHEMA_ REF_ TIMING_ ASSET_ SVG_ LIMIT_`.

`valid` is true only when `errors` is empty. `packageHash` is the SHA-256 of the ZIP bytes, or `null` if the ZIP exceeds its size limit. Issues are sorted by file, pointer and code, and each list is capped at 200. A safety failure (`ZIP_`, `PATH_`, `LIMIT_`) stops validation. The same bytes and `validatorVersion` give the same report.

## 18. Determinism

| Level | Guarantee |
|---|---|
| Animation values | Identical in the same JavaScript engine; within 1e-9 across engines |
| PCM before encoding | Within 1e-6 |
| Pixels | Only within the same pinned render image |
| MP4 bytes | Not guaranteed |

`engineVersion` identifies the render image digest. Test cases and the render environment are in `TEST_PLAN.md`.
