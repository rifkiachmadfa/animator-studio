# CAS Studio Web App

React, TypeScript, Vite, dan Tailwind. Arah tujuan: [docs/ROADMAP.md](../../docs/ROADMAP.md).

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @cas/studio dev
```
Buka lewat `localhost` atau HTTPS karena pemuatan paket memakai Web Crypto. `pnpm --filter @cas/studio test:browser` membutuhkan Chromium.
