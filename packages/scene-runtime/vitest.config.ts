import { configDefaults, defineConfig } from 'vitest/config';

// Browser tests need Chromium; they run with `pnpm test:browser`.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, 'tests/browser/**'] } });
