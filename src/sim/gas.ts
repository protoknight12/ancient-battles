import type { GasCloud } from './types';

/**
 * A wind-driven gas cloud as a pure function of time, so the simulation and the renderer always agree and nothing
 * has to be sent between threads. It leaves the release line, moves downwind, thins with distance and is gone at `reach`.
 */
export function gasDensity(g: GasCloud, x: number, y: number, t: number): number {
  const lx = g.x2 - g.x1, ly = g.y2 - g.y1, len = Math.hypot(lx, ly) || 1;
  const along = ((x - g.x1) * lx + (y - g.y1) * ly) / (len * len); // 0..1 along the release line
  if (along < -0.03 || along > 1.03) return 0;
  const l = Math.hypot(g.wx, g.wy) || 1;
  const down = ((x - g.x1) * g.wx + (y - g.y1) * g.wy) / l; // metres downwind of the line
  const front = l * (t - g.at), back = front - g.depth;
  if (down < 0 || down > g.reach || down > front || down < back) return 0;
  return 1 - 0.6 * (down / g.reach);
}
