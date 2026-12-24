import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import { HealthTrails } from '../packages/renderer/health'
import { Preview } from '../packages/runtime'

const actor = (hp: number, id = 100, maxHp = 1000) => ({ hp, id, maxHp })
const damage = (t: number, value: number, target = 100) => ({ t, value, target, cue: 'damage' as const })
describe('health bar loss segment', () => {
  it('starts at the previous actual HP for both heavy blows and small ticks', () => {
    const bar = new HealthTrails()
    const events = [damage(1, 320), damage(31, 12)]
    for (const [t, hp, edge] of [
      [1, 680, 1000],
      [4, 680, 1000],
      [13, 680, 680],
      [31, 668, 680],
      [37, 668, 676],
      [43, 668, 668],
    ]) {
      bar.sample(t, events)
      expect(bar.edge(actor(hp))).toBeCloseTo(edge)
    }
  })
  it('lets each overlapping hit decay independently without rewinding earlier hits', () => {
    const bar = new HealthTrails()
    const events = [damage(0, 90), damage(6, 30), damage(6, 15)]
    let last = 1000
    for (let t = 0; t <= 18; t++) {
      const hp = t < 6 ? 910 : 865
      bar.sample(t, events)
      const edge = bar.edge(actor(hp))
      expect(edge).toBeLessThanOrEqual(last)
      expect(edge).toBeGreaterThanOrEqual(hp)
      if (t === 6) expect(edge).toBe(970)
      if (t === 12) expect(edge).toBe(895)
      last = edge
    }
    expect(last).toBe(865)
  })
  it('separates targets, subtracts real healing and ignores shields and blocks', () => {
    const bar = new HealthTrails()
    const events = [
      damage(1, 90),
      damage(1, 20, 101),
      { t: 2, value: 30, target: 100, cue: 'healNumber' as const },
      { t: 2, value: 55, target: 101, cue: 'shieldNumber' as const },
      { t: 2, value: 85, target: 102, cue: 'blocked' as const },
    ]
    bar.sample(2, events)
    expect(bar.edge(actor(640))).toBe(700)
    expect(bar.edge(actor(80, 101, 125))).toBe(100)
    expect(bar.edge(actor(620, 102))).toBe(620)
    bar.sample(6, [...events, { t: 5, value: 100, target: 100, cue: 'healNumber' }, damage(6, 10)])
    expect(bar.edge(actor(730))).toBe(740)
    bar.sample(0, [])
    expect(bar.edge(actor(430))).toBe(430)
  })
  it('rebuilds the same bleed edge after an editor seek, a replay and a world change', () => {
    const skill = skills.find((s) => s.id === 'heavy_strike')!
    const preview = new Preview(skill, { targets: 1, autoInput: false, targetHp: 1000 })
    const bar = new HealthTrails()
    const trace = (t: number) => {
      const w = preview.seek(t).world
      bar.sample(w.time, w.effects)
      return [w.enemies[0].hp, bar.edge(w.enemies[0])]
    }
    expect(trace(76)).toEqual([894, 906])
    expect(trace(82)).toEqual([894, 902])
    expect(trace(150)).toEqual([870, 870])
    expect(trace(76)).toEqual([894, 906])
    expect(trace(76)).toEqual([894, 906])
    expect(trace(0)).toEqual([1000, 1000])
  })
  it('uses only the 25 HP lost after a 60-point shield absorbed part of an 85 damage hit', () => {
    const skill = skills.find((s) => s.id === 'sanctuary')!
    const w = new Preview(skill).seek(16).world
    const bar = new HealthTrails()
    bar.sample(w.time, w.effects)
    expect(w.hero.hp).toBe(975)
    expect(bar.edge(w.hero) - w.hero.hp).toBe(25)
    expect(w.effects.some((e) => e.cue === 'shieldNumber' && e.value === 60)).toBe(true)
  })
})
