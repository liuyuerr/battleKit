import { rewriteCondition } from '../../packages/compiler/conditions'
import { CATALOG, isId } from '../../packages/schema/catalog'
import type { Skill } from '../../packages/schema/model'

/** A chained effect returns to the nearest launcher. Public Buff and combat events
 * deliberately stop here, since no unique projectile owns those signals. */
export function projectileOwner(skill: Skill, id: string): string | undefined {
  const seen = new Set<string>()
  let key = skill.steps[id]?.on
  while (key && !seen.has(key)) {
    seen.add(key)
    const parts = key.split('.')
    if (parts.length !== 2 || !Object.hasOwn(skill.steps, parts[0])) return
    const step = skill.steps[parts[0]]
    if (step.op === 'SpawnProjectile') return parts[0]
    key = step.on
  }
}

/** Edit a local frame point and every condition/listener of every launcher that
 * uses its definition. Removal is explicit so it can't orphan gameplay. */
export function moveMarker(skill: Skill, projectile: string, from: string, to?: string) {
  const def = skill.projectiles?.[projectile]
  const rows = def?.timeline
  if (!def || !rows || !Object.hasOwn(rows, from)) throw new Error('时间点不存在')
  if (to === from) return
  if (
    to !== undefined &&
    (!isId(to) || CATALOG.SpawnProjectile.signals.includes(to) || Object.hasOwn(rows, to))
  )
    throw new Error('时间点 ID 无效、重复或与内置事件重名')
  const links = new Map<string, string>()
  for (const [id, step] of Object.entries(skill.steps))
    if (step.op === 'SpawnProjectile' && step.projectile === projectile)
      links.set(id + '.' + from, id + '.' + to)
  for (const [id, step] of Object.entries(skill.steps)) {
    function update(signal: string) {
      const key = links.get(signal)
      if (!key) return signal
      if (!to) throw new Error('「' + (step.label || id) + '」仍在引用此时间点，请先更换监听事件或条件')
      return key
    }
    if (step.on) step.on = update(step.on)
    if (step.when)
      step.when = rewriteCondition(step.when, (c) => (c.kind === 'signal' ? update(c.name) : undefined))
  }
  if (to) rows[to] = rows[from]
  delete rows[from]
  if (!Object.keys(rows).length) delete def.timeline
}
