# ADR-003: Animation Engine and GSAP License

- Status: Accepted (option B). Decided by the project owner for Phase 2.
- Date: 2026-12-27

## Context
ADR-001 selects GSAP. Its Standard "No Charge" license lists as a prohibited use, without prior written consent, tools that let users build visual animations without code in competition with Webflow. CAS Studio plans a timeline and cue editor (Phase 4). Whether that is covered is a legal question this ADR does not answer.

License: https://gsap.com/community/standard-license/ (checked 2026-12-26; re-check before deciding).

## Options
| Option | For | Against |
|---|---|---|
| A. GSAP after written confirmation from Webflow | Matches ADR-001, mature tooling | Third-party dependency; terms can change for later versions |
| B. CAS-owned frame evaluator | Matches the contract directly; no license dependency | CAS maintains it; richer effects must be built |
| C. Another permissively licensed library | Less custom code | Its semantics must be adapted to the contract and verified |

## Evaluation of option B
Scope required by 1.0 (`PACKAGE_SPEC.md` section 10):
- expand `pose` and `expression` cues into channels;
- one sorted cue list per channel;
- one pure lookup per frame with eight easing functions.

It needs no clock, playback state, timeline nesting or DOM reads. Fade alpha and the transform matrices are separate small functions. This is a small, fully testable module.

Not covered: motion paths, shape morphing, springs, custom Bezier curves, text effects. None is in 1.0. Adding several of them later would weaken the case for B.

With GSAP, CAS would still need the channel, conflict and base-value rules, and would have to show that seeking matches them.

## Recommendation
B, placed in `@cas/scene-runtime` as `evaluate(scene, characters, frame) -> state`, with DOM application separate. If accepted, ADR-001 and `ARCHITECTURE.md` must be amended.

## Decision
Option B. CAS owns the frame evaluator in `@cas/scene-runtime`. No GSAP dependency. This amends the GSAP choice in ADR-001. The package contract is unchanged.
