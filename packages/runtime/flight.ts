import type { Actor, Bullet, FlightPath, Point, WorldPoint } from './model'

/** Approximate reference sockets, in metres. Game hosts may supply their own world-space resolver. */
export function referenceSocket(actor: Actor, key: string): WorldPoint | undefined {
  const { x, z, facing } = actor
  switch (key) {
    case 'feet':
      return { x, y: 0, z }
    case 'head':
      return { x, y: 1.82, z }
    case 'chest':
      return { x, y: 1.12, z }
    case 'hand':
      return { x: x + facing * 0.56, y: 1.03, z }
    case 'bow':
      return { x: x + facing * 0.78, y: 1.49, z }
    case 'staff':
      return { x: x + facing * 0.95, y: 1.58, z }
    case 'dagger':
      return { x: x + facing * 0.68, y: 1.3, z }
  }
}

export function isAirborneMotion(motion: string) {
  return motion === 'arc' || motion === 'fall'
}

/** Sample an immutable shot, independent of render FPS and target movement.
 * The first tick shows the source. A one-tick shot lands immediately.
 * Height is display information and never participates in the XZ hit test. */
export function advancePath(b: Bullet, path: FlightPath) {
  const { from, to } = path
  const t = b.def.lifetime === 1 ? 1 : b.age / (b.def.lifetime - 1)
  const fall = b.def.motion === 'fall'
  const u = fall ? t * (0.48 + 0.52 * t) : t
  const y = from.y * (1 - u) + (fall ? 0 : 4 * t * (1 - t) * b.def.height)
  b.dy = y - (b.y ?? from.y)
  b.y = y
  b.dx = (t === 1 ? to.x : from.x + (to.x - from.x) * u) - b.x
  b.dz = (t === 1 ? to.z : from.z + (to.z - from.z) * u) - b.z
}

export function snapshot(base: Point, forward: number, depth: number, facing: number): Point {
  return { x: base.x + forward * facing, z: base.z + depth }
}
