/**
 * Bundled into the render page. Frames are drawn from evaluate() alone: no playback
 * controller and no clock, so any frame can be asked for in any order.
 */
import { evaluate, loadPackage, mountScene, type RuntimePackage, type SceneRenderer } from '@cas/scene-runtime';

let pkg: RuntimePackage;
let mounted: SceneRenderer | undefined;

async function load(paths: readonly string[]) {
  const files = new Map<string, Uint8Array>();
  for (const path of paths) {
    const response = await fetch(`/package/${path}`);
    if (!response.ok) throw new Error(`Cannot read ${path}`);
    files.set(path, new Uint8Array(await response.arrayBuffer()));
  }
  pkg = await loadPackage(files);
  const { width, height } = pkg.renderProfile;
  return { fps: pkg.fps, totalFrames: pkg.totalFrames, width, height };
}

/** Draws a global frame. One scene is mounted at a time, to bound memory. */
async function draw(frame: number): Promise<void> {
  const scene = pkg.scenes.find((s) => frame >= s.startFrame && frame < s.startFrame + s.durationFrames);
  if (!scene) throw new RangeError(`Frame ${frame} is outside the package`);
  if (mounted?.sceneId !== scene.id) {
    mounted?.destroy();
    mounted = await mountScene(document.body, pkg, scene.id);
  }
  mounted.render(evaluate(scene, pkg.characters, frame - scene.startFrame));
}

Object.assign(globalThis, { casRender: { load, draw } });

export type RenderPage = { load: typeof load; draw: typeof draw };
