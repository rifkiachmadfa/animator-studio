#!/usr/bin/env node
/** Creates or upgrades the database without starting the API. Fails while the API runs. */
import { loadConfig } from './config.js';
import { openStorage } from './storage.js';

try {
  const storage = openStorage(loadConfig().dataDir);
  const { applied, version } = storage.migration;
  console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'No pending migrations');
  console.log(`Schema version ${version}: ${storage.layout.databaseFile}`);
  storage.close();
} catch (error) {
  console.error(`CAS migrate: ${(error as Error).message}`);
  process.exitCode = 1;
}
