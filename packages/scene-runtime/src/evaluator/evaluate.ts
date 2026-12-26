import { channelKey, own, REST_POSE, type ChannelValue, type SceneElement } from '@cas/contracts';
import { RuntimeError } from '../errors.js';
import type { RuntimeCharacter, RuntimeScene } from '../model.js';
import { channelValue } from './channel.js';
import type { ElementState, PartState, RenderState } from './render-state.js';

type Read = <T extends ChannelValue>(key: string, base: T) => T;

function fadeAlpha(scene: RuntimeScene, frame: number): number {
  const { transitionIn, transitionOut, durationFrames: D } = scene;
  if (transitionIn.type === 'fade' && frame < transitionIn.durationFrames) return 1 - frame / transitionIn.durationFrames;
  if (transitionOut.type === 'fade') {
    const n = transitionOut.durationFrames;
    if (frame >= D - n) return (frame - (D - n) + 1) / n;
  }
  return 0;
}

function parts(element: Extract<SceneElement, { type: 'character' }>, character: RuntimeCharacter, read: Read): PartState[] {
  const pose = element.pose === undefined ? undefined : own(character.data.poses, element.pose);
  const expression = element.expression === undefined ? undefined : own(character.data.expressions, element.expression);
  return character.drawOrder.map((part) => {
    const base = { ...REST_POSE, ...own(pose, part.id) };
    const value = <T extends ChannelValue>(property: string, fallback: T) => read(channelKey.part(element.id, part.id, property), fallback);
    const variant = value('variant', own(expression, part.id) ?? part.defaultVariant);
    return {
      id: part.id,
      parentId: part.parentId,
      position: part.position,
      pivot: part.pivot,
      x: value('x', base.x),
      y: value('y', base.y),
      rotation: value('rotation', base.rotation),
      scaleX: value('scaleX', base.scaleX),
      scaleY: value('scaleY', base.scaleY),
      opacity: value('opacity', 1),
      variant,
      assetId: own(part.variants, variant)!,
    };
  });
}

function elementState(element: SceneElement, characters: ReadonlyMap<string, RuntimeCharacter>, read: Read): ElementState {
  const value = <T extends ChannelValue>(property: string, base: T) => read(channelKey.element(element.id, property), base);
  const common = {
    id: element.id,
    x: value('x', element.x),
    y: value('y', element.y),
    rotation: value('rotation', element.rotation ?? 0),
    scaleX: value('scaleX', element.scaleX ?? 1),
    scaleY: value('scaleY', element.scaleY ?? 1),
    opacity: value('opacity', element.opacity ?? 1),
    visible: value('visible', element.visible ?? true),
    anchorX: element.anchorX ?? 0.5,
    anchorY: element.anchorY ?? (element.type === 'character' ? 1 : 0.5),
  };
  switch (element.type) {
    case 'image':
      return { ...common, type: 'image', assetId: element.assetId, width: element.width, height: element.height };
    case 'fill':
      return { ...common, type: 'fill', paint: element.paint, width: element.width, height: element.height };
    case 'character': {
      const character = characters.get(element.characterId);
      if (!character) throw new RuntimeError('CHARACTER_NOT_FOUND', `Unknown character "${element.characterId}"`);
      const { width, height } = character.data.canvas;
      return { ...common, type: 'character', characterId: character.id, width, height, parts: parts(element, character, read) };
    }
  }
}

/**
 * The state of one local frame. A pure function of its arguments: no clock, DOM or
 * state from earlier calls, so frames can be evaluated in any order.
 */
export function evaluate(scene: RuntimeScene, characters: ReadonlyMap<string, RuntimeCharacter>, frame: number): RenderState {
  if (!Number.isInteger(frame) || frame < 0 || frame >= scene.durationFrames) {
    throw new RuntimeError('FRAME_OUT_OF_RANGE', `Frame ${frame} is not an integer in 0..${scene.durationFrames - 1} of "${scene.id}"`);
  }
  const read: Read = (key, base) => channelValue(base, scene.channels.get(key), frame);
  const { data } = scene;
  return {
    sceneId: scene.id,
    frame,
    backgroundColor: data.backgroundColor,
    camera: {
      x: read(channelKey.camera('x'), data.camera.x),
      y: read(channelKey.camera('y'), data.camera.y),
      zoom: read(channelKey.camera('zoom'), data.camera.zoom),
    },
    planes: data.planes.map((plane) => ({
      id: plane.id,
      parallax: plane.parallax,
      opacity: read(channelKey.plane(plane.id, 'opacity'), plane.opacity ?? 1),
      blur: read(channelKey.plane(plane.id, 'blur'), plane.blur ?? 0),
      blendMode: plane.blendMode ?? 'normal',
      elements: plane.elements.map((element) => elementState(element, characters, read)),
    })),
    captions: data.captions.filter((c) => frame >= c.startFrame && frame < c.startFrame + c.durationFrames),
    fadeAlpha: fadeAlpha(scene, frame),
  };
}
