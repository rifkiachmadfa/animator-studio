/** Writes the finished mix of @cas/audio as raw PCM; FFmpeg only encodes it. */
import { open } from 'node:fs/promises';
import { buildTimeline, createMixer, parseWav, samplesPerFrame, type WavSource } from '@cas/audio';
import type { RuntimePackage } from '@cas/scene-runtime';

export interface MixedAudio {
  readonly samples: number;
  readonly clippedSamples: number;
}

/** Interleaved stereo f32le at 48 kHz. Null, and no file, when the package has no cues. */
export async function writeMix(pkg: RuntimePackage, file: string, onFrame: (frames: number) => Promise<void>): Promise<MixedAudio | null> {
  const timeline = buildTimeline({ manifest: pkg.manifest, scenes: pkg.scenes.map((s) => s.data) });
  if (timeline.cues.length === 0) return null;

  const sources = new Map<string, WavSource>();
  const mixer = createMixer(timeline, (id) => {
    let source = sources.get(id);
    if (!source && pkg.assets.has(id)) {
      source = parseWav(pkg.assets.resolve(id, 'audio').bytes);
      sources.set(id, source);
    }
    return source;
  });

  const spf = samplesPerFrame(pkg.fps);
  let clippedSamples = 0;
  const handle = await open(file, 'w');
  try {
    for (const chunk of mixer.chunks()) {
      const pcm = Buffer.alloc(chunk.left.length * 8);
      for (let i = 0; i < chunk.left.length; i++) {
        pcm.writeFloatLE(chunk.left[i]!, i * 8);
        pcm.writeFloatLE(chunk.right[i]!, i * 8 + 4);
      }
      await handle.writeFile(pcm);
      clippedSamples += chunk.clippedSamples;
      await onFrame(Math.floor((chunk.start + chunk.left.length) / spf));
    }
  } finally {
    await handle.close();
  }
  return { samples: mixer.totalSamples, clippedSamples };
}
