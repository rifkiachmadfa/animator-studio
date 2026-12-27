/** FFmpeg and ffprobe: found on PATH or by setting, always started with an argument array. */
import { spawn, type ChildProcess } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { JobError } from './errors.js';

const running = new Set<ChildProcess>();
let closed = false;

/** Kills every running tool and refuses new ones. Used when the worker exits. */
export function killTools(): void {
  closed = true;
  for (const child of running) child.kill('SIGKILL');
}

export interface RunOptions {
  /** Written to stdin. If this process dies, the tool sees end of input and stops. */
  readonly input?: AsyncIterable<Uint8Array>;
  readonly onStdout?: (chunk: Buffer) => void;
}

export async function run(command: string, args: readonly string[], { input, onStdout }: RunOptions = {}): Promise<void> {
  if (closed) throw new Error('The worker is stopping');
  const child = spawn(command, args, {
    stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    windowsHide: true,
    // Own process group, so that Ctrl+C reaches the API only. Windows has no equivalent here.
    detached: process.platform !== 'win32',
  });
  running.add(child);
  let stderr = '';
  child.stderr!.on('data', (chunk: Buffer) => (stderr = (stderr + chunk.toString('utf8')).slice(-2000)));
  child.stdout!.on('data', (chunk: Buffer) => onStdout?.(chunk));

  const exited = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  const fed = input ? pipeline(Readable.from(input), child.stdin!).then(() => undefined, (e: Error) => e) : undefined;
  try {
    const code = await exited;
    if (code !== 0) throw new Error(`${command} failed (exit ${code}): ${stderr.trim()}`);
    const feedError = await fed;
    if (feedError) throw feedError;
  } finally {
    running.delete(child);
  }
}

export async function output(command: string, args: readonly string[]): Promise<string> {
  const chunks: Buffer[] = [];
  await run(command, args, { onStdout: (c) => chunks.push(c) });
  return Buffer.concat(chunks).toString('utf8');
}

export interface Tools {
  readonly ffmpeg: string;
  readonly ffprobe: string;
  readonly ffmpegVersion: string;
}

/** Checked before the first frame, so that a missing tool does not waste a render. */
export async function findTools(env: NodeJS.ProcessEnv = process.env): Promise<Tools> {
  const ffmpeg = env['CAS_FFMPEG_PATH']?.trim() || 'ffmpeg';
  const ffprobe = env['CAS_FFPROBE_PATH']?.trim() || 'ffprobe';
  const version = async (command: string) => {
    try {
      return (await output(command, ['-version'])).split(/\r?\n/)[0]!;
    } catch {
      throw new JobError('FFMPEG_NOT_FOUND', `Cannot run "${command}". Install FFmpeg or set CAS_FFMPEG_PATH and CAS_FFPROBE_PATH.`);
    }
  };
  const ffmpegVersion = await version(ffmpeg);
  await version(ffprobe);
  const encoders = await output(ffmpeg, ['-hide_banner', '-encoders']);
  for (const encoder of ['libx264', 'aac']) {
    if (!new RegExp(`^\\s*\\S+\\s+${encoder}\\s`, 'm').test(encoders)) {
      throw new JobError('FFMPEG_UNSUPPORTED', `This FFmpeg build has no ${encoder} encoder`);
    }
  }
  return { ffmpeg, ffprobe, ffmpegVersion };
}
