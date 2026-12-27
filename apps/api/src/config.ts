import { fileURLToPath } from 'node:url';
import { defaultDataDir, findRepositoryRoot, hostEnvironment, isInside, realPath, type PathEnvironment } from './paths.js';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** There is no authentication, so only loopback addresses are accepted. */
export const LOOPBACK_HOSTS = ['127.0.0.1', '::1'] as const;

export interface Config {
  readonly host: (typeof LOOPBACK_HOSTS)[number];
  readonly port: number;
  readonly dataDir: string;
  readonly logLevel: LogLevel;
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

export function loadConfig(environment: PathEnvironment = hostEnvironment(process.env)): Config {
  // An empty variable means "not set", as in a .env line with no value.
  const read = (name: string) => environment.env[name]?.trim() || undefined;

  const hostText = read('CAS_API_HOST') ?? '127.0.0.1';
  const host = LOOPBACK_HOSTS.find((h) => h === hostText);
  if (!host) throw new ConfigError(`CAS_API_HOST must be one of ${LOOPBACK_HOSTS.join(', ')} (got "${hostText}"): the API has no authentication`);

  const portText = read('CAS_API_PORT') ?? '4000';
  const port = Number(portText);
  if (!/^\d{1,5}$/.test(portText) || port > 65_535) throw new ConfigError(`CAS_API_PORT must be 0 to 65535 (got "${portText}")`);

  const levelText = read('CAS_LOG_LEVEL') ?? 'info';
  const logLevel = LOG_LEVELS.find((l) => l === levelText);
  if (!logLevel) throw new ConfigError(`CAS_LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')} (got "${levelText}")`);

  const configured = read('CAS_DATA_DIR');
  const dataDir = configured ?? defaultDataDir(environment);
  // Relative paths would depend on the directory the API was started from.
  if (!isAbsoluteFor(environment.platform, dataDir)) throw new ConfigError(`CAS_DATA_DIR must be an absolute local path (got "${dataDir}")`);
  const resolved = realPath(dataDir);
  const repository = findRepositoryRoot(fileURLToPath(new URL('.', import.meta.url)));
  if (repository && isInside(realPath(repository), resolved)) {
    throw new ConfigError(`CAS_DATA_DIR must be outside the source repository (got "${resolved}")`);
  }
  return { host, port, dataDir: resolved, logLevel };
}

function isAbsoluteFor(platform: NodeJS.Platform, path: string): boolean {
  // On Windows a drive letter is required: "\cas" depends on the current drive, and
  // \\server\share or \\?\ paths may be network shares and defeat the repository check.
  return platform === 'win32' ? /^[a-z]:[\\/]/i.test(path) : path.startsWith('/');
}
