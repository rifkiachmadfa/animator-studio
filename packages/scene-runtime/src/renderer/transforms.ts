/** Matrices and inherited opacity of PACKAGE_SPEC section 8. Pure: no DOM. */
import type { CameraState, ElementState, PartState, TransformState } from '../evaluator/render-state.js';

/** [a, b, c, d, e, f], in the order of CSS and SVG `matrix()`. */
export type Matrix = readonly [number, number, number, number, number, number];
export interface Point { readonly x: number; readonly y: number }

/** m · n: n applies first. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function apply(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/** T(x, y) · R(rotation) · S(scaleX, scaleY) · T(-originX, -originY). Rotation is clockwise degrees. */
function place(x: number, y: number, t: TransformState, originX: number, originY: number): Matrix {
  const radians = (t.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const a = cos * t.scaleX;
  const b = sin * t.scaleX;
  const c = -sin * t.scaleY;
  const d = cos * t.scaleY;
  return [a, b, c, d, x - (a * originX + c * originY), y - (b * originX + d * originY)];
}

export function elementMatrix(element: ElementState): Matrix {
  return place(element.x, element.y, element, element.anchorX * element.width, element.anchorY * element.height);
}

/** M_cam for a plane with parallax p: T(C) · S(zoom^p) · T(-C - p·(camera - C)). */
export function cameraMatrix(camera: CameraState, parallax: number, stage: { width: number; height: number }): Matrix {
  const cx = stage.width / 2;
  const cy = stage.height / 2;
  const s = camera.zoom ** parallax;
  return [s, 0, 0, s, cx + s * (-cx - parallax * (camera.x - cx)), cy + s * (-cy - parallax * (camera.y - cy))];
}

export interface PartTransform {
  /** Part asset coordinates to stage coordinates (before the camera). */
  readonly matrix: Matrix;
  /** Own opacity multiplied by every ancestor's. */
  readonly opacity: number;
}

export function partTransforms(element: Extract<ElementState, { type: 'character' }>): Map<string, PartTransform> {
  const byId = new Map(element.parts.map((p) => [p.id, p]));
  const result = new Map<string, PartTransform>();
  const root: PartTransform = { matrix: elementMatrix(element), opacity: 1 };
  const visit = (part: PartState): PartTransform => {
    const known = result.get(part.id);
    if (known) return known;
    // Loading rejects cycles and unknown parents.
    const parent = part.parentId === null ? root : visit(byId.get(part.parentId)!);
    const local = place(part.position.x + part.x, part.position.y + part.y, part, part.pivot.x, part.pivot.y);
    const transform = { matrix: multiply(parent.matrix, local), opacity: parent.opacity * part.opacity };
    result.set(part.id, transform);
    return transform;
  };
  element.parts.forEach(visit);
  return result;
}

export function cssMatrix(m: Matrix): string {
  return `matrix(${m.join(', ')})`;
}
