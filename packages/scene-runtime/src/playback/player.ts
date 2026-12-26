/** A playback controller that draws a package: one renderer per scene, one visible. */
import { evaluate } from '../evaluator/evaluate.js';
import type { RuntimePackage } from '../model.js';
import { mountScene, type MountOptions, type SceneRenderer } from '../renderer/render.js';
import { createPlaybackController, type Clock, type PlaybackController, type PlaybackState } from './controller.js';

export interface PlayerOptions extends MountOptions {
  /** Default: performance.now and requestAnimationFrame of the host's window. */
  readonly clock?: Clock;
}

export interface Player extends PlaybackController {
  /** Content in the package that is not drawn yet. */
  readonly unsupported: readonly 'captions'[];
}

function windowClock(host: HTMLElement): Clock {
  const view = host.ownerDocument.defaultView!;
  return {
    now: () => view.performance.now(),
    requestFrame: (callback) => view.requestAnimationFrame(callback),
    cancelFrame: (handle) => view.cancelAnimationFrame(handle),
  };
}

/**
 * Mounts every scene up front, so switching scenes during playback or seeking never
 * waits for loading. Resolves showing global frame 0, stopped. Silent: no audio yet.
 */
export async function createPlayer(host: HTMLElement, pkg: RuntimePackage, options: PlayerOptions = {}): Promise<Player> {
  const root = host.ownerDocument.createElement('div');
  root.style.cssText = 'all:initial;display:block;';
  const views: { wrapper: HTMLElement; renderer: SceneRenderer }[] = [];
  const release = () => {
    views.forEach((v) => v.renderer.destroy());
    root.remove();
  };

  try {
    for (const scene of pkg.scenes) {
      const wrapper = host.ownerDocument.createElement('div');
      wrapper.style.cssText = 'all:initial;display:none;';
      root.append(wrapper);
      const renderer = await mountScene(wrapper, pkg, scene.id, options.scale === undefined ? {} : { scale: options.scale });
      views.push({ wrapper, renderer });
    }

    let visible = 0;
    const draw = (state: PlaybackState) => {
      const scene = pkg.scenes[state.sceneIndex]!;
      // Draw before showing, so a switched-to scene never flashes its previous frame.
      views[state.sceneIndex]!.renderer.render(evaluate(scene, pkg.characters, state.sceneFrame));
      if (visible !== state.sceneIndex) {
        views[visible]!.wrapper.style.display = 'none';
        visible = state.sceneIndex;
      }
      views[visible]!.wrapper.style.display = 'block';
    };

    const controller = createPlaybackController(pkg, { clock: options.clock ?? windowClock(host), apply: draw });
    draw(controller.getState());
    host.append(root);

    return Object.freeze({
      ...controller,
      unsupported: Object.freeze([...new Set(views.flatMap((v) => v.renderer.unsupported))]),
      destroy() {
        controller.destroy();
        release();
      },
    });
  } catch (error) {
    release();
    throw error;
  }
}
