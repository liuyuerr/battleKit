import { TICKS } from '../schema/model'
import { RAD, clamp, dist2 } from './geometry'
import { select, candidates, queryFor } from './targeting'
import type { Actor, Bullet, ProjectileState } from './model'
import type { World } from './world'

function searchQuery(w: World, b: Bullet, state: ProjectileState) {
  const s = state.search!
  return queryFor(
    w,
    'homing',
    { origin: b, maxTargets: 1, sort: s.sort, range: s.range, targetRule: s.targetRule },
    b.cast,
    s,
  )
}

export function acquire(w: World, b: Bullet, state: ProjectileState) {
  const target = select(w, searchQuery(w, b, state))[0]
  state.target = target
  state.targetLife = target?.deadAt
  return target
}

/** A lock belongs to the shot. Re-sorting candidates every tick would make
 * two crossing enemies steal the lock and would make host comparators hot. */
export function validLock(w: World, b: Bullet, state: ProjectileState) {
  const a = state.target,
    s = state.search
  if (
    !a?.alive ||
    !s ||
    a.deadAt !== state.targetLife ||
    w.getActor(a.id) !== a ||
    dist2(a, b) > s.range * s.range
  )
    return false
  if (!w.rules.target && !w.rules.candidates) return true
  const query = searchQuery(w, b, state)
  return (
    (!w.rules.candidates || candidates(w, query).includes(a)) && (!w.rules.target || w.rules.target(a, query))
  )
}

/** Return the exact remaining vector on the last tick. Never overshoot or
 * oscillate around a live moving owner. No allocations on a locked flight. */
export function moveAction(b: Bullet, state: ProjectileState, owner: Actor) {
  const m = state.move
  b.dx = b.dz = 0
  if (!m || m.mode === 'hover' || state.event) return
  const distance = m.speed / TICKS
  if (m.mode === 'track' || m.mode === 'return') {
    const aim = m.mode === 'return' ? owner : state.target
    if (!aim) {
      state.event = 'lost'
      return
    }
    const dx = aim.x - b.x,
      dz = aim.z - b.z
    const desired = Math.atan2(dz, dx)
    if (!m.degreesPerSecond) b.angle = desired
    else {
      const turn = (m.degreesPerSecond * RAD) / TICKS
      const delta = desired - b.angle
      b.angle += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -turn, turn)
    }
    if (dx * dx + dz * dz <= distance * distance + 1e-12) {
      b.dx = dx
      b.dz = dz
      if (m.mode === 'return' || !m.contact || b.def.contact === false) state.event = 'arrive'
      return
    }
  }
  b.dx = Math.cos(b.angle) * distance
  b.dz = Math.sin(b.angle) * distance
}
