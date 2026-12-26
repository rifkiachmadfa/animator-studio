/**
 * Evaluated values of one local frame: plain data, no DOM. Matrices and inherited
 * opacity are derived by the renderer (PACKAGE_SPEC section 8).
 */
import type { Caption, Plane, SceneElement } from '@cas/contracts';

export interface CameraState { x: number; y: number; zoom: number }

export interface TransformState { x: number; y: number; rotation: number; scaleX: number; scaleY: number; opacity: number }

export interface PartState extends TransformState {
  /** x, y, rotation and scale are offsets from rest. opacity is the part's own value. */
  id: string;
  parentId: string | null;
  position: Readonly<{ x: number; y: number }>;
  pivot: Readonly<{ x: number; y: number }>;
  variant: string;
  assetId: string;
}

interface BaseElementState extends TransformState {
  id: string;
  visible: boolean;
  anchorX: number;
  anchorY: number;
  /** For a character, its canvas size. */
  width: number;
  height: number;
}

export type ElementState =
  | (BaseElementState & { type: 'image'; assetId: string })
  | (BaseElementState & { type: 'fill'; paint: Readonly<Extract<SceneElement, { type: 'fill' }>['paint']> })
  /** parts are in draw order, back to front. */
  | (BaseElementState & { type: 'character'; characterId: string; parts: PartState[] });

export interface PlaneState {
  id: string;
  parallax: number;
  opacity: number;
  blur: number;
  blendMode: NonNullable<Plane['blendMode']>;
  elements: ElementState[];
}

export interface RenderState {
  sceneId: string;
  /** Local frame. */
  frame: number;
  backgroundColor: string;
  camera: CameraState;
  planes: PlaneState[];
  /** Captions visible on this frame, in draw order. */
  captions: Readonly<Caption>[];
  /** Black transition layer above everything (section 4). */
  fadeAlpha: number;
}
