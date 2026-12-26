import type { Easing } from '@cas/contracts';

/** PACKAGE_SPEC section 10.5. None overshoots. */
const FUNCTIONS: Record<Easing, (t: number) => number> = {
  linear: (t) => t,
  'quad-in': (t) => t * t,
  'quad-out': (t) => 1 - (1 - t) * (1 - t),
  'quad-in-out': (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) * (-2 * t + 2)) / 2),
  'cubic-in': (t) => t * t * t,
  'cubic-out': (t) => 1 - (1 - t) * (1 - t) * (1 - t),
  'cubic-in-out': (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) * (-2 * t + 2) * (-2 * t + 2)) / 2),
  'sine-in-out': (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

export function ease(easing: Easing, t: number): number {
  return FUNCTIONS[easing](t);
}
