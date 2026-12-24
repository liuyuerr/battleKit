import type { Actor } from './model'

/** The local web example needs just four stats. No editor or rendering dependencies. */
export interface Attributes {
  hp: number
  maxHp: number
  attack: number
  defense: number
}

/** Return the actual signed change after clamping to the current HP range. */
export function changeHealth(unit: Attributes, delta: number): number {
  if (!Number.isFinite(delta)) throw new RangeError('生命变化必须是有限值')
  const old = unit.hp
  unit.hp = Math.min(unit.maxHp, Math.max(0, old + Math.round(delta)))
  return unit.hp - old
}

/** Amount before shields. Periodic damage snapshots this once per application. */
export function adjustedDamage(from: Actor, target: Actor, raw: number) {
  const outgoing = from.statuses.length ? Math.max(0, 1 + from.strength('power') + from.rate('dealtRate')) : 1
  const incoming = target.statuses.length
    ? Math.max(0, 1 + target.strength('vulnerable') + target.rate('takenRate'))
    : 1
  const power = raw * outgoing * incoming
  return Math.max(0, Math.round((power * 100) / (100 + target.defense)))
}
