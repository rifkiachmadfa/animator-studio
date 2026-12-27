/** Where application data lives. It is never inside the source repository. */
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

export interface PathEnvironment {
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
}

export const hostEnvironment = (env: PathEnvironment['env']): PathEnvironment => ({
  platform: process.platform,
  env,
  home: homedir(),
});

const pathFor = (platform: NodeJS.Platform) => (platform === 'win32' ? win32 : posix);

/** Windows: %LOCALAPPDATA%\CAS. Others: $XDG_DATA_HOME/cas or ~/.local/share/cas. */
export function defaultDataDir({ platform, env, home }: PathEnvironment): string {
  const path = pathFor(platform);
  if (platform === 'win32') {
    const local = env['LOCALAPPDATA'];
    return path.join(local && path.isAbsolute(local) ? local : path.join(home, 'AppData', 'Local'), 'CAS');
  }
  // The XDG specification says to ignore a relative value.
  const xdg = env['XDG_DATA_HOME'];
  return path.join(xdg && path.isAbsolute(xdg) ? xdg : path.join(home, '.local', 'share'), 'cas');
}

export function isInside(parent: string, child: string, platform: NodeJS.Platform = process.platform): boolean {
  const path = pathFor(platform);
  const relative = path.relative(parent, child);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

/** Resolves symlinks in the part of the path that already exists. */
export function realPath(target: string): string {
  const path = pathFor(process.platform);
  let current = path.resolve(target);
  const missing: string[] = [];
  while (!existsSync(current) && path.dirname(current) !== current) {
    missing.unshift(path.basename(current));
    current = path.dirname(current);
  }
  return path.join(existsSync(current) ? realpathSync(current) : current, ...missing);
}

/** The repository this code runs from, if any. */
export function findRepositoryRoot(from: string): string | undefined {
  const path = pathFor(process.platform);
  for (let current = path.resolve(from); ; current = path.dirname(current)) {
    if (existsSync(path.join(current, 'pnpm-workspace.yaml'))) return current;
    if (path.dirname(current) === current) return undefined;
  }
}

export interface DataLayout {
  readonly root: string;
  readonly database: string;
  readonly projects: string;
  readonly temp: string;
  readonly orphaned: string;
  readonly logs: string;
  readonly databaseFile: string;
  readonly lockFile: string;
  readonly logFile: string;
}

export function dataLayout(root: string): DataLayout {
  const path = pathFor(process.platform);
  const database = path.join(root, 'database');
  const logs = path.join(root, 'logs');
  return {
    root,
    database,
    projects: path.join(root, 'projects'),
    temp: path.join(root, 'temp'),
    orphaned: path.join(root, 'orphaned'),
    logs,
    databaseFile: path.join(database, 'cas.sqlite'),
    lockFile: path.join(database, 'instance.lock'),
    logFile: path.join(logs, 'api.log'),
  };
}
