import type { ProjectilePlan } from '../compiler'
import { clamp } from './geometry'
type Shape = Pick<ProjectilePlan, 'waveStart' | 'waveEnd' | 'waveMode' | 'lifetime' | 'turnFrame'>
export const waveTurn = (p: Shape) => p.turnFrame || Math.ceil(p.lifetime / 2)
export const waveInbound = (p: Shape, age: number) =>
  p.waveMode === 'in' || (p.waveMode === 'return' && age > waveTurn(p))
/** Age 0 is the initial radius. The first simulated tick sweeps age 0 → 1. */
export function waveRadius(p: Shape, age: number) {
  const n = clamp(age, 0, p.lifetime),
    turn = waveTurn(p)
  const t =
    p.waveMode === 'return'
      ? n <= turn
        ? n / turn
        : (p.lifetime - n) / (p.lifetime - turn)
      : p.waveMode === 'in'
        ? 1 - n / p.lifetime
        : n / p.lifetime
  return p.waveStart + (p.waveEnd - p.waveStart) * t
}

/** First contact of a moving circle with a moving, changing-radius ring on XZ.
 * Coordinates are target minus emitter. Outside must cross the outer edge, inside the inner.
 * A small, fast ring can cross the whole target between samples. */
export function sweepWave(
  x: number,
  z: number,
  dx: number,
  dz: number,
  r0: number,
  r1: number,
  padding: number,
) {
  const d = Math.hypot(x, z),
    dr = r1 - r0
  if (Math.abs(d - r0) <= padding + 1e-9) return 0
  const edge = d > r0 ? r0 + padding : r0 - padding
  if (!dx && !dz) {
    if (!dr) return Infinity
    const t = (d - edge) / dr
    return t >= 0 && t <= 1 + 1e-9 ? Math.min(1, t) : Infinity
  }
  // |p+t*v|² = (edge + t*dr)². Handle equal radial/translation speeds without division by zero.
  const a = dx * dx + dz * dz - dr * dr,
    b = x * dx + z * dz - edge * dr,
    c = x * x + z * z - edge * edge
  const valid = (t: number) =>
    t >= -1e-9 && t <= 1 + 1e-9 && edge + t * dr >= -1e-9 ? clamp(t, 0, 1) : Infinity
  if (Math.abs(a) < 1e-12) return Math.abs(b) < 1e-12 ? Infinity : valid(-c / (2 * b))
  const disc = b * b - a * c
  if (disc < -1e-10) return Infinity
  const root = Math.sqrt(Math.max(0, disc))
  return Math.min(valid((-b - root) / a), valid((-b + root) / a))
}
