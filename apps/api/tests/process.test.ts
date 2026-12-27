/** Runs the built API as a real process. */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { tempDir } from './helpers.js';

const script = (name: string) => fileURLToPath(new URL(`../dist/${name}.js`, import.meta.url));
const children: ChildProcess[] = [];
afterEach(async () => {
  for (const child of children.splice(0)) await kill(child, 'SIGKILL');
});

interface Running {
  child: ChildProcess;
  exit: Promise<number | null>;
  output(): string;
}

function run(name: string, env: Record<string, string>, nodeArgs: string[] = []): Running {
  const child = spawn(process.execPath, [...nodeArgs, script(name)], { env: { ...process.env, CAS_API_PORT: '0', CAS_API_HOST: '', CAS_LOG_LEVEL: '', ...env } });
  children.push(child);
  let text = '';
  child.stdout!.on('data', (d) => (text += d));
  child.stderr!.on('data', (d) => (text += d));
  return { child, exit: new Promise((resolve) => child.on('close', resolve)), output: () => text };
}

async function ready(server: Running): Promise<URL> {
  for (let i = 0; i < 200; i++) {
    const line = server.output().split('\n').find((l) => l.includes('CAS API ready'));
    if (line) return new URL((JSON.parse(line) as { url: string }).url);
    if (server.child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`API did not start: ${server.output()}`);
}

async function kill(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const closed = new Promise((resolve) => child.once('close', resolve));
  child.kill(signal);
  await closed;
}

const reachable = (host: string, port: number) => new Promise<boolean>((resolve) => {
  const socket = connect({ host, port, timeout: 1000 });
  const done = (value: boolean) => { socket.destroy(); resolve(value); };
  socket.on('connect', () => done(true)).on('error', () => done(false)).on('timeout', () => done(false));
});

describe('API process', () => {
  it('serves health on loopback only', async () => {
    const server = run('main', { CAS_DATA_DIR: tempDir() });
    const url = await ready(server);
    expect(url.hostname).toBe('127.0.0.1');
    expect(((await (await fetch(new URL('/v1/health', url))).json()) as { status: string }).status).toBe('ok');
    const external = Object.values(networkInterfaces()).flat().filter((a) => a && !a.internal && a.family === 'IPv4');
    for (const address of external) expect(await reachable(address!.address, Number(url.port))).toBe(false);
  });

  // Windows cannot deliver SIGTERM or SIGINT to a child: kill() ends it at once.
  it.skipIf(process.platform === 'win32').each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('stops cleanly on %s', async (signal) => {
    const data = tempDir();
    const server = run('main', { CAS_DATA_DIR: data });
    await ready(server);
    server.child.kill(signal);
    expect(await server.exit).toBe(0);
    expect(readFileSync(join(data, 'logs', 'api.log'), 'utf8')).toContain('CAS API stopped');
  });

  it.skipIf(process.platform === 'win32')('stops cleanly while a client holds a silent connection', async () => {
    const data = tempDir();
    const server = run('main', { CAS_DATA_DIR: data });
    const url = await ready(server);
    const socket = connect(Number(url.port), url.hostname);
    socket.on('error', () => {});
    await new Promise((resolve) => socket.once('connect', resolve));
    server.child.kill('SIGTERM');
    expect(await server.exit).toBe(0);
    expect(readFileSync(join(data, 'logs', 'api.log'), 'utf8')).toContain('CAS API stopped');
    socket.destroy();
  });

  it('writes a crash to the log file', async () => {
    const data = tempDir();
    const crash = 'data:text/javascript,process.on("newListener",(e)=>{if(e==="uncaughtException")setTimeout(()=>{throw new Error("boom-test")},50)})';
    const server = run('main', { CAS_DATA_DIR: data }, ['--import', crash]);
    expect(await server.exit).toBe(1);
    expect(readFileSync(join(data, 'logs', 'api.log'), 'utf8')).toContain('boom-test');
  });

  it('keeps serving after its console pipe closes', async () => {
    const server = run('main', { CAS_DATA_DIR: tempDir() });
    const url = await ready(server);
    server.child.stdout!.destroy();
    for (let i = 0; i < 3; i++) {
      expect((await fetch(new URL('/v1/health', url))).status).toBe(200);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(server.child.exitCode).toBeNull();
  });

  it('refuses a second instance, then recovers after the first is killed', async () => {
    const data = tempDir();
    const first = run('main', { CAS_DATA_DIR: data });
    await ready(first);

    const second = run('main', { CAS_DATA_DIR: data });
    expect(await second.exit).toBe(1);
    expect(second.output()).toContain('Another CAS process');
    const migrate = run('migrate', { CAS_DATA_DIR: data });
    expect(await migrate.exit).toBe(1);

    await kill(first.child, 'SIGKILL');
    const third = run('main', { CAS_DATA_DIR: data });
    await ready(third);
  });

  it('exits with a message on a busy port and releases the data directory', async () => {
    const first = run('main', { CAS_DATA_DIR: tempDir() });
    const url = await ready(first);
    const data = tempDir();
    const second = run('main', { CAS_DATA_DIR: data, CAS_API_PORT: url.port });
    expect(await second.exit).toBe(1);
    expect(second.output()).toContain('EADDRINUSE');
    expect(await run('migrate', { CAS_DATA_DIR: data }).exit).toBe(0);
  });

  it('exits with a message on bad configuration', async () => {
    const server = run('main', { CAS_API_HOST: '0.0.0.0', CAS_DATA_DIR: tempDir() });
    expect(await server.exit).toBe(1);
    expect(server.output()).toContain('CAS_API_HOST');
  });

  it('migrates from the command line, repeatably', async () => {
    const data = tempDir();
    const first = run('migrate', { CAS_DATA_DIR: data });
    expect(await first.exit).toBe(0);
    expect(first.output()).toContain('Applied migrations: 1, 2');
    const again = run('migrate', { CAS_DATA_DIR: data });
    expect(await again.exit).toBe(0);
    expect(again.output()).toContain('No pending migrations');
  });
});
