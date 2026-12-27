/**
 * Draws a RenderState with HTML and <img>. The DOM is built once per scene; render()
 * then writes every value that can change, so the result never depends on earlier frames.
 */
import { RuntimeError } from '../errors.js';
import { evaluate } from '../evaluator/evaluate.js';
import type { ElementState, RenderState } from '../evaluator/render-state.js';
import type { RuntimePackage } from '../model.js';
import { createCaptionLayer, type CaptionLayer } from './captions.js';
import { createMedia, type Media, type ViewBox } from './media.js';
import { cssPaint } from './paint.js';
import { cameraMatrix, cssMatrix, elementMatrix, partTransforms } from './transforms.js';

export interface MountOptions {
  /** Screen pixels per stage pixel. Default: render profile width / stage width. */
  readonly scale?: number;
}

export interface SceneRenderer {
  readonly sceneId: string;
  readonly scale: number;
  /** Draws a state produced by evaluate() for this scene. */
  render(state: RenderState): void;
  destroy(): void;
}

/** Start from initial values so that page CSS cannot change compositing. */
const RESET = 'all:initial;display:block;';
const BOX = `${RESET}position:absolute;left:0;top:0;`;
const SPRITE = `${BOX}transform-origin:0 0;`;

interface PartNodes { readonly variants: ReadonlyMap<string, HTMLImageElement> }
type ElementNodes =
  | { readonly type: 'image' | 'fill'; readonly node: HTMLElement }
  | { readonly type: 'character'; readonly node: HTMLElement; readonly parts: ReadonlyMap<string, PartNodes> };
interface PlaneNodes {
  readonly layer: HTMLElement;
  readonly camera: HTMLElement;
  readonly elements: ReadonlyMap<string, ElementNodes>;
}

function mismatch(what: string): RuntimeError {
  return new RuntimeError('STATE_MISMATCH', `RenderState does not belong to this scene: ${what}`);
}

/**
 * Mounts one scene into `host` and shows frame 0. Resolves when every image is decoded and
 * every caption font is loaded, so each later render() call is complete and synchronous.
 * Fails if a caption font cannot be used or lacks a character of a caption.
 */
export async function mountScene(
  host: HTMLElement,
  pkg: RuntimePackage,
  sceneId: string,
  options: MountOptions = {},
): Promise<SceneRenderer> {
  const scene = pkg.scene(sceneId);
  const stage = pkg.manifest.stage;
  const scale = options.scale ?? pkg.renderProfile.width / stage.width;
  if (!(scale > 0 && Number.isFinite(scale))) throw new RangeError(`Scale must be a positive number, got ${scale}`);

  const document = host.ownerDocument;
  const media = new Map<string, Media>();
  const images: HTMLImageElement[] = [];
  let captions: CaptionLayer | undefined;
  const release = () => {
    media.forEach((m) => URL.revokeObjectURL(m.url));
    captions?.destroy();
  };

  const div = (style: string, parent: HTMLElement, data?: Record<string, string>) => {
    const node = document.createElement('div');
    node.style.cssText = style;
    Object.assign(node.dataset, data);
    parent.append(node);
    return node;
  };

  const mediaFor = (assetId: string) => {
    let found = media.get(assetId);
    if (!found) media.set(assetId, (found = createMedia(pkg.assets.resolve(assetId, 'svg', 'image'))));
    return found;
  };

  const sprite = (assetId: string, width: number, height: number, parent: HTMLElement) => {
    const node = document.createElement('img');
    node.style.cssText = `${SPRITE}width:${width}px;height:${height}px;`;
    node.alt = '';
    // A hidden scene that becomes visible must paint complete on its first frame.
    node.decoding = 'sync';
    node.draggable = false;
    node.dataset['asset'] = assetId;
    node.src = mediaFor(assetId).url;
    parent.append(node);
    images.push(node);
    return node;
  };

  /** All variants of a part share one viewBox starting at 0 0 (spec section 6). */
  const partViewBox = (partId: string, assetIds: readonly string[]): ViewBox => {
    const boxes = assetIds.map((id) => mediaFor(id).viewBox!);
    const first = boxes[0]!;
    if (boxes.some((b) => b.width !== first.width || b.height !== first.height)) {
      throw new RuntimeError('ASSET_INVALID', `Variants of part "${partId}" have different viewBox sizes`);
    }
    return first;
  };

  const root = document.createElement('div');
  root.style.cssText = `${RESET}position:relative;overflow:hidden;width:${stage.width * scale}px;height:${stage.height * scale}px;`;
  root.dataset['casScene'] = sceneId;

  try {
    // The stage rectangle clips; the isolated stage is the backdrop for blend modes.
    const canvas = div(
      `${SPRITE}overflow:hidden;isolation:isolate;width:${stage.width}px;height:${stage.height}px;transform:scale(${scale});`,
      root,
    );
    const first = evaluate(scene, pkg.characters, 0);

    const planes = new Map<string, PlaneNodes>(first.planes.map((plane) => {
      // Blur, opacity and blend are on the layer; the camera is inside, so zoom does not scale blur.
      const layer = div(`${BOX}isolation:isolate;width:${stage.width}px;height:${stage.height}px;`, canvas, { plane: plane.id });
      const camera = div(SPRITE, layer);
      const elements = new Map<string, ElementNodes>(plane.elements.map((element) => {
        if (element.type === 'image') {
          const node = sprite(element.assetId, element.width, element.height, camera);
          node.dataset['element'] = element.id;
          return [element.id, { type: 'image', node }];
        }
        if (element.type === 'fill') {
          const node = div(`${SPRITE}width:${element.width}px;height:${element.height}px;`, camera, { element: element.id });
          const paint = cssPaint(element.paint, element.width, element.height);
          node.style.backgroundColor = paint.color;
          node.style.backgroundImage = paint.image;
          node.style.backgroundRepeat = 'no-repeat';
          return [element.id, { type: 'fill', node }];
        }
        // One wrapper per character, so element opacity applies to the finished figure.
        const node = div(BOX, camera, { element: element.id });
        const character = pkg.character(element.characterId);
        const parts = new Map<string, PartNodes>(element.parts.map((part) => {
          const declared = character.parts.get(part.id)!.variants;
          const box = partViewBox(part.id, Object.values(declared));
          const variants = new Map(Object.entries(declared).map(([name, assetId]) => {
            const image = sprite(assetId, box.width, box.height, node);
            image.dataset['part'] = part.id;
            image.dataset['variant'] = name;
            return [name, image] as const;
          }));
          return [part.id, { variants }];
        }));
        return [element.id, { type: 'character', node, parts }];
      }));
      return [plane.id, { layer, camera, elements }];
    }));

    // Above every plane and below the fade (spec section 8). Outside the camera: screen space.
    const captionLayer = await createCaptionLayer(canvas, pkg.assets, scene.data.captions, stage);
    captions = captionLayer;

    const fade = div(`${BOX}width:${stage.width}px;height:${stage.height}px;background-color:#000;`, canvas, { fade: '' });

    const drawElement = (element: ElementState, nodes: ElementNodes) => {
      const { style } = nodes.node;
      style.display = element.visible ? 'block' : 'none';
      style.opacity = String(element.opacity);
      if (nodes.type !== 'character') {
        style.transform = cssMatrix(elementMatrix(element));
        return;
      }
      if (element.type !== 'character') throw mismatch(`element "${element.id}" changed type`);
      const transforms = partTransforms(element);
      for (const part of element.parts) {
        const variants = nodes.parts.get(part.id)?.variants;
        if (!variants?.has(part.variant)) throw mismatch(`part "${part.id}" variant "${part.variant}"`);
        const { matrix, opacity } = transforms.get(part.id)!;
        for (const [name, image] of variants) {
          image.style.display = name === part.variant ? 'block' : 'none';
          image.style.transform = cssMatrix(matrix);
          image.style.opacity = String(opacity);
        }
      }
    };

    let destroyed = false;
    const render = (state: RenderState) => {
      if (destroyed) throw new RuntimeError('RENDERER_DESTROYED', `Renderer of "${sceneId}" was destroyed`);
      if (state.sceneId !== sceneId) throw mismatch(`scene "${state.sceneId}"`);
      canvas.style.backgroundColor = state.backgroundColor;
      for (const plane of state.planes) {
        const nodes = planes.get(plane.id);
        if (!nodes) throw mismatch(`plane "${plane.id}"`);
        nodes.layer.style.opacity = String(plane.opacity);
        nodes.layer.style.mixBlendMode = plane.blendMode;
        nodes.layer.style.filter = plane.blur > 0 ? `blur(${plane.blur}px)` : 'none';
        nodes.camera.style.transform = cssMatrix(cameraMatrix(state.camera, plane.parallax, stage));
        for (const element of plane.elements) {
          const target = nodes.elements.get(element.id);
          if (!target) throw mismatch(`element "${element.id}"`);
          drawElement(element, target);
        }
      }
      captionLayer.show(state.captions);
      fade.style.opacity = String(state.fadeAlpha);
    };

    render(first);
    await Promise.all(images.map((image) => image.decode().catch(() => {
      throw new RuntimeError('ASSET_INVALID', `Asset "${image.dataset['asset']}" cannot be decoded as an image`);
    })));
    host.append(root);

    return Object.freeze({
      sceneId,
      scale,
      render,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        root.remove();
        release();
      },
    });
  } catch (error) {
    release();
    throw error;
  }
}
