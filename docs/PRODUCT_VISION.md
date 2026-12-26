# Product Vision

## Product definition
CAS Studio is a browser-based production workspace for creating repeatable short-form animated series. It is not intended to replace a general-purpose 3D DCC tool. Its strength is reusable character systems, scene templates, controlled 2.5D staging, repeatable animation, and one-click render orchestration.

## Chosen direction
- Product tier: **Full Studio**.
- Visual target: **2.5D**.
- Initial content style: stylized 2D characters and props staged in layered depth.
- First delivery profile: vertical 9:16 social video.

## Core user workflow
1. Author story, characters, storyboard and scene descriptions in Claude Project.
2. Export a CAS Production Package ZIP.
3. Import and validate the package in CAS Studio.
4. Review scenes in the preview/editor.
5. Submit a render job.
6. Monitor render progress and retrieve MP4 plus diagnostics.

## Product principles
- Package-first: the ZIP contract is the boundary between Claude and CAS.
- Declarative scenes: scene JSON describes assets, layers, transforms, cues and timing.
- Deterministic output: the same package and render profile should produce materially identical frames.
- Progressive complexity: SVG/DOM first; PixiJS and WebGL only when a scene needs them.
- Safe by default: never execute user-uploaded JavaScript, shell scripts, Python, or binaries.
