/** Checks the encoded file, including a full decode, before it gets its final name. */
import { stat } from 'node:fs/promises';
import type { RenderProfile } from '@cas/contracts';
import { JobError } from './errors.js';
import { output, run, type Tools } from './ffmpeg.js';

export interface Expected {
  readonly profile: RenderProfile;
  readonly totalFrames: number;
  /** `T * spf`, or null when there must be no audio stream. */
  readonly samples: number | null;
}

export interface OutputInfo {
  readonly bytes: number;
  readonly frames: number;
  readonly decodedSamples: number | null;
}

type Stream = Partial<Record<
  'codec_type' | 'codec_name' | 'pix_fmt' | 'r_frame_rate' | 'nb_read_frames' | 'duration' | 'sample_rate'
  | 'color_range' | 'color_space' | 'color_transfer' | 'color_primaries', string>> & { width?: number; height?: number; channels?: number };

export async function validateOutput(tools: Tools, file: string, { profile, totalFrames, samples }: Expected, onActivity: () => void): Promise<OutputInfo> {
  const fail = (message: string) => new JobError('OUTPUT_INVALID', message);
  const equal = (name: string, actual: unknown, expected: unknown) => {
    if (actual !== expected) throw fail(`${name} is ${String(actual)}, expected ${String(expected)}`);
  };

  const { size } = await stat(file);
  if (size === 0) throw fail('The file is empty');

  // -xerror: any decoding error fails the job.
  await run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-xerror', '-i', file, '-f', 'null', '-progress', 'pipe:1', '-nostats', '-'],
    { onStdout: onActivity });

  const probe = JSON.parse(await output(tools.ffprobe, ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file])) as
    { streams: Stream[]; format: { format_name: string } };
  onActivity();

  if (!probe.format.format_name.split(',').includes('mp4')) throw fail(`Container is ${probe.format.format_name}`);
  equal('Stream count', probe.streams.length, samples === null ? 1 : 2);
  const video = probe.streams.find((s) => s.codec_type === 'video');
  if (!video) throw fail('No video stream');
  equal('Video codec', video.codec_name, 'h264');
  equal('Pixel format', video.pix_fmt, 'yuv420p');
  equal('Width', video.width, profile.width);
  equal('Height', video.height, profile.height);
  equal('Frame rate', video.r_frame_rate, `${profile.fps}/1`);
  equal('Frame count', Number(video.nb_read_frames), totalFrames);
  equal('Color range', video.color_range, 'tv');
  equal('Color matrix', video.color_space, 'bt709');
  equal('Color transfer', video.color_transfer, 'bt709');
  equal('Color primaries', video.color_primaries, 'bt709');
  if (!(Math.abs(Number(video.duration) - totalFrames / profile.fps) < 0.5 / profile.fps)) {
    throw fail(`Duration is ${video.duration} s, expected ${totalFrames / profile.fps} s`);
  }

  if (samples === null) return { bytes: size, frames: totalFrames, decodedSamples: null };

  const audio = probe.streams.find((s) => s.codec_type === 'audio');
  if (!audio) throw fail('No audio stream');
  equal('Audio codec', audio.codec_name, 'aac');
  equal('Sample rate', audio.sample_rate, '48000');
  equal('Channels', audio.channels, 2);

  // Counted from a real decode: 4 bytes per stereo s16 sample frame.
  let decodedBytes = 0;
  await run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-xerror', '-i', file, '-map', '0:a:0', '-f', 's16le', 'pipe:1'], {
    onStdout: (chunk) => {
      decodedBytes += chunk.length;
      onActivity();
    },
  });
  const decodedSamples = decodedBytes / 4;
  const extra = decodedSamples - samples;
  if (!(extra >= 0 && extra < 1024)) throw fail(`Decoded audio differs by ${extra} samples; 0 to 1023 is allowed`);
  return { bytes: size, frames: totalFrames, decodedSamples };
}
