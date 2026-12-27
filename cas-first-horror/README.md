# CAS First Horror Sample: "Kamar 307"

A CAS Production Package 1.0: 3 scenes, 450 frames (15 s), 30 FPS, 1080x1920, language `id`.

This package loads in the scene runtime without warnings and plays in the Studio preview. Audio and captions are part of the preview. It has **not** been rendered to video: the render service (Phase 3) does not exist yet, and ZIP, SVG and media checks are still missing.

## Story

| Scene | Time | Action | Caption |
|---|---|---|---|
| `scene-001` | 0-5 s | Fade in. Sari walks into the corridor, lamps flicker, she blinks. | Pukul 02.13. Lantai tiga seharusnya kosong. |
| `scene-002` | 5-10 s | Door 307 creaks open, camera pushes in, Sari turns wary, then scared. | Kamar 307 sudah dikunci sejak tiga tahun lalu. |
| `scene-003` | 10-15 s | A figure appears in the doorway, Sari recoils, blackout, the figure is beside her. Fade out. | Lalu ada yang berdiri di balik pintu itu. / “Kamu terlambat, Sari.” |

## Depth planes (back to front)

| Plane | Parallax | Content |
|---|---|---|
| `pl-end` | 0.25 | End wall PNG (background) |
| `pl-doorway` | 0.25 | Distant figure and door 307 leaf |
| `pl-corridor` | 0.6 | Corridor shell PNG with transparent opening, wall lamps (midground) |
| `pl-light` | 0.6 | Lamp glows, `screen` |
| `pl-apparition` | 0.8 | Close figure, hidden until scene 3 |
| `pl-character` | 1.0 | Sari and floor shadow |
| `pl-foreground` | 1.5 | Plant and luggage trolley, blurred (foreground) |
| `pl-vignette` | 0 | Vignette, `multiply` |
| `pl-blackout` | 0 | Blackout layer |

## Character `sari` (status `draft`, not approved canon)

15 parts: torso, head, hair back and front, two eyes, two brows, mouth, two arms, two forearms, two legs.
Poses: `neutral`, `step_left`, `step_right`, `alert`, `recoil`.
Expressions: `calm`, `wary`, `scared`, `terrified`.

## Audio

All sounds are synthesised (48 kHz, 16-bit, mono): drone loop, lamp buzz, footsteps, door creak, heartbeat loop, whisper, sting. The whisper is a wordless noise effect, not recorded speech, and plays on the `sfx` bus (changed from `narration` in `packageVersion` 3; the mix is the same).

## Licensing

Art and audio were created for CAS Studio. The caption font is Oswald SemiBold (Latin subset), SIL Open Font License 1.1; see `reports/font-license-oswald.md`.
