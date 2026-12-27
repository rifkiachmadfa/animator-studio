# Timeline and Cue Inspector (Phase 4D)

Status: **implemented; typecheck and build only. Not tested, not run in a browser, not owner-accepted.**

The timeline sits under the canvas in **Storyboard → Scene editor**. It shares the preview player, so there is one playhead. It edits the existing Package 1.0 data; saving is the ADR-011 package revision. No schema, API, database, evaluator, renderer or Audio Engine change.

## Time
The integer frame is the only stored time. Seconds are labels (`frame / fps`). Dragging rounds to whole frames. `end` is exclusive. Scene cues, captions and scene sound use local frames; episode-wide sound uses global frames.

## Tracks and cues
A track appears only when it has items.

| Track | Data | Editable |
|---|---|---|
| Camera x, y, zoom | `tween`, `set` | value, timing, easing, tween/set |
| Plane opacity, blur | `tween`, `set` | same |
| Element x, y, rotation, scaleX, scaleY, opacity | `tween`, `set` | same |
| Element visible | `set` | value, frame |
| Part transform and opacity | `tween`, `set` | same |
| Part variant | `set` | variant, frame |
| Pose | `pose` | pose, timing, easing |
| Expression | `expression` | expression, frame |
| Captions | `captions[]` | text, timing, font, size, colour, outline, y |
| Voice-over, Music, SFX | scene and manifest `audio[]` | sound, bus, timing, volume, trim, fades, loop |

A character element stays in its scene and keeps its `characterId`; cues never change the character definition.

## Controls
Click or drag the ruler to seek. Drag a block to move it; drag its edges to resize. With a block focused: `Delete` removes, `Ctrl/Cmd+D` duplicates, arrows move 1 frame (`Shift`: 10). `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` or `Ctrl+Y`: undo and redo (last 100 edits of this package, until it is saved or the tab is reloaded).

A new or duplicated cue is placed at the first free frame on its channel. Audio clips can share a scene and can overlap; duplicating a voice-over creates a new clip after the original while reusing its audio asset. Moving a visual cue onto another on the same channel is allowed, shown in red, and blocks saving (`TIMING_CUE_CONFLICT`).

## Limits
- Sound and caption fonts can only be assets **already in the package**. Adding library audio needs an extension of the composition contract (ADR and approval).
- One cue is selected at a time.
- A cue cannot be retargeted to another element or property; delete and add it.
- No rig editor, curve editor or keyframe interpolation beyond the listed easings. A plain SVG image can be moved and scaled but not rigged.
- Audio preview is that of the scene player. No waveforms.
