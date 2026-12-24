import { describe, it, expect } from 'vitest'
import { skills, buffLibrary } from '../content'
import { Preview, compile, World } from '../packages/runtime'
import { statusLabel } from '../packages/renderer/statusFx'
import { trialBuff } from '../apps/editor/rehearse'

const demo = (id: string) => skills.find((s) => s.id === id)!
const mist = demo('poison_mist')
const mark = demo('ignition')
const fire = demo('detonate')

describe('the thrown mist and its independent poison layers', () => {
  it.each([1, -1] as const)(
    'flies from the hand toward facing %i, then stays at the original landing point',
    (face) => {
      const p = new Preview(mist, {
        targets: 2,
        face,
        positions: [
          { id: 1, x: 0, z: -1 },
          { id: 100, x: face * 1, z: -1 },
          { id: 101, x: face * 6.5, z: -1 },
        ],
      })
      const w = p.seek(18).world
      expect(w.bullets[0].path?.from).toMatchObject({ x: face * 0.56, y: 1.03, z: -1 })
      expect(w.bullets[0].path?.to).toEqual({ x: face * 3.2, z: -1 })
      expect(w.canCancel(w.hero, 'move')).toBe(true)
      expect(w.canCancel(w.hero, 'skill')).toBe(true)
      w.walk(-face, 1)
      expect(w.hero.cast?.active).toBeFalsy()
      const [left, entered] = w.enemies
      left.z = 3
      entered.x = face * 3.2
      p.seek(30)
      expect(w.bullets[0].y).toBeGreaterThan(1.4)
      expect(w.stats.hits).toBe(0)
      p.seek(41)
      expect(w.bullets).toHaveLength(1)
      expect(w.bullets[0]).toMatchObject({ x: face * 3.2, z: -1, step: { id: 'fog' } })
      expect(entered.statuses).toHaveLength(0)
      p.seek(42)
      expect(left.statuses).toHaveLength(0)
      expect(entered.statuses.map((s) => s.id)).toEqual(['poison'])
      expect(w.walkSpeed(entered)).toBe(w.walkSpeed(left))
      entered.z = 3
      p.seek(57)
      expect(w.bullets[0]).toMatchObject({ x: face * 3.2, z: -1 })
      expect(entered.hp).toBe(990)
      expect(entered.statuses[0].stacks).toBe(1)
      entered.z = -1
      p.seek(72)
      expect(entered.statuses[0].stacks).toBe(2)
      p.seek(210)
      expect(w.stats).toMatchObject({ hits: 4, damage: 200, projectiles: 2, warnings: 0 })
      expect(w.pending).toBe(false)
    },
  )
  it('keeps a fixed XZ footprint even when the caster and every target move', () => {
    const p = new Preview(mist, {
      targets: 1,
      positions: [
        { id: 1, x: 0, z: 1 },
        { id: 100, x: 10, z: 1 },
      ],
    })
    const w = p.seek(20).world
    w.hero.x = 2
    w.hero.z = -1
    const e = w.enemies[0]
    e.x = 3.2
    e.z = 1 + 2.5 + e.radius + 0.02
    p.seek(42)
    expect(e.statuses).toHaveLength(0)
    e.z -= 0.04
    p.seek(57)
    expect(e.statuses[0].stacks).toBe(1)
    e.z += 0.04
    p.seek(210)
    expect(w.stats).toMatchObject({ hits: 1, damage: 50 })
  })
  it('aligns all five doses with the default poison cadence, including expiry before tick', () => {
    const p = new Preview(mist, { targets: 1 })
    const w = p.seek(117).world
    const e = w.enemies[0]
    expect(e.statuses).toHaveLength(1)
    expect(statusLabel(e.statuses[0])).toBe('中毒 ×5')
    expect(e.statuses[0].parts?.map((part) => part.expires)).toEqual([132, 147, 162, 177, 192])
    expect(e.hurtAt).toBeLessThan(0)
    p.seek(192)
    expect(w.traces.filter((t) => t.kind === 'damage').map((t) => t.amount)).toEqual([
      10, 20, 30, 40, 50, 40, 30, 20, 10,
    ])
    expect(w.traces.some((t) => t.buff === 'slow')).toBe(false)
    expect(w.pending).toBe(false)
    expect(e.statuses).toHaveLength(0)
  })
  it('reports the current count separately from the due count for overlapping casts', () => {
    const result = trialBuff(mist, { targets: 1 }, compile(mist), 'poison')
    expect(result.casts).toEqual([0, 126, 252])
    expect(result.truncated).toBe(false)
    const events = result.targets.get(100)!
    expect(events).toContainEqual({ kind: 'expire', tick: 132, stacks: 4 })
    expect(events).toContainEqual({ kind: 'tick', tick: 177, stacks: 2, due: 1, damage: 10 })
    expect(events.filter((r) => r.kind === 'tick').reduce((sum, r) => sum + (r.damage ?? 0), 0)).toBe(750)
    expect(events.at(-1)).toMatchObject({ kind: 'expire', stacks: 0 })
  })
})

describe('fire samples', () => {
  it.each([1, 4])('emits exactly one burst on the caster with %i targets, even on a miss', (targets) => {
    for (const distance of [1.9, 12]) {
      const p = new Preview(fire, { targets, distance }).seek(8)
      const w = p.world
      const atCaster = w.effects.filter((e) => e.cue === 'burst' && e.x === w.hero.x && e.z === w.hero.z)
      expect(atCaster).toHaveLength(1)
      expect(atCaster[0]).toMatchObject({ t: 8, element: 'fire', source: w.hero.id })
      expect(w.traces.filter((t) => t.kind === 'cue' && t.step === 'burst')).toHaveLength(w.stats.hits)
      expect(w.stats.damage).toBe(w.stats.hits * 100)
      expect(w.hero.hp).toBe(w.hero.maxHp)
      expect(w.stats.hits === 0).toBe(distance === 12)
    }
  })
  it('keeps the flash after moving and suppresses it when windup is interrupted', () => {
    const w = new Preview(fire, { targets: 1, interruptAt: 7 }).seek(23).world
    expect(w.traces.some((t) => t.kind === 'cue' && t.t >= 8)).toBe(false)
    const p = new Preview(fire, { targets: 1 }).seek(8)
    const hero = p.world.hero,
      start = hero.x
    p.world.walk(-1, 0)
    p.step()
    expect(hero.x).toBeLessThan(start)
    expect(p.world.effects.filter((e) => e.cue === 'burst' && e.x === start)).toHaveLength(1)
  })
  it('indicates progress only on a threshold mark and clears it on the same tick as the explosion', () => {
    expect(Object.hasOwn(buffLibrary, 'ember')).toBe(false)
    const p = new Preview(mark, { targets: 1 })
    const w = p.seek(34).world,
      e = w.enemies[0]
    expect(statusLabel(e.statuses[0])).toBe('烬印 2/3')
    p.seek(51)
    expect(e.statuses[0].stacks).toBe(2)
    p.step()
    expect(e.statuses).toHaveLength(0)
    expect(w.traces.filter((t) => t.kind === 'damage' && t.step === 'explode').map((t) => t.amount)).toEqual([
      195,
    ])
  })
  it('does not let detonate consume the private mark or add damage from its stacks', () => {
    const w = new World({ targets: 1, distance: 2 })
    w.cast(compile(mark))
    while (w.time < 34) w.step()
    w.walk(-1, 0)
    expect(w.cast(compile(fire))).toBeTruthy()
    while (w.time < 90) w.step()
    expect(w.traces.filter((t) => t.kind === 'damage' && t.step === 'strike').map((t) => t.amount)).toEqual([
      100,
    ])
    expect(w.traces.some((t) => t.kind === 'settle' || t.step === 'explode')).toBe(false)
    expect(w.traces.find((t) => t.kind === 'expire' && t.buff === 'ember')?.t).toBe(73)
  })
})
