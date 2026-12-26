/**
 * Fill paints as CSS backgrounds (PACKAGE_SPEC section 7). CSS gradients interpolate
 * premultiplied colors, which the spec requires and SVG gradients do not do.
 */
import type { ElementState } from '../evaluator/render-state.js';

type Paint = Extract<ElementState, { type: 'fill' }>['paint'];

export function cssPaint(paint: Paint, width: number, height: number): { color: string; image: string } {
  if (paint.type === 'solid') return { color: paint.color, image: 'none' };

  if (paint.type === 'radial') {
    const size = `ellipse ${paint.radiusX * width}px ${paint.radiusY * height}px`;
    const center = `${paint.center.x * width}px ${paint.center.y * height}px`;
    const stops = paint.stops.map((s) => `${s.color} ${s.offset * 100}%`).join(', ');
    return { color: 'transparent', image: `radial-gradient(${size} at ${center}, ${stops})` };
  }

  // Linear: express the from->to projection, in box pixels, on the CSS gradient line.
  const from = { x: paint.from.x * width, y: paint.from.y * height };
  const dx = paint.to.x * width - from.x;
  const dy = paint.to.y * height - from.y;
  const length = Math.hypot(dx, dy);
  const ux = dx / length;
  const uy = dy / length;
  // CSS centers its gradient line on the box and measures 0deg upwards, clockwise.
  const lineLength = Math.abs(width * ux) + Math.abs(height * uy);
  const start = { x: width / 2 - (ux * lineLength) / 2, y: height / 2 - (uy * lineLength) / 2 };
  const fromAlong = (from.x - start.x) * ux + (from.y - start.y) * uy;
  const angle = (Math.atan2(ux, -uy) * 180) / Math.PI;
  const stops = paint.stops.map((s) => `${s.color} ${fromAlong + s.offset * length}px`).join(', ');
  return { color: 'transparent', image: `linear-gradient(${angle}deg, ${stops})` };
}
