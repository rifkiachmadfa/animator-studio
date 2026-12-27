import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { defaultDataDir, isInside } from '../src/paths.js';
import { tempDir } from './helpers.js';

const linux = (env: Record<string, string> = {}) => ({ platform: 'linux' as const, env, home: '/home/owner' });
const windows = (env: Record<string, string> = {}) => ({ platform: 'win32' as const, env, home: 'C:\\Users\\owner' });

describe('data directory', () => {
  it('uses the platform convention', () => {
    expect(defaultDataDir(linux())).toBe('/home/owner/.local/share/cas');
    expect(defaultDataDir(linux({ XDG_DATA_HOME: '/data' }))).toBe('/data/cas');
    expect(defaultDataDir(linux({ XDG_DATA_HOME: 'relative' }))).toBe('/home/owner/.local/share/cas');
    expect(defaultDataDir(windows({ LOCALAPPDATA: 'D:\\Local' }))).toBe('D:\\Local\\CAS');
    expect(defaultDataDir(windows())).toBe('C:\\Users\\owner\\AppData\\Local\\CAS');
  });

  it('compares paths as the platform does', () => {
    expect(isInside('/repo', '/repo/data', 'linux')).toBe(true);
    expect(isInside('/repo', '/repo-data', 'linux')).toBe(false);
    expect(isInside('/repo', '/repo/..data', 'linux')).toBe(true);
    expect(isInside('C:\\Repo', 'c:\\repo\\data', 'win32')).toBe(true);
    expect(isInside('C:\\Repo', 'D:\\data', 'win32')).toBe(false);
  });
});

describe('configuration', () => {
  it('has local defaults', () => {
    const config = loadConfig(linux());
    expect(config).toMatchObject({ host: '127.0.0.1', port: 4000, logLevel: 'info' });
  });

  it('treats empty variables as unset and accepts overrides', () => {
    expect(loadConfig(linux({ CAS_API_PORT: '', CAS_API_HOST: ' ' })).port).toBe(4000);
    const data = tempDir();
    expect(loadConfig({ ...linux({ CAS_API_HOST: '::1', CAS_API_PORT: '0', CAS_LOG_LEVEL: 'debug', CAS_DATA_DIR: data }), platform: process.platform }))
      .toMatchObject({ host: '::1', port: 0, logLevel: 'debug' });
  });

  it.each(['0.0.0.0', '::', '192.168.1.5', 'localhost', 'example.com'])('refuses to listen on %s', (host) => {
    expect(() => loadConfig(linux({ CAS_API_HOST: host }))).toThrow(/CAS_API_HOST/);
  });

  it.each(['-1', '65536', '40.5', '4e3', 'abc'])('rejects port %s', (port) => {
    expect(() => loadConfig(linux({ CAS_API_PORT: port }))).toThrow(/CAS_API_PORT/);
  });

  it('rejects an unknown log level and a relative data directory', () => {
    expect(() => loadConfig(linux({ CAS_LOG_LEVEL: 'loud' }))).toThrow(/CAS_LOG_LEVEL/);
    expect(() => loadConfig(linux({ CAS_DATA_DIR: './data' }))).toThrow(/absolute/);
    for (const path of ['\\cas', '\\\\server\\share\\cas', '\\\\?\\C:\\cas']) {
      expect(() => loadConfig(windows({ CAS_DATA_DIR: path }))).toThrow(/absolute/);
    }
  });

  it('rejects a data directory inside the repository, also through a link', () => {
    const repository = fileURLToPath(new URL('../../..', import.meta.url));
    const env = (CAS_DATA_DIR: string) => ({ platform: process.platform, env: { CAS_DATA_DIR }, home: tempDir() });
    expect(() => loadConfig(env(join(repository, 'CAS_DATA')))).toThrow(/outside the source repository/);
    const link = join(tempDir(), 'link');
    symlinkSync(repository, link, 'junction');
    expect(() => loadConfig(env(join(link, 'data')))).toThrow(/outside the source repository/);
  });
});
