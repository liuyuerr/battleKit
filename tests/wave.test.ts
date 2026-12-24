import { describe, it, expect } from 'vitest'
import {
  World,
  compile,
  validate,
  makePlan,
  loadPlan,
  type Projectile,
  type Skill,
  type BattleRules,
} from '../packages/runtime'
import { sweepWave, waveRadius, waveInbound } from '../packages/runtime/wave'
import { buffLibrary } from '../content'

const base: Projectile = {
  name: '涟漪',
  motion: 'wave',
  waveEnd: 6,
  waveStart: 0,
  radius: 0.09,
  lifetime: 12,
  waveMode: 'return',
  followCenter: false,
}
function skill(p: Partial<Projectile> = {}): Skill {
  return {
    version: 1,
    id: 'ring',
    name: '涟漪',
    icon: 'lightning_storm',
    duration: 3,
    element: 'lightning',
    projectiles: { field: { ...base, ...p } },
    buffs: { slow: buffLibrary.slow },
    steps: {
      fire: { op: 'SpawnProjectile', start: 0, projectile: 'field' },
      shock: { op: 'HitEvent', on: 'fire.hit', power: 0.5, edgePower: 1 },
      chill: { op: 'AddBuff', on: 'shock.applied', buff: 'slow', nearMoveScale: 0.25 },
    },
  }
}
function run(points: number[], part: Partial<Projectile> = {}, rules: BattleRules = {}) {
  const w = new World({ targets: points.length, trace: true, inspectCollisions: true, rules })
  w.hero.x = w.hero.z = 0
  w.enemies.forEach((a, i) => {
    a.x = points[i]
    a.z = 0
  })
  w.cast(compile(skill(part)))
  return w
}
const advance = (w: World, n = 12) => {
  for (let i = 0; i < n; i++) w.step()
  return w
}
describe('expanding and contracting wave projectile', () => {
  it('samples at tick boundaries with an exact turnaround even on odd lifetimes', () => {
    const p = compile(skill({ lifetime: 9, turnFrame: 3 })).projectiles.field
    expect([0, 1, 2, 3, 4, 8, 9].map((f) => waveRadius(p, f))).toEqual([0, 2, 4, 6, 5, 1, 0])
    expect([3, 4].map((t) => waveInbound(p, t))).toEqual([false, true])
  })
  it('does not behave like a filled disk and its continuous test catches fast crossings', () => {
    expect(sweepWave(0, 0, 0, 0, 4, 5, 0.1)).toBe(Infinity)
    expect(sweepWave(2, 0, 0, 0, 0, 5, 0.5)).toBeCloseTo(0.3)
    expect(sweepWave(2, 0, 0, 0, 5, 0, 0.5)).toBeCloseTo(0.5)
    expect(sweepWave(-6, 0, 12, 0, 3, 3, 0.1)).toBeCloseTo(2.9 / 12)
    expect(sweepWave(0, 0, 5, 0, 4, 5, 0)).toBeCloseTo(1)
    expect(sweepWave(4, 0, 1, 0, 3, 4, 0.1)).toBe(Infinity)
  })
  it('sweeps only the band, hits once per direction and scales damage and slow by distance', () => {
    const observed: number[] = []
    const w = run(
      [1.5, 4.5, 6, 7],
      {},
      {
        hit: (e, next) => {
          observed.push(e.rangeRatio!)
          return next(e)
        },
      },
    )
    advance(w, 6)
    expect(w.stats.hits).toBe(3)
    expect(w.enemies.map((e) => e.hp)).toEqual([925, 875, 850, 1000])
    expect(w.walkSpeed(w.enemies[0]) / 0.069).toBeCloseTo(0.825)
    expect(w.walkSpeed(w.enemies[2]) / 0.069).toBeCloseTo(0.6)
    advance(w, 6)
    expect(w.stats.hits).toBe(6)
    expect(w.enemies.map((e) => e.hp)).toEqual([850, 750, 700, 1000])
    expect(observed).toEqual([0.25, 0.75, 1, 1, 0.75, 0.25])
    expect(w.bullets).toHaveLength(0)
    expect(w.inspection?.travelled[0]?.wave?.radius).toBe(0)
  })
  it('permits outward-only and inward-only casts and honours a hollow center', () => {
    for (const waveMode of ['in', 'out'] as const) {
      const w = advance(run([0, 3, 5.9, 7], { waveMode, waveStart: 2, lifetime: 1 }), 1)
      expect(w.stats.hits).toBe(2)
      expect(w.enemies[0].hp).toBe(1000)
      expect(w.traces.filter((t) => t.kind === 'hit').map((t) => t.target)).toEqual(
        waveMode === 'out' ? [101, 102] : [102, 101],
      )
    }
  })
  it('can follow the source with a fixed offset or stay at the spawn point', () => {
    for (const followCenter of [true, false]) {
      const w = run([6], { followCenter })
      w.step()
      w.hero.x = 1
      w.hero.z = -1
      w.step()
      expect([w.bullets[0].x, w.bullets[0].z]).toEqual(followCenter ? [1, -1] : [0, 0])
    }
  })
  it('does not miss moving targets, retest overlapping bodies, or hit the same unit on each tick', () => {
    const w = run([7], { lifetime: 30 })
    advance(w, 5)
    w.enemies[0].x = -7
    w.step()
    expect(w.stats.hits).toBe(1)
    w.enemies[0].x = 3
    advance(w, 24)
    expect(w.stats.hits).toBe(2)
  })
  it('honours contact switches, host filtering, cancellation and the timeline', () => {
    expect(advance(run([2], { contact: false })).stats.hits).toBe(0)
    expect(advance(run([2, 2], {}, { target: (t) => t.id === 101 })).stats.hits).toBe(2)
    const w = run([5], { onInterrupt: 'destroy' })
    w.step()
    w.interrupt()
    advance(w)
    expect(w.stats.hits).toBe(0)
    const kept = run([5], { timeline: { peak: { start: 5 } } })
    kept.step()
    kept.interrupt()
    advance(kept)
    expect(kept.stats.hits).toBe(2)
    expect(kept.traces.some((t) => t.note === 'fire.peak' && t.t === 5)).toBe(true)
  })
  it('validates a positive span, valid turns and preserves fields in a serialised plan', () => {
    for (const bad of [{ waveStart: 6 }, { lifetime: 1 }, { turnFrame: 12 }, { waveEnd: 0 }])
      expect(() => validate(skill(bad))).toThrow()
    const v = skill({ waveMode: 'return', turnFrame: 5 })
    const plan = makePlan(compile(v))
    const p = loadPlan(
      JSON.parse(JSON.stringify(plan)),
      plan.ops.map((s) => s.op),
    )
    expect(p.projectiles.field).toMatchObject({ waveEnd: 6, turnFrame: 5 })
  })
})
