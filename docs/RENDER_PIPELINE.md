# Render Pipeline

## Render profile (initial default)
- Width: 1080
- Height: 1920
- FPS: 30
- Video: H.264 MP4
- Audio: AAC
- Color: SDR / Rec.709 target

## Deterministic timing
All scene timing is expressed in integer frames or rational frame-based timestamps. Avoid relying on wall-clock animation. The runtime must support seeking directly to a frame/time and resetting all animated state before rendering that frame.

## Output checks
Check output dimensions, frame rate, duration, audio presence when expected, codec/container, file size and successful full decode. Preserve a render manifest with package hash, engine version, profile and warnings.
