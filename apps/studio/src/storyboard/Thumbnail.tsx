/** A still of one scene, drawn by the same runtime as the preview and the render. */
import { evaluate, mountScene, type RuntimePackage, type SceneRenderer } from '@cas/scene-runtime';
import { useEffect, useRef, useState } from 'react';

export function Thumbnail({ pkg, sceneId, width }: { pkg: RuntimePackage | undefined; sceneId: string; width: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const stage = pkg?.manifest.stage;
  const height = stage ? (width * stage.height) / stage.width : (width * 9) / 16;

  useEffect(() => {
    const scene = pkg?.scenes.find((s) => s.id === sceneId);
    if (!pkg || !scene) return;
    const mount = document.createElement('div');
    let renderer: SceneRenderer | undefined;
    let stale = false;
    setFailed(false);
    mountScene(mount, pkg, sceneId, { scale: width / pkg.manifest.stage.width }).then(
      (mounted) => {
        if (stale) return mounted.destroy();
        renderer = mounted;
        // The middle frame, so that a fade at the start does not give a black picture.
        mounted.render(evaluate(scene, pkg.characters, Math.floor(scene.durationFrames / 2)));
        host.current?.replaceChildren(mount);
      },
      () => !stale && setFailed(true),
    );
    return () => {
      stale = true;
      renderer?.destroy();
      mount.remove();
    };
  }, [pkg, sceneId, width]);

  return (
    <div className="relative shrink-0 overflow-hidden rounded-sm bg-black" style={{ width, height }} aria-hidden="true">
      <div ref={host} />
      {failed && <p className="absolute inset-0 p-1 text-xs text-amber-400">No preview</p>}
    </div>
  );
}
