# Claude Animator Studio (CAS)

A browser-first, Claude-assisted 2D animation production system. Claude creates stories, character and scene specifications, storyboards, and validated production packages; a separate renderer converts approved packages into vertical MP4 videos.

## Project status

**Foundation stage:** architecture, studio bible, horror-series bible, Claude Project instructions, production-package contract, example manifest/scene, and render-server API contract.

Character assets and the rendering engine are intentionally separate next milestones. Do not treat the sample character or sample scene as final production canon.

## Repository map

- `claude-project/` — instructions and knowledge files for Claude Project.
- `studio-bible/` — shared universe and visual rules.
- `cas-spec/` — production package contract and examples.
- `render-server/` — renderer architecture and API contract.
- `audit/` — source repository audit and architecture decisions.
- `engine/` — future SVG/HTML/CSS/GSAP animation engine.
- `characters/` — canonical character assets and metadata.
- `schemas/` — JSON schemas for package validation.
- `templates/` — reusable episode and scene templates.

## Workflow

1. Keep canon, schemas, and templates in this repository.
2. Upload the relevant Markdown and JSON files to Claude Project knowledge.
3. Ask Claude to produce an episode package using `cas-spec/CAS_PRODUCTION_PACKAGE.md`.
4. Validate the ZIP package on the render server.
5. Render in an isolated worker and review the MP4 before publishing.

## Output target

Default delivery: 1080×1920, 9:16, 30 fps, H.264 video, AAC audio.

## Safety

Uploaded packages must be treated as untrusted input. The renderer must validate paths and schemas, isolate jobs, disable network access, and never execute uploaded scripts or shell commands on the host.
