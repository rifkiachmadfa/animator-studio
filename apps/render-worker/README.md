# CAS Render Worker

Isolated worker that consumes BullMQ jobs, mounts validated immutable packages, renders frames with Playwright/Chromium, encodes with FFmpeg, validates outputs and stores artifacts. Run non-root, resource-limited and without network egress.
