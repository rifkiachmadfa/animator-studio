# Repository Structure

```text
animator-studio/
├── apps/
│   ├── studio/                 # React + TypeScript + Vite web app
│   ├── api/                    # Local Fastify API (SQLite, filesystem)
│   └── render-worker/          # Playwright + FFmpeg child process (planned)
├── packages/
│   ├── audio/                  # WAV reader and deterministic mixer (no DOM, no dependencies)
│   ├── contracts/              # JSON Schemas, TS types, package validation
│   ├── scene-runtime/           # DOM/SVG stage, frame evaluator, camera/depth
│   ├── effects-pixi/            # Optional PixiJS effects adapter
│   ├── render-adapter/          # Browser capture abstraction; HyperFrames POC adapter
│   ├── ui/                      # Shared UI primitives
│   └── config/                  # Shared TS/ESLint/Vite configuration
├── production/
│   ├── studio-bible/            # Visual bible, universe and series bibles
│   ├── characters/              # Canonical character specs and assets
│   ├── series/                  # Series-level settings and episode index
│   └── examples/                # Valid sample production packages
├── schemas/                    # Published package/manifest/scene schemas
├── templates/                  # Episode and scene starter templates
├── docs/                        # Product, architecture, API, security, ADRs, roadmap
├── infra/                       # Docker Compose, worker image, deployment samples
├── scripts/                     # Safe local dev/validation scripts (maintainer-owned)
├── .github/workflows/           # CI: validate, typecheck, test, build
├── .claude/                     # Claude Project instructions and authoring guide
├── pnpm-workspace.yaml
├── package.json
├── .env.example
└── README.md
```

Folders are created by tracked files; do not add empty directories. `production/` holds creative canon and assets. `packages/` holds reusable software. `apps/` holds deployable applications.
