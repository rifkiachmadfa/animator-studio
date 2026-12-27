/** PNG frames and PCM to H.264/AAC MP4 (PACKAGE_SPEC section 13). */
import { readFile } from 'node:fs/promises';
import type { RenderProfile } from '@cas/contracts';
import { run, type Tools } from './ffmpeg.js';

export interface EncodeInput {
  readonly profile: RenderProfile;
  readonly totalFrames: number;
  readonly frameFile: (n: number) => string;
  /** Raw stereo f32le, or null for a video without an audio stream. */
  readonly audioFile: string | null;
  readonly outputFile: string;
  readonly onFrame: (frames: number) => void;
}

export async function encode(tools: Tools, { profile, totalFrames, frameFile, audioFile, outputFile, onFrame }: EncodeInput): Promise<void> {
  async function* frames() {
    for (let n = 0; n < totalFrames; n++) yield await readFile(frameFile(n));
  }
  // An encoder default must not decide the matrix, range or tags.
  const filter = 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p,'
    + 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';

  await run(tools.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(profile.fps), '-i', 'pipe:0',
    ...(audioFile ? ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', audioFile] : []),
    '-map', '0:v:0', ...(audioFile ? ['-map', '1:a:0'] : []),
    '-vf', filter,
    '-c:v', 'libx264', '-crf', String(profile.video.crf), '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    ...(audioFile ? ['-c:a', 'aac', '-b:a', `${profile.audio.bitrateKbps}k`, '-ar', '48000', '-ac', '2'] : []),
    '-movflags', '+faststart', '-f', 'mp4',
    '-progress', 'pipe:1', '-nostats',
    outputFile,
  ], {
    input: frames(),
    onStdout: (chunk) => {
      const last = [...chunk.toString('utf8').matchAll(/^frame=\s*(\d+)/gm)].at(-1);
      if (last) onFrame(Number(last[1]));
    },
  });
}
