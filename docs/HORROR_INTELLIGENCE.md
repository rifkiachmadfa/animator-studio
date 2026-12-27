# Horror Intelligence (rules 1.0.0)

Code: `packages/authoring/src/horror/`. Decisions: ADR-004 section 9, ADR-006. It proposes new `sfx` cues; nothing is added without acceptance. No randomness, clock, network or model. Package 1.0 is unchanged.

## Scene brief
Studio: the "Horror intelligence" panel (kept in the tab). CLI: `briefs` in `cas.project.json`.

```json
"briefs": {
  "scene-003": {
    "intensity": 5,
    "description": "Sesuatu muncul di lorong",
    "events": [{ "id": "e1", "kind": "jumpscare", "frame": 90, "trigger": true }]
  }
}
```

`cas-authoring suggest <project>` prints proposals. Accept by copying an `sfx` entry into the project; reject by listing its id in `rejectedSuggestions`.

## What is read
| From | Gives |
|---|---|
| Pose cues named step, walk, run | footsteps event |
| Movement of an element named door, pintu, gate | door event |
| Opacity steps on an element or plane named light, lamp, glow | light-flicker event |
| A ghost, figure, creature element appearing | presence event (never a trigger) |
| Captions and description | location context only, never an event |
| Brief | intensity, context, events, triggers |

Names are matched as whole words of element and image asset ids. Negation is not understood.

## Rules
| Sound | Wanted when | Peak target at intensity 3 |
|---|---|---|
| Tension bed (atmosphere, loop) | intensity set, 2-5 | -20 dBFS |
| Ambience (ambience or nature, loop) | intensity set, 1-3, clear location | -26 |
| Footsteps | footsteps or chase event | -12 |
| Door | door event; impact for door-burst | -9 |
| Light | light-flicker event | -24 |
| Presence (horror) | presence event, intensity 2-5 | -14 |
| Heartbeat | intensity 4-5, a threat and a character | -12 |
| Stinger | explicit trigger and intensity 4-5 | -6 |
| Creature, impact, object | creature-reveal; attack or door-burst; object event | -10, -6, -10 |

The target moves 2 dB per intensity step. Gain only turns a file down.

## Limits per intensity (1 to 5)
New one-shots per scene: 1, 2, 3, 4, 4. New loops: 1, 1, 2, 2, 2. Sounds together: 3, 4, 5, 6, 8 (never above 16). Atmospheric one-shots start at least 1.5, 1.5, 1, 0.5, 0.5 s apart. A stinger is not subject to the one-shot limit.

## Narration
Over a narration cue a sound's own gain is 6 dB lower (stinger 4). Presence and light sounds first try to move after it, at most 2 s. A voice-like sound that cannot move is dropped. Narration is never changed and nothing ducks. Narration added after a suggestion was accepted does not revise it; generate again and review.

## Choice and relevance
Candidates must fit category, required tags and role. Order: matching tags, least used, then lowest SHA-256(seed, scene, rule, event, sound, version). Relevance: brief event 70, detected event 60, intensity or context alone 50; +10 per matching tag up to 20; -15 over narration.

An existing sound of the same kind at the same time, recognised by file hash, stops a second one.

## Not covered by the current library
No ambience, nature, creature, impact, movement or general object sounds. The engine reports the gap and does not substitute.
