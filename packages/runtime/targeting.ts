import type { ProjectileSearch } from '../compiler'
import type { TargetSide, TargetSort } from '../schema/model'
import { dist2, touches, type Point, type Volume } from './geometry'
import type { Actor, Cast, Command, Instruction } from './model'
import type { World } from './world'

export type TargetPurpose =
  'select' | 'find' | 'list' | 'area' | 'chain' | 'nearest' | 'entity' | 'incoming' | 'homing' | 'projectile'
export interface TargetOptions {
  caster?: Actor
  origin?: Point
  side?: TargetSide
  excludeSelf?: boolean
  sort?: TargetSort
  /** Project-owned key, e.g. boss_first. No game-specific dispatch in the scheduler. */
  targetRule?: string
  maxTargets?: number
  /** Maximum distance between centers in XZ. Volume tests additionally account for body radius. */
  range?: number
  volume?: Volume
  exclude?: ReadonlySet<number>
  filter?: (candidate: Actor) => boolean
}
export interface TargetQuery extends TargetOptions {
  purpose: TargetPurpose
  caster: Actor
  origin: Point
  side: TargetSide
  sort: TargetSort
  maxTargets: number
  cast?: Cast
  step?: Instruction | ProjectileSearch
}

/** All objects are borrowed during a synchronous call. Neither the candidate pool nor its order is modified. */
export function queryFor(
  w: World,
  purpose: TargetPurpose,
  options: TargetOptions,
  cast?: Cast,
  step?: Instruction | ProjectileSearch,
): TargetQuery {
  const caster = cast?.actor ?? options.caster ?? w.hero
  return {
    ...options,
    purpose,
    caster,
    cast,
    step,
    origin: options.origin ?? options.volume ?? caster,
    side: options.side ?? 'enemy',
    sort: options.sort ?? 'nearest',
    maxTargets: Math.floor(options.maxTargets ?? w.actors.length),
  }
}

function team(q: TargetQuery, a: Actor) {
  return (
    (q.side === 'all' || (q.side === 'ally') === (q.caster.team === a.team)) &&
    (!q.excludeSelf || a !== q.caster)
  )
}

export function candidates(w: World, q: TargetQuery) {
  const pool =
    q.side === 'all' ? w.actors : (q.side === 'ally') === (q.caster.team === 'player') ? w.players : w.enemies
  const provided = w.rules.candidates?.(q, pool)
  if (!provided || provided === pool) return pool
  // A broad phase may return duplicates, friendly bodies or stale handles. Never mutate its buffer.
  const unique = new Set<number>()
  const result: Actor[] = []
  for (const a of provided) {
    if (!team(q, a) || unique.has(a.id) || w.getActor(a.id) !== a) continue
    unique.add(a.id)
    result.push(a)
  }
  return result
}

function compare(w: World, q: TargetQuery, a: Actor, b: Actor) {
  const rank = w.rules.compareTargets?.(a, b, q)
  if (rank !== undefined) return rank || a.id - b.id
  let delta: number
  switch (q.sort) {
    case 'source':
      return 0
    case 'lowestHp':
      delta = a.hp - b.hp
      break
    case 'highestHp':
      delta = b.hp - a.hp
      break
    case 'lowestHpRatio':
      delta = a.hp / a.maxHp - b.hp / b.maxHp
      break
    case 'highestHpRatio':
      delta = b.hp / b.maxHp - a.hp / a.maxHp
      break
    case 'farthest':
      delta = dist2(b, q.origin) - dist2(a, q.origin)
      break
    default:
      delta = dist2(a, q.origin) - dist2(b, q.origin)
  }
  return delta || a.id - b.id
}

export function select(w: World, q: TargetQuery): Actor[] {
  const result: Actor[] = []
  const range = q.range ?? Infinity
  if (!(q.maxTargets > 0 && range >= 0)) return result
  const limit2 = range * range
  const { caster, excludeSelf, exclude, volume, origin, filter, maxTargets } = q
  const { target, overlaps = touches, compareTargets } = w.rules
  for (const a of candidates(w, q)) {
    if (!a.alive || (excludeSelf && a === caster) || exclude?.has(a.id)) continue
    if (target && !target(a, q)) continue
    if (volume && !overlaps(volume, a, a.radius)) continue
    if (limit2 !== Infinity && dist2(a, origin) > limit2) continue
    if (filter && !filter(a)) continue
    if (maxTargets === 1) {
      if (!result.length || compare(w, q, a, result[0]) < 0) result[0] = a
    } else result.push(a)
  }
  if (result.length > 1) {
    if (!compareTargets && q.sort === 'nearest')
      result.sort((a, b) => dist2(a, origin) - dist2(b, origin) || a.id - b.id)
    else if (compareTargets || q.sort !== 'source') result.sort((a, b) => compare(w, q, a, b))
  }
  if (result.length > maxTargets) result.length = maxTargets
  return result
}

interface SavedList {
  side: TargetSide
  excludeSelf?: boolean
  targetRule?: string
  members: { actor: Actor; deadAt: number }[]
}

/** Owned by the reference battle, including detached callbacks. No list storage in Timeline. */
export class TargetLists {
  private readonly lists = new WeakMap<Cast, Map<string, SavedList>>()

  save(cast: Cast, step: Command<'FindTarget'>, selected: Actor[]) {
    let slots = this.lists.get(cast)
    if (!slots) this.lists.set(cast, (slots = new Map()))
    slots.set(step.list, {
      side: step.side,
      excludeSelf: step.excludeSelf,
      targetRule: step.targetRule,
      members: selected.map((actor) => ({ actor, deadAt: actor.deadAt })),
    })
  }

  read(w: World, cast: Cast, list: string, step?: Instruction) {
    const saved = this.lists.get(cast)?.get(list)
    if (!saved) return []
    const { side, excludeSelf, targetRule } = saved
    const q = queryFor(w, 'list', { side, excludeSelf, targetRule, sort: 'source' }, cast, step)
    const result: Actor[] = []
    for (const { actor, deadAt } of saved.members) {
      if (!actor.alive || actor.deadAt !== deadAt || !team(q, actor) || w.getActor(actor.id) !== actor)
        continue
      if (w.rules.target && !w.rules.target(actor, q)) continue
      result.push(actor)
    }
    if (step?.op === 'TargetOperation' && !step.signals && step.consumeTargets) {
      // Consume before dispatch so even nested reads cannot take the same rank twice.
      const taken = new Set(result.slice(0, step.maxTargets))
      saved.members = saved.members.filter(({ actor }) => !taken.has(actor))
    }
    return result
  }
}
