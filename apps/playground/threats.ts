import {
  clamp,
  LIMITS,
  sweep,
  touches,
  waveRadius,
  waveTurn,
  type Actor,
  type Bullet,
  type Point,
  type Volume,
  type World,
} from '../../packages/runtime'

// Short-horizon estimates only. No future simulation, player input, VFX or skill IDs.
export type Threat = {
  start: Point
  radius: number
  inner?: number
  volume?: Volume
  dx?: number
  dz?: number
}
const horizon = 17
const maxThreats = 32
const margin = 0.1
// Allow for a short approach between observations, without enlarging the real collision.
const approach = 0.24

function landingRadius(b: Bullet) {
  let radius = b.def.contact === false ? 0 : b.def.radius
  const { program } = b.cast
  for (const step of program.listeners.get(b.step.id + '.expire') ?? []) {
    if (
      step.signals ||
      (step.op !== 'AreaQuery' && step.op !== 'SpawnProjectile') ||
      step.anchor !== 'hit' ||
      ('side' in step && step.side === 'ally')
    )
      continue
    if (step.op === 'AreaQuery') radius = Math.max(radius, step.radius)
    if (step.op === 'SpawnProjectile') {
      const field = program.projectiles[step.projectile]
      if (field?.speed === 0 && field.frames) radius = Math.max(radius, field.radius)
    }
  }
  return radius
}

/** Sample once for the whole opposing side. Active melee windups, real flight paths,
 * and pulsing hostile fields can be read even in a headless world. */
export function readThreats(w: World, out: Threat[], vx: number, vz: number) {
  out.length = 0
  const cast = w.hero.cast
  if (cast?.active && cast.frame >= 6) {
    for (const s of cast.program.ops) {
      // Treat alternate shapes during a windup as possible threats. A feint can waste the dodge.
      if (
        s.signals ||
        s.start === undefined ||
        (s.op !== 'HitWindow' && s.op !== 'AreaQuery') ||
        s.side === 'ally'
      )
        continue
      const end = s.op === 'HitWindow' ? s.endExclusive : s.start + 1
      if (cast.next >= end || s.start > cast.next + horizon) continue
      if (s.anchor !== 'self' && s.anchor !== 'point' && s.anchor !== 'world') continue
      const v = w.projectArea(cast, s)
      if (!v) continue
      const dt = s.anchor === 'self' && v.shape === 'circle' ? Math.min(end - cast.next, horizon) : 0
      out.push({ start: v, radius: v.radius, volume: v, dx: vx * dt, dz: vz * dt })
      if (out.length >= maxThreats) return
    }
  }
  for (const b of w.bullets) {
    if (b.removed || b.cast.actor !== w.hero || b.age < 5) continue
    if (b.path) {
      const radius = landingRadius(b)
      if (radius > 0) out.push({ start: b.path.to, radius })
    } else if (b.def.contact === false) {
      // A visual-only or friendly aura is not a hostile area.
      if (!b.def.frames && !b.def.interval) continue
      for (const op of b.cast.program.ops) {
        if (
          op.signals ||
          op.op !== 'AreaQuery' ||
          op.side === 'ally' ||
          !op.on?.startsWith(b.step.id + '.') ||
          op.anchor !== 'hit'
        )
          continue
        const v = w.projectArea(b.cast, op, { point: b })
        if (v) out.push({ start: v, radius: v.radius, volume: v })
        if (out.length >= maxThreats) return
      }
    } else if (b.wave) {
      const end = Math.min(b.age + horizon, b.def.lifetime)
      const turn = waveTurn(b.def)
      const current = b.wave.radius,
        future = waveRadius(b.def, end)
      const peak =
        b.def.waveMode === 'return' && b.age < turn && turn < end ? waveRadius(b.def, turn) : current
      out.push({
        start: b,
        inner: Math.min(current, future, peak) - b.def.radius,
        radius: Math.max(current, future, peak) + b.def.radius,
      })
    } else if (!b.action || b.action.move?.contact) {
      // Extrapolate this segment; a homing missile can still turn and hit.
      const dt = Math.min(b.def.lifetime - b.age, b.orbit ? 5 : horizon)
      out.push({ start: b, radius: b.def.radius, dx: b.dx * dt, dz: b.dz * dt })
    }
    if (out.length >= maxThreats) return
  }
}

function inside(t: Threat, p: Point, r: number) {
  // Moving circles use a swept test over the remaining lifetime, capped at the lookahead.
  if (t.volume && !t.dx && !t.dz) return touches(t.volume, p, r)
  const { start, dx = 0, dz = 0, radius } = t
  if (t.inner !== undefined) {
    const dist = Math.hypot(p.x - start.x, p.z - start.z)
    return dist >= t.inner - r && dist <= radius + r
  }
  return sweep(start.x, start.z, dx, dz, p, r + radius) !== Infinity
}

export const directions: readonly Point[] = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 },
  ...[1, -1].flatMap((x) => [1, -1].map((z) => ({ x: x * Math.SQRT1_2, z: z * Math.SQRT1_2 }))),
]
export const dodgeRange = 2.45

/** Choose a reachable exit, testing possible directions against every perceived hazard.
 * Return undefined when already safe. No teleport or immunity is granted. */
export function escapeDirection(a: Actor, threats: Threat[], hero: Actor, bounds: Point = LIMITS) {
  const body = a.radius + margin
  let danger: Threat | undefined
  for (const t of threats)
    if (inside(t, a, body + (t.volume ? approach : 0))) {
      danger = t
      break
    }
  if (!danger) return
  let best = -Infinity,
    chosen: Point | undefined
  for (const d of directions) {
    const x = clamp(a.x + d.x * dodgeRange, -bounds.x, bounds.x)
    const z = clamp(a.z + d.z * dodgeRange, -bounds.z, bounds.z)
    const length = Math.hypot(x - a.x, z - a.z)
    if (length < 0.35) continue
    let value = length + Math.hypot(x - danger.start.x, z - danger.start.z) * 0.5
    if (danger.dx || danger.dz) value += Math.abs((danger.dx ?? 0) * d.z - (danger.dz ?? 0) * d.x)
    const p = { x, z }
    if (Math.hypot(x - hero.x, z - hero.z) < a.radius + hero.radius + 0.2) value -= 4
    for (const t of threats) if (inside(t, p, body)) value -= 20
    if (value > best) {
      best = value
      chosen = d
    }
  }
  return chosen
}
