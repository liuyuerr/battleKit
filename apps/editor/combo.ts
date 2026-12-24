import { World, compile, remainingDamage, type InputKey, type Trace } from '../../packages/runtime'
import type { Skill } from '../../packages/schema/model'
import { runtimeDrill, type TrainingRules } from './training'

export const comboIds = ['fireball', 'ember_dash', 'detonate']
export const comboDefaults = { distance: 4.1, targetHp: 1000, defense: 0 }
const tracked = new Set([
  'damage',
  'add',
  'tick',
  'settle',
  'expire',
  'remove',
  'blocked',
  'death',
  'shield',
  'warn',
])

export function reasonName(key?: string) {
  if (!key) return ''
  const names: Record<string, string> = {
    settle: '提前结算',
    partial: '部分到期',
    expire: '自然到期',
    remove: '主动移除',
    consume: '消耗层数',
    full: '满层触发',
    tick: '周期伤害',
    death: '目标死亡',
    control_immune: '霸体免控',
  }
  return names[key] ?? key
}

/** Chain legal casts in one World, including delayed shots and damage after earlier casts finish. */
export function trialCombo(sequence: Skill[], options = comboDefaults, rules: TrainingRules = {}) {
  const plans = sequence.map(compile)
  const w = new World({
    ...runtimeDrill({ armor: rules.armor, multiplier: rules.multiplier }),
    ...options,
    targets: 1,
    visuals: false,
    trace: false,
  })
  const enemy = w.enemies[0]
  const casts: number[] = []
  const damageBySkill: Record<string, number> = Object.create(null)
  const events: Trace[] = []
  let truncated = false
  w.onTrace((trace) => {
    if (trace.kind === 'damage' && trace.target === enemy.id && trace.skill) {
      damageBySkill[trace.skill] = (damageBySkill[trace.skill] ?? 0) + trace.amount
    }
    if (!tracked.has(trace.kind)) return
    if (events.length >= 600) {
      truncated = true
      return
    }
    // Damage arrives before a downstream settlement consumes layers. Snapshot the
    // affected status here, rather than querying the empty actor at the end of this tick.
    const actor = trace.target === enemy.id ? enemy : w.hero
    const skill = sequence.find((s) => s.id === trace.skill)
    const id = skill?.steps[trace.step]?.buff
    const status =
      !trace.buff && trace.kind === 'damage'
        ? actor.statuses.find((s) => (id ? s.id === id : actor.statuses.length === 1))
        : undefined
    events.push(
      status
        ? {
            ...trace,
            buff: status.id,
            stacks: status.stacks,
            expires: status.expires,
            nextTick: status.nextTick < status.expires ? status.nextTick : undefined,
            remaining: remainingDamage(status),
          }
        : trace,
    )
  })

  const start = performance.now()
  while (casts.length < plans.length || w.pending) {
    if (w.time >= 35999 || ((w.time + 1) % 16 === 0 && performance.now() - start > 180)) {
      truncated = true
      break
    }
    if (!w.hero.alive && !w.pending) break
    if (casts.length < plans.length && !w.hero.cast?.active && w.hero.alive) {
      const cast = w.cast(plans[casts.length])
      if (cast) casts.push(cast.started)
    }
    const i = casts.length - 1
    const demo = sequence[i]?.demo
    const relative = w.time + 1 - casts[i]
    const keys: InputKey[] = []
    for (const k of demo?.inputs ?? []) if (relative >= k.start && relative < k.endExclusive) keys.push(k.key)
    w.step(keys, demo?.incomingAt === relative)
  }
  return {
    casts,
    events,
    damageBySkill,
    damage: w.stats.damage,
    hp: enemy.hp,
    remaining: enemy.statuses.reduce((sum, b) => sum + remainingDamage(b), 0),
    truncated: truncated || w.stats.warnings > 0,
  }
}
