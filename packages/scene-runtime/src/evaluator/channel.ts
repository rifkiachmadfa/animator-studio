import type { ChannelCue, ChannelValue } from '@cas/contracts';
import { ease } from './easing.js';

/**
 * value(channel, f) from PACKAGE_SPEC section 10.3. `cues` must be sorted and free of
 * overlaps, which loading guarantees. The schema fixes each property's value type.
 */
export function channelValue<T extends ChannelValue>(base: T, cues: readonly ChannelCue[] | undefined, frame: number): T {
  let value: ChannelValue = base;
  for (const cue of cues ?? []) {
    if (cue.startFrame > frame) break;
    if (cue.type === 'set' || frame >= cue.end) value = cue.to;
    else {
      const from = value as number;
      value = from + (cue.to - from) * ease(cue.easing, (frame - cue.startFrame) / (cue.end - cue.startFrame));
    }
  }
  return value as T;
}
