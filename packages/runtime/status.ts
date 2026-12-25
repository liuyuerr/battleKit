import type { Actor, Cast, Command, Status, StatusLayer } from './model'
import type { Step } from '../schema/model'

export type BuffQuery = Pick<Step, 'metric' | 'buff' | 'tag' | 'source'>

/** An explicit id must resolve in the caller's namespace. Inline v1 marks stay private. */
function accessible(b: Status, c: Cast, id?: string) {
  if (id && (b.id !== id || c.program.buffs[id]?.scope !== b.def.scope)) return false
  return b.def.scope !== 'skill' || (b.cast.actor === c.actor && b.cast.program.id === c.program.id)
}
export function matchesOwner(b: Status, c: Cast, id: string) {
  return accessible(b, c, id) && (b.def.scope === 'target' || b.cast.actor === c.actor)
}
export function eligible(b: Status, c: Cast, q: BuffQuery) {
  if (!accessible(b, c, q.buff) || (q.tag && q.tag !== b.def.tag)) return false
  if (!q.buff && !q.tag && !b.def.category && !b.def.tag) return false
  return q.source === 'all' || b.def.scope === 'target' || b.cast.actor === c.actor
}

export function countBuffs(c: Cast, target: Actor, q: BuffQuery): number {
  let total = 0
  const types = q.metric === 'types' ? new Set<string>() : undefined
  for (const b of target.statuses) {
    if (!eligible(b, c, q)) continue
    let stacks = b.stacks
    if (b.def.scope === 'target' && q.source !== 'all') {
      stacks = 0
      for (const p of b.parts!) if (p.cast.actor === c.actor) stacks++
      if (!stacks) continue
    }
    if (types) types.add(b.def.category || b.id)
    else total += q.metric === 'instances' ? 1 : stacks
  }
  return types?.size ?? total
}

function left(part: Pick<StatusLayer, 'amount' | 'nextTick' | 'expires'>, interval: number) {
  if (!interval || part.nextTick >= part.expires) return 0
  return part.amount * Math.ceil((part.expires - part.nextTick) / interval)
}
export function remainingDamage(b: Status) {
  if (!b.parts) return left(b, b.def.interval) * b.stacks
  let sum = 0
  for (const part of b.parts) sum += left(part, b.def.interval)
  return sum
}

/** Parts stay in grant order. The first expiry and earliest tick may differ. */
function sync(b: Status) {
  const parts = b.parts!
  b.stacks = parts.length
  b.expires = parts[0].expires
  b.cast = parts[parts.length - 1].cast
  b.nextTick = Infinity
  b.layers.length = 0
  for (const p of parts) {
    if (b.def.refresh === 'independent') b.layers.push(p.expires)
    if (p.nextTick < b.nextTick) b.nextTick = p.nextTick
  }
  if (b.def.kind === 'shield') b.shield = Math.min(b.shield, Math.round(b.def.value * b.stacks))
}

export function grant(b: Status, c: Cast, s: Command<'AddBuff'>, now: number, amount: number) {
  const d = b.def
  const end = d.refresh === 'extend' && b.stacks ? b.expires + d.duration : now + d.duration
  const split = d.refresh === 'independent' || d.timing === 'perLayer' || d.scope === 'target'
  // Same strength and shared clock need only a counter. Materialize older layers on divergence.
  if (!b.parts && (split || (b.stacks > 0 && b.amount !== amount))) {
    b.parts = Array.from({ length: b.stacks }, () => ({
      cast: b.cast,
      expires: b.expires,
      nextTick: b.nextTick,
      amount: b.amount,
    }))
  }
  if (b.parts) {
    if (d.refresh !== 'independent') for (const p of b.parts) p.expires = end
    const nextTick = d.timing === 'perLayer' ? (d.interval ? now + d.interval : Infinity) : b.nextTick
    const add = Math.min(s.stacks, d.overflow === 'ignore' ? d.maxStacks - b.stacks : d.maxStacks)
    const replace = b.stacks + add - d.maxStacks
    if (replace > 0) b.parts.splice(0, replace)
    for (let i = 0; i < add; i++) b.parts.push({ cast: c, expires: end, nextTick, amount })
    sync(b)
  } else {
    b.cast = c
    b.amount = amount
    b.stacks = Math.min(d.maxStacks, b.stacks + s.stacks)
    b.expires = end
  }
  if (d.kind === 'shield') b.shield = Math.round(d.value * b.stacks)
}

/** Return the number expired. Preserve the last count for legacy expiry callbacks. */
export function expireLayers(b: Status, now: number) {
  if (!b.parts || b.def.refresh !== 'independent') return b.stacks
  let n = 0
  while (n < b.parts.length && b.parts[n].expires <= now) n++
  if (n < b.stacks) {
    b.parts.splice(0, n)
    sync(b)
  }
  return n
}

/** Consume oldest matching layers, computing all scheduled damage before any event dispatch. */
export function takeLayers(b: Status, c: Cast, limit: number, all: boolean) {
  let count = 0,
    damage = 0
  const previous = b.stacks
  if (b.parts) {
    let keep = 0
    for (const p of b.parts) {
      if (count < limit && (all || p.cast.actor === c.actor)) {
        count++
        damage += left(p, b.def.interval)
      } else b.parts[keep++] = p
    }
    if (keep && count) {
      b.parts.length = keep
      sync(b)
    }
  } else {
    count = Math.min(limit, b.stacks)
    damage = left(b, b.def.interval) * count
    if (count < previous) {
      b.stacks -= count
      if (b.def.kind === 'shield') b.shield = Math.min(b.shield, Math.round(b.def.value * b.stacks))
    }
  }
  return { count, damage, removed: count === previous }
}

/** Advance exactly the due clocks before dispatching events. One hit per due source. */
export function tickLayers(b: Status, now: number) {
  if (!b.parts) {
    b.nextTick += b.def.interval
    return [{ cast: b.cast, count: b.stacks, damage: b.stacks * b.amount }]
  }
  b.nextTick = Infinity
  const due: Array<{ cast: Cast; count: number; damage: number }> = []
  for (const p of b.parts) {
    if (p.nextTick <= now) {
      p.nextTick += b.def.interval
      let hit = due.find((h) => h.cast.actor === p.cast.actor)
      if (!hit) due.push((hit = { cast: p.cast, count: 0, damage: 0 }))
      hit.count++
      hit.damage += p.amount
    }
    b.nextTick = Math.min(b.nextTick, p.nextTick)
  }
  return due
}
