import type { Shape } from '../schema/model'

export type Point = { x: number; z: number }
export type Facing = 1 | -1
export interface Volume extends Point {
  id: string
  shape: Shape
  /** Snapshot of the far endpoint for a capsule on the XZ plane. */
  end?: Point
  /** A search volume does not cause a contact. */
  selection?: boolean
  /** Emitted by the opposing team in the reference battle. */
  hostile?: boolean
  width: number
  depth: number
  radius: number
  angle: number
  facing: Facing
}
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const RAD = Math.PI / 180
export const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2

/** Swept projectile vs a target circle. Returns first distance along segment or Infinity. */
export function sweep(x: number, z: number, dx: number, dz: number, c: Point, r: number) {
  const a = x - c.x,
    b = z - c.z,
    outside = a * a + b * b - r * r
  if (outside <= 1e-10) return 0
  const speed2 = dx * dx + dz * dz
  const v = -(a * dx + b * dz)
  if (v < 0 || speed2 <= 0) return Infinity
  const disc = v * v - speed2 * outside
  if (disc < -1e-10 * speed2) return Infinity
  const t = (v - Math.sqrt(Math.max(disc, 0))) / speed2
  return t <= 1 + 1e-9 ? clamp(t, 0, 1) : Infinity
}

/** X grows to the right, Z towards the viewer. Exact circle/box and circle/sector contact. */
export function touches(v: Volume, p: Point, r: number) {
  const x = (p.x - v.x) * v.facing,
    z = Math.abs(p.z - v.z)
  if (v.shape === 'segment') {
    if (!v.end) return false
    const dx = v.end.x - v.x,
      dz = v.end.z - v.z
    const len2 = dx * dx + dz * dz
    const t = len2 ? clamp(((p.x - v.x) * dx + (p.z - v.z) * dz) / len2, 0, 1) : 0
    return (p.x - v.x - t * dx) ** 2 + (p.z - v.z - t * dz) ** 2 <= (v.radius + r) ** 2 + 1e-9
  }
  if (v.shape === 'box') {
    const a = Math.max(0, Math.abs(x) - v.width * 0.5),
      b = Math.max(0, z - v.depth * 0.5)
    return a * a + b * b <= r * r + 1e-9
  }
  if (x * x + z * z > (v.radius + r) ** 2 + 1e-9) return false
  if (v.shape === 'circle' || v.angle >= 360) return true
  const half = v.angle * 0.5 * RAD
  if (Math.atan2(z, x) <= half) return true
  const dx = Math.cos(half),
    dz = Math.sin(half)
  const t = clamp(x * dx + z * dz, 0, v.radius)
  return (x - dx * t) ** 2 + (z - dz * t) ** 2 <= r * r + 1e-9
}
