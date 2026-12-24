import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import {
  compile,
  Preview,
  validate,
  makePlan,
  loadPlan,
  decodeSkill,
  stripEditorData,
  type Skill,
} from '../packages/runtime'
import { signals } from '../packages/compiler'
import { OPS } from '../packages/schema/model'
import { skillSchema } from '../packages/schema/json'
import { Ajv } from 'ajv'
import { moveMarker, projectileOwner } from '../apps/editor/projectileTimeline'
import { makeStep } from '../apps/editor/doc'

function sample(): Skill {
  return {
    version: 1,
    name: '独立计时',
    id: 'local_clock',
    element: 'physical',
    icon: 'fireball',
    duration: 4,
    projectiles: {
      orb: {
        name: '光球',
        motion: 'line',
        speed: 6,
        lifetime: 6,
        contact: false,
        timeline: {
          intro: { label: '起点', start: 0 },
          flash: { label: '脉冲', start: 1, every: 2, repeat: 3 },
          last: { start: 5 },
        },
      },
    },
    steps: {
      first: { op: 'SpawnProjectile', start: 0, projectile: 'orb', repeat: 2, every: 2 },
      second: { op: 'SpawnProjectile', start: 1, projectile: 'orb' },
      light: { op: 'EmitSignal', signal: 'blink', on: 'first.flash' },
      copy: { op: 'EmitSignal', signal: 'independent', on: 'second.flash' },
      done: { op: 'EmitSignal', signal: 'gone', on: 'first.expire', when: 'first.last' },
    },
  }
}

describe('local projectile actions', () => {
  it('fires per shot, including the last frame before expire, with a shared definition and no active caster', () => {
    const s = sample()
    const w = new Preview(s).seek(10).world
    const times = (name: string) =>
      w.traces.filter((t) => t.kind === 'signal' && t.note === name).map((t) => t.t)
    expect(times('blink')).toEqual([1, 3, 3, 5, 5, 7])
    expect(times('independent')).toEqual([2, 4, 6])
    expect(times('gone')).toEqual([5, 7])
    expect(times('first.intro')).toEqual([0, 2])
    const points = w.traces.filter((t) => t.note === 'first.flash')
    expect(points[1].x - points[0].x).toBeCloseTo(0.2)
    expect(points[2].x).toBeCloseTo(points[0].x)
    expect(w.pending).toBe(false)
    expect(signals(s)).toContain('second.flash')
  })
  it('round-trips source bytes, compiled plans and schema without pasting a second clock onto a skill', async () => {
    const s = sample()
    expect(new Ajv({ strict: false }).compile(skillSchema)(s)).toBe(true)
    const bytes = new TextEncoder().encode(JSON.stringify(s))
    expect(await decodeSkill(bytes)).toEqual(s)
    const lean = stripEditorData(s)
    expect(lean.projectiles!.orb.timeline!.flash).toEqual({ start: 1, every: 2, repeat: 3 })
    const plan = JSON.parse(JSON.stringify(makePlan(compile(lean))))
    expect(plan.projectiles.orb.frames['5']).toEqual(['flash', 'last'])
    expect(plan.projectiles.orb.timeline).toBeUndefined()
    const restored = loadPlan(plan, OPS)
    expect(new Preview(lean, {}, restored).seek(10).world.traces).toEqual(
      new Preview(lean).seek(10).world.traces,
    )
  })
  it('keeps legacy pulse and named timepoints independent, and stops on removal', () => {
    const s = sample()
    const orb = s.projectiles!.orb
    orb.interval = 2
    s.steps.pulse = { op: 'EmitSignal', signal: 'legacy', on: 'first.pulse' }
    const w = new Preview(s).seek(10).world
    expect(w.traces.filter((t) => t.note === 'legacy')).toHaveLength(6)
    orb.onInterrupt = 'destroy'
    const interrupted = new Preview(s, { interruptAt: 1 }).seek(9).world
    expect(interrupted.traces.some((t) => t.note === 'blink')).toBe(false)
    expect(interrupted.bullets).toHaveLength(0)
    orb.contact = true
    orb.radius = 2
    orb.pierce = 0
    const hit = new Preview(s, { distance: 0.6, targets: 1 }).seek(9).world
    expect(hit.traces.some((t) => t.note === 'blink')).toBe(false)
  })
  it('rejects reserved names, invalid times, unknown or unbounded signals and cycles', () => {
    const bad = (key: string, row: Record<string, unknown>) => {
      const s = sample()
      Object.assign(s.projectiles!.orb.timeline!, { [key]: row })
      expect(() => validate(s)).toThrow()
    }
    bad('hit', { start: 1 })
    bad('expire', { start: 1 })
    bad('x.y', { start: 1 })
    bad('late', { start: 6 })
    bad('tap', { start: 1, repeat: 2 })
    bad('late', { start: 2, repeat: 3, every: 2 })
    bad('runaway', { start: 0, every: 0, repeat: 64 })
    const s = sample()
    s.steps.first = { op: 'SpawnProjectile', on: 'second.flash', projectile: 'orb' }
    s.steps.second = { op: 'SpawnProjectile', on: 'first.last', projectile: 'orb' }
    expect(() => validate(s)).toThrow(/循环/)
    delete s.projectiles!.orb.timeline!.flash
    expect(() => validate(s)).toThrow(/不存在/)
  })
  it('renames references from all launchers, including conditions, and refuses deletion while referenced', () => {
    const s = sample()
    s.steps.light.when = '!second.flash'
    moveMarker(s, 'orb', 'flash', 'burst')
    expect(s.steps.light).toMatchObject({ when: '!second.burst', on: 'first.burst' })
    expect(s.steps.copy.on).toBe('second.burst')
    expect(() => moveMarker(s, 'orb', 'burst', 'hit')).toThrow()
    expect(() => moveMarker(s, 'orb', 'burst')).toThrow(/引用/)
    moveMarker(s, 'orb', 'intro')
    expect(s.projectiles!.orb.timeline!.intro).toBeUndefined()
    const splash = makeStep(s, 'AreaQuery', 0, 'first.burst')
    const effect = makeStep(s, 'PlayCue', 0, splash + '.hit')
    expect(s.steps[splash].anchor).toBe('hit')
    expect(projectileOwner(s, effect)).toBe('first')
    expect(projectileOwner(s, splash)).toBe('first')
    expect(projectileOwner(s, 'first')).toBeUndefined()
    expect(() => validate(s)).not.toThrow()
  })
  it('runs six strikes from the storm and preserves its hit and damage totals', () => {
    const s = skills.find((s) => s.id === 'lightning_storm')!
    const w = new Preview(s).seek(150).world
    expect(w.traces.filter((t) => t.note === 'cloud.strike').map((t) => t.t)).toEqual([
      32, 50, 68, 86, 104, 122,
    ])
    expect(w.stats).toMatchObject({ hits: 12, damage: 552 })
  })
})
