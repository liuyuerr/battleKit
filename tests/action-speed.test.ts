import { describe, expect, it } from 'vitest'
import { compile, loadPlan, makePlan, Preview, type Skill } from '../packages/runtime'
import { rehearse } from '../apps/editor/rehearse'

function example(steps: Skill['steps'], duration = 10): Skill {
  return {
    version: 1,
    id: 'clock',
    name: '动作倍率',
    element: 'wind',
    icon: 'counter',
    job: 'assassin',
    duration,
    steps,
    demo: { targets: 1, distance: 1.2 },
  }
}

describe('per-cast action speed', () => {
  it('retimes poses, movement, cancel and each contact, with a seek address for every crossed F', () => {
    const skill = example({
      slow: { op: 'ActionSpeed', start: 0, endExclusive: 2, rate: 0.5 },
      fast: { op: 'ActionSpeed', start: 2, endExclusive: 6, rate: 2 },
      pose: { op: 'Pose', start: 0, endExclusive: 7, pose: 'thrust' },
      step: { op: 'Move', start: 2, endExclusive: 6, distance: 1, curve: 'linear' },
      test: { op: 'HitWindow', start: 2, endExclusive: 6, shape: 'circle', radius: 2, rehit: 1 },
      hit: { op: 'HitEvent', on: 'test.hit', power: 0.2 },
      free: { op: 'AddCancelPoint', start: 5 },
    })
    const p = new Preview(skill)
    const start = p.world.hero.x
    expect(p.seek(1).world.hero.progress).toBeCloseTo(0.5 / 6)
    expect(p.seek(4).world.stats.hits).toBe(1)
    expect(p.world.hero.cast?.cancelPoint).toBeUndefined()
    expect(p.seek(5).world.hero.cast?.frame).toBe(4)
    expect(p.world.stats.hits).toBe(3)
    expect(p.seek(6).world.hero.cast?.cancelPoint?.id).toBe('free')
    expect(p.world.hero.x - start).toBeCloseTo(1)
    expect(p.world.stats.damage).toBe(80)
    expect(p.world.hero.cast?.rate).toBe(1)
    expect(p.seek(2).world.hero.cast?.frame).toBe(1)
    expect(p.seek(6).world.stats.damage).toBe(80)
    const run = rehearse(skill, {}, compile(skill))
    expect([...run.frames]).toEqual([0, 2, 4, 5, 5, 6, 6, 7, 8, 9])
    expect(run.triggers.get('hit')?.map((p) => [p.column, p.worldFrame])).toEqual([
      [2, 4],
      [3, 5],
      [4, 5],
      [5, 6],
    ])
    expect(run.results.filter((row) => row.track === '生命变化').map((row) => row.start)).toEqual([
      2, 3, 4, 5,
    ])
    expect(run.clock.heldWorld(1)).toBe(1)
    expect(run.clock.holdAt(1)).toBeUndefined()
    expect(run.finishedAt).toBe(10)
  })
  it('keeps the last frame reachable when a fast tick also finishes the cast', () => {
    const s = example({ fast: { op: 'ActionSpeed', start: 0, endExclusive: 4, rate: 4 } }, 4)
    const run = rehearse(s, {}, compile(s))
    expect([...run.frames]).toEqual([0, 1, 1, 1])
    expect(run.finishedAt).toBe(1)
    expect(run.length).toBe(2)
  })
  it('makes progress at fractional boundaries and restores the underlying multiplier', () => {
    const s = example({
      base: { op: 'ActionSpeed', start: 0, endExclusive: 8, rate: 1.5 },
      accent: { op: 'ActionSpeed', start: 2, endExclusive: 3, rate: 0.5 },
    })
    const p = new Preview(s)
    expect(p.seek(1).world.hero.cast?.phase).toBeCloseTo(0.5)
    expect(p.seek(2).world.hero.cast?.phase).toBeCloseTo(1 / 3)
    expect(p.world.hero.cast?.rate).toBe(0.5)
    expect(p.seek(4).world.hero.cast?.rate).toBe(1.5)
    expect(p.world.hero.cast?.frame).toBe(4)
    expect(p.seek(7).world.hero.cast?.rate).toBe(1)
    expect(p.world.hero.cast?.frame).toBe(8)
  })
  it('halts a fast sweep exactly at impact, counts frozen world ticks and resumes the slow pose', () => {
    const s = example({
      fast: { op: 'ActionSpeed', start: 0, endExclusive: 7, rate: 4 },
      slow: { op: 'ActionSpeed', start: 2, endExclusive: 3, rate: 0.5 },
      freeze: { op: 'HitStop', start: 2, ticks: 2 },
      after: { op: 'SetVariable', variable: 'after', start: 3 },
    })
    const run = rehearse(s, {}, compile(s))
    expect([...run.frames.slice(0, 7)]).toEqual([0, 1, 1, 5, 6, 6, 6])
    expect(run.clock.holdAt(2)).toMatchObject({ action: 2, ticks: 2 })
    expect(run.clock.holdAt(4)).toBeUndefined()
    expect(run.clock.holds.slice(0, 2)).toMatchObject([
      { action: 2, world: 1, ticks: 2, slow: false },
      { action: 2, world: 3, ticks: 1, slow: true },
    ])
    for (const w of [2, 3, 4]) {
      const column = run.clock.column(2, w)
      expect(run.clock.heldWorld(column)).toBe(w)
      expect(run.clock.action(column)).toBe(2)
    }
    const p = new Preview(s)
    expect(p.seek(4).world.hero.cast?.vars.has('after')).toBe(false)
    expect(p.seek(5).world.hero.cast?.vars.get('after')).toBe(1)
  })
  it('takes a release in the middle of a slow frame and leaves the old intervals behind', () => {
    const s = example({
      slow: { op: 'ActionSpeed', start: 0, endExclusive: 7, rate: 0.25 },
      input: { op: 'InputWindow', start: 0, endExclusive: 6, input: 'attack', mode: 'release' },
      skip: { op: 'Transition', on: 'input.accept', to: 7 },
      missed: { op: 'SetVariable', variable: 'missed', start: 1 },
    })
    const p = new Preview(s, { keys: { 0: ['attack'] } })
    expect(p.seek(1).world.hero.cast?.flagged.has('input.accept')).toBe(true)
    expect(p.seek(2).world.hero.cast).toMatchObject({ frame: 7, phase: 0, rate: 1 })
    expect(p.world.hero.cast?.vars.size).toBe(0)
  })
  it('advances flying objects only once per world tick and never leaks speed after interruption', () => {
    const s = example({
      quick: { op: 'ActionSpeed', start: 0, endExclusive: 10, rate: 3 },
      launch: { op: 'SpawnProjectile', start: 1, projectile: 'orb' },
    })
    s.projectiles = { orb: { name: '灵珠', motion: 'line', speed: 6, lifetime: 30 } }
    const p = new Preview(s, { distance: 8, interruptAt: 3 })
    expect(p.seek(2).world.bullets[0].age).toBe(2)
    expect(p.world.hero.cast?.frame).toBe(6)
    expect(p.seek(3).world.hero.cast).toMatchObject({ active: false, rate: 1, phase: 0 })
  })
  it('uses version 3 only for speed-aware hosts and rejects unsafe rates in source and plans', () => {
    const s = example({ pace: { op: 'ActionSpeed', start: 0, endExclusive: 5, rate: 2 } })
    const plan = makePlan(compile(s))
    expect(plan.format).toBe(3)
    expect(loadPlan(plan, []).job).toBe('assassin')
    expect(makePlan(compile(example({}))).format).toBe(1)
    expect(() => loadPlan({ ...plan, format: 1 }, [])).toThrow()
    for (const rate of [0, 0.09, -1, 4.1, Infinity, NaN]) {
      expect(() => compile(example({ ...s.steps, pace: { ...s.steps.pace, rate } }))).toThrow()
      const altered = structuredClone(plan)
      Object.assign(altered.ops[0], { rate })
      expect(() => loadPlan(altered, [])).toThrow()
    }
  })
})
