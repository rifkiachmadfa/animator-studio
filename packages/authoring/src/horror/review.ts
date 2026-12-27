/** The user's decisions. A new run proposes around them and never replaces them. */
import type { SfxSound } from '../sfx/catalog.js';
import type { SfxPlacement } from '../sfx/place.js';
import type { Recommendation } from './model.js';

export interface Decision {
  status: 'suggested' | 'accepted' | 'rejected' | 'deleted';
  /** Changed by hand. */
  edited: boolean;
  /** The values the user decided on. */
  recommendation: Recommendation;
}

export type Decisions = ReadonlyMap<string, Decision>;

export type ReviewState = 'Suggested' | 'Accepted' | 'Rejected' | 'Manually Edited';

export interface ReviewItem extends Decision {
  state: ReviewState;
}

/** Decided items as the user left them, then new suggestions. Deleted items are not listed. */
export function reviewItems(suggested: readonly Recommendation[], decisions: Decisions): ReviewItem[] {
  const fresh = suggested.filter((r) => !decisions.has(r.id)).map((recommendation): Decision => ({ status: 'suggested', edited: false, recommendation }));
  return [...decisions.values(), ...fresh]
    .filter((d) => d.status !== 'deleted')
    .map((d): ReviewItem => ({ ...d, state: d.status === 'rejected' ? 'Rejected' : d.edited ? 'Manually Edited' : d.status === 'accepted' ? 'Accepted' : 'Suggested' }))
    .sort((a, b) => {
      const x = a.recommendation;
      const y = b.recommendation;
      return (x.sceneId < y.sceneId ? -1 : x.sceneId > y.sceneId ? 1 : 0) || x.startFrame - y.startFrame || (x.id < y.id ? -1 : 1);
    });
}

/** An accepted recommendation as input of a build. */
export function toPlacement(r: Recommendation, sound: SfxSound, bytes: Uint8Array): SfxPlacement {
  return {
    id: r.id, sceneId: r.sceneId, sound, bytes, startFrame: r.startFrame, gainDb: r.gainDb,
    fadeInFrames: r.fadeInFrames, fadeOutFrames: r.fadeOutFrames, loop: r.loop,
    ...(r.untilSceneEnd ? {} : { durationFrames: r.durationFrames }),
  };
}
