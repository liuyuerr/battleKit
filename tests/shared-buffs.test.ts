import { describe, it, expect } from 'vitest'
import {
  World,
  compile,
  linkBuffs,
  validateBuffLibrary,
  countBuffs,
  remainingDamage,
  stripEditorData,
  type Buff,
  type Skill,
  type Step,
} from '../packages/runtime'
import { skills, buffLibrary } from '../content'
const burn: Buff = { ...buffLibrary.burn }
const dots = { burn, poison: { ...burn, name: '毒', category: 'poison', dotPower: 0.1 } }
const add: Step = { op: 'AddBuff', buff: 'burn', start: 0, target: 'nearest' }
const settle: Step = { op: 'SettleBuff', buff: 'burn', start: 0, target: 'nearest' }
const hit: Step = { op: 'Damage', start: 0, target: 'nearest' }
function skill(id: string, step: Step = add, buffs: Record<string, Buff> = { burn }): Skill {
  return {
    version: 1,
    id,
    name: id,
    duration: 1,
    icon: 'fireball',
    element: 'fire',
    steps: { action: step },
    buffs,
  }
}
function at(w: World, time: number, s: Skill, actor = 0) {
  while (w.time < time - 1) w.step()
  expect(w.time).toBe(time - 1)
  const c = w.cast(compile(s), w.players[actor])
  expect(c).toBeDefined()
  w.step()
  return c!
}
function arena(players = 1) {
  return new World({ players, targets: 1, distance: 4.1, visuals: false })
}
function until(w: World, time: number) {
  while (w.time < time) w.step()
}
function damage(w: World) {
  return w.traces.filter((t) => t.kind === 'damage').map((t) => [t.t, t.amount])
}
function sample(id: string) {
  return skills.find((s) => s.id === id)!
}

describe('公共状态的定义和链接', () => {
  it('links only named ids, does not mutate either input, and strips unused public definitions', () => {
    const s = skill('a')
    delete s.buffs
    s.buffRefs = ['burn', 'poison']
    const linked = linkBuffs(s, dots)
    expect(linked.buffRefs).toBeUndefined()
    expect(s.buffs).toBeUndefined()
    expect(stripEditorData(linked).buffs).toEqual({ burn })
    linked.buffs!.burn.duration = 25
    expect(burn.duration).toBe(60)
    expect(() => compile(s)).toThrow(/linkBuffs/)
    expect(() => linkBuffs(s, { burn })).toThrow(/poison/)
    expect(() => linkBuffs({ ...s, buffs: { burn } }, dots)).toThrow(/冲突/)
    expect(() => linkBuffs({ ...s, buffRefs: ['burn', 'burn'] }, dots)).toThrow(/重复/)
    expect(() => validateBuffLibrary(dots)).not.toThrow()
    expect(() => validateBuffLibrary({ x: { ...burn, scope: 'skill' } })).toThrow(/scope/)
    expect(() => validateBuffLibrary({ x: { ...burn, interval: 0 } })).toThrow(/周期/)
    expect(() => compile(skill('bad', { op: 'SettleBuff', start: 0, target: 'nearest' }))).toThrow(/标签/)
    expect(() => compile(skill('bad', { op: 'Damage', on: 'buff.burn.tick' }))).toThrow(/信号/)
  })
  it('rejects conflicting public definitions before interrupting the old cast', () => {
    const w = arena()
    const old = w.cast(compile(skill('a')))
    expect(() => w.cast(compile(skill('b', add, { burn: { ...burn, maxStacks: 2 } })), w.hero, true)).toThrow(
      /冲突/,
    )
    expect(old?.active).toBe(true)
  })
  it('keeps legacy inline states independent even when a public id has the same name', () => {
    const w = arena()
    at(w, 0, skill('a', add, { burn: { name: '私有', kind: 'mark', duration: 60 } }))
    at(w, 3, skill('b'))
    at(w, 6, skill('c', { ...hit, when: 'target:burn>=1' }))
    at(w, 9, skill('d', { ...settle, source: 'all' }))
    expect(w.enemies[0].statuses.map((x) => x.def.name)).toEqual(['私有'])
    expect(damage(w)).toEqual([
      [6, 100],
      [9, 54],
    ])
  })
})

describe('跨技能叠层、状态计数和伤害', () => {
  it('uses the same continuous simulation for the actual three-skill sequence and its stripped export', () => {
    for (const compact of [false, true]) {
      const w = arena()
      for (const id of ['fireball', 'ember_dash', 'detonate']) {
        const s = sample(id)
        const c = w.cast(compile(compact ? stripEditorData(s) : s))
        expect(c).toBeDefined()
        while (c!.active && w.time < 300) w.step()
      }
      until(w, 150)
      expect(w.traces.filter((t) => t.kind === 'add').map((t) => [t.t, t.buff, t.stacks])).toEqual([
        [38, 'burn', 1],
        [54, 'burn', 2],
      ])
      expect(damage(w)).toEqual([
        [38, 157],
        [53, 18],
        [54, 186],
        [68, 36],
        [83, 36],
        [86, 140],
        [86, 72],
      ])
      expect(w.stats.damage).toBe(645)
      expect(w.traces.find((t) => t.kind === 'settle')).toMatchObject({
        amount: 72,
        consumed: 2,
        reason: 'settle',
      })
      expect(w.enemies[0].statuses).toHaveLength(0)
    }
  })
  it('separates stack totals, instances and distinct categories and respects owners, tags and caps', () => {
    const w = arena(2)
    const a = at(w, 0, skill('a', { ...add, stacks: 3 }, dots))
    at(w, 2, skill('b', { ...add, buff: 'poison', stacks: 2 }, dots))
    at(w, 4, skill('a', add, dots), 1)
    const t = w.enemies[0]
    expect(countBuffs(a, t, { buff: 'burn' })).toBe(3)
    expect(countBuffs(a, t, { source: 'all', tag: 'dot' })).toBe(6)
    expect(countBuffs(a, t, { source: 'all', metric: 'instances' })).toBe(3)
    expect(countBuffs(a, t, { source: 'all', metric: 'types' })).toBe(2)
    for (const [i, metric] of (['stacks', 'instances', 'types'] as const).entries())
      at(
        w,
        6 + 2 * i,
        skill('strike', { ...hit, metric, source: 'all', tag: 'dot', cap: 5, perUnit: 0.1 }, dots),
      )
    expect(damage(w)).toEqual([
      [6, 150],
      [8, 130],
      [10, 120],
    ])
    at(
      w,
      12,
      skill('consume', { op: 'RemoveBuff', start: 0, buff: 'burn', target: 'nearest', stacks: 2 }, dots),
    )
    expect(t.statuses.map((s) => s.stacks)).toEqual([1, 2, 1])
    expect(countBuffs(a, t, { source: 'all', tag: 'cold' })).toBe(0)
  })
  it('keeps attribution on a shared target and consumes only the selected player’s contribution', () => {
    const w = arena(2),
      defs = { burn: { ...burn, scope: 'target' as const } }
    const a = at(w, 0, skill('a', add, defs))
    at(w, 2, skill('b', { ...add, stacks: 2, factor: 2 }, defs), 1)
    const t = w.enemies[0]
    expect(t.statuses).toHaveLength(1)
    expect(countBuffs(a, t, { buff: 'burn' })).toBe(1)
    expect(countBuffs(a, t, { buff: 'burn', source: 'all' })).toBe(3)
    at(w, 4, skill('c', settle, defs))
    expect(t.statuses[0].stacks).toBe(2)
    until(w, 15)
    expect(damage(w)).toEqual([
      [4, 72],
      [15, 72],
    ])
    expect(w.traces.filter((t) => t.kind === 'damage').map((t) => t.caster)).toEqual([1, 2])
  })
  it('adds mixed strengths, preserves first tick and limits refresh at cap', () => {
    const w = arena(),
      defs = { burn: { ...burn, maxStacks: 2, overflow: 'ignore' as const, dotPower: 0.1 } }
    at(w, 0, skill('a', add, defs))
    at(w, 5, skill('b', { ...add, factor: 2.5 }, defs))
    at(w, 8, skill('c', add, defs))
    const b = w.enemies[0].statuses[0]
    expect(remainingDamage(b)).toBe(140)
    expect(b.expires).toBe(65)
    until(w, 80)
    expect(damage(w)).toEqual([
      [15, 35],
      [30, 35],
      [45, 35],
      [60, 35],
    ])
  })
  it('supports automatic full activation once per threshold and simultaneous refill after consumption', () => {
    const w = arena(),
      defs = { burn: { ...burn, maxStacks: 2, fullPower: 0.5 } }
    for (const t of [0, 2, 4]) at(w, t, skill('apply', add, defs))
    at(w, 6, skill('use', { op: 'RemoveBuff', start: 0, buff: 'burn', target: 'nearest', stacks: 1 }, defs))
    at(w, 8, skill('apply', add, defs))
    expect(damage(w)).toEqual([
      [2, 50],
      [8, 50],
    ])
    const v = arena()
    at(v, 0, skill('apply', { ...add, stacks: 2 }, { burn: { ...defs.burn, consumeOnFull: true } }))
    expect(v.enemies[0].statuses).toHaveLength(0)
    expect(damage(v)).toEqual([[0, 50]])
  })
  it('supports duration extension independently from adding layers', () => {
    const w = arena(),
      defs = { burn: { ...burn, refresh: 'extend' as const, maxStacks: 1 } }
    at(w, 0, skill('a', add, defs))
    at(w, 5, skill('b', add, defs))
    expect(w.enemies[0].statuses[0]).toMatchObject({ stacks: 1, expires: 120, nextTick: 15 })
    expect(remainingDamage(w.enemies[0].statuses[0])).toBe(126)
  })
})
describe('提前结算与消耗', () => {
  it.each([
    [40, 36],
    [41, 36],
    [47, 18],
    [77, 0],
  ])('at world frame %i settles exactly %i pending damage', (time, left) => {
    const w = arena()
    at(w, 0, sample('ember_dash'))
    // World processes the natural finish at F40. Only the F40 case needs an early cancel.
    if (time === 40) {
      until(w, 39)
      w.interrupt()
    }
    at(w, time, skill('c', settle))
    at(w, time + 3, skill('c', settle))
    until(w, 120)
    expect(w.traces.filter((t) => t.kind === 'settle').map((t) => t.amount)).toEqual(left ? [left] : [])
    expect(w.stats.damage).toBe(240)
    expect(w.enemies[0].statuses).toHaveLength(0)
  })
  it('preserves separate expiry, cadence and potency on an early partial settlement', () => {
    const w = arena(),
      defs = { burn: { ...burn, refresh: 'independent' as const, timing: 'perLayer' as const } }
    at(w, 0, skill('a', add, defs))
    at(w, 5, skill('b', { ...add, factor: 2 }, defs))
    expect(remainingDamage(w.enemies[0].statuses[0])).toBe(162)
    at(w, 22, skill('c', { ...settle, stacks: 1, factor: 1.5 }, defs))
    expect(w.enemies[0].statuses[0]).toMatchObject({ stacks: 1, expires: 65, nextTick: 35 })
    expect(remainingDamage(w.enemies[0].statuses[0])).toBe(72)
    until(w, 70)
    expect(damage(w)).toEqual([
      [15, 18],
      [20, 36],
      [22, 54],
      [35, 36],
      [50, 36],
    ])
    expect(w.traces.filter((t) => t.kind === 'expire')).toHaveLength(1)
  })
  it('computes remaining from the real next frame when independent layers share a clock', () => {
    const w = arena(),
      defs = { burn: { ...burn, refresh: 'independent' as const } }
    at(w, 0, skill('a', add, defs))
    at(w, 5, skill('b', add, defs))
    expect(remainingDamage(w.enemies[0].statuses[0])).toBe(126)
    at(w, 15, skill('c', settle, defs))
    expect(damage(w)).toEqual([
      [15, 36],
      [15, 90],
    ])
  })
  it('reserves all selected conditions before nested same-frame settlement and absorbs the total once', () => {
    const w = arena()
    at(w, 0, skill('a', add, dots))
    at(w, 2, skill('b', { ...add, buff: 'poison' }, dots))
    at(
      w,
      4,
      skill(
        'shield',
        { ...add, buff: 'guard' },
        { guard: { name: '盾', kind: 'shield', duration: 60, value: 20 } },
      ),
    )
    const s = skill('c', { op: 'SettleBuff', start: 0, tag: 'dot', target: 'nearest' }, dots)
    s.steps.again = { op: 'SettleBuff', on: 'action.applied', tag: 'dot' }
    at(w, 6, s)
    until(w, 80)
    expect(damage(w)).toEqual([[6, 64]])
    expect(w.traces.filter((t) => t.kind === 'settle').map((t) => [t.amount, t.consumed])).toEqual([[84, 2]])
    expect(w.traces.filter((t) => t.kind === 'shield').map((t) => t.amount)).toEqual([20])
    expect(w.enemies[0].statuses).toHaveLength(0)
  })
  it('does not consume the effect through invulnerability or apply defense twice', () => {
    const w = new World({ targets: 1, defense: 100 })
    at(w, 0, skill('a'))
    at(
      w,
      2,
      skill('invul', { ...add, buff: 'ward' }, { ward: { name: '无敌', kind: 'invulnerable', duration: 5 } }),
    )
    at(w, 4, skill('c', settle))
    expect(w.enemies[0].statuses).toHaveLength(2)
    at(w, 7, skill('c', settle))
    expect(damage(w)).toEqual([[7, 27]])
  })
})
