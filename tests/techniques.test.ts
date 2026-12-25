import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import kits from '../content/jobs.json'
import {
  compile,
  diagnose,
  JOBS,
  Preview,
  rulesForTraining,
  touches,
  type Skill,
  type Volume,
} from '../packages/runtime'
import { compareLesson, experiment, lessons, parameter } from '../apps/editor/lessons'
import { dependencies, makeStep, pasteSteps, rename } from '../apps/editor/doc'
import { renamePoint } from '../apps/editor/commands'
import { hasFollowPress } from '../apps/skill-input'

const sample = (id: string) => structuredClone(skills.find((s) => s.id === id)!)
const fixture = (steps: Skill['steps']): Skill => ({
  version: 1,
  id: 'laboratory',
  name: '验证',
  duration: 70,
  element: 'ice',
  icon: 'counter',
  steps,
})

describe('assembly examples', () => {
  it('marks manual continuations, excluding automatic hits, holds, dodge shortcuts and disabled windows', () => {
    expect(
      skills
        .filter(hasFollowPress)
        .map((s) => s.id)
        .sort(),
    ).toEqual(['shadow_pass', 'spiral_shot', 'sun_arrow', 'triple_slash'])
    const pass = sample('shadow_pass')
    pass.steps.follow.disabled = true
    expect(hasFollowPress(pass)).toBe(false)
  })

  it('crosses and turns on a single press and only stabs back on a second press', () => {
    const once = new Preview(sample('shadow_pass'), { autoInput: false }).seek(28).world
    expect(once.hero.x).toBeGreaterThan(once.enemies[0].x)
    expect(once.hero.facing).toBe(-1)
    expect(once.stats.hits).toBe(1)
    const twice = new Preview(sample('shadow_pass')).seek(28).world
    expect(twice.traces.filter((t) => t.kind === 'hit').map((t) => t.target)).toEqual([
      twice.enemies[0].id,
      twice.enemies[0].id,
    ])
  })

  it('keeps aerial cuts on the advancing assassin and the ice fan at the original mirror', () => {
    const wheel = new Preview(sample('night_rush'), { targets: 1, autoInput: false })
    const start = wheel.world.hero.x
    const w = wheel.seek(41).world
    expect(w.hero.x).toBeGreaterThan(start)
    expect(w.traces.filter((t) => t.kind === 'hit' && t.step === 'shadow').map((t) => t.t)).toEqual([
      15, 24, 32,
    ])
    expect(w.enemies[0].statuses.some((s) => s.id === 'bleed')).toBe(false)
    wheel.step()
    expect(w.enemies[0].statuses.some((s) => s.id === 'bleed')).toBe(true)

    const mirror = new Preview(sample('frost_step'), { targets: 1, autoInput: false })
    const origin = mirror.world.hero.x
    const ice = mirror.seek(18).world
    expect(ice.hero.x).toBeCloseTo(origin - 2.85)
    expect(ice.hero.statuses.some((s) => s.id === 'protection')).toBe(true)
    expect(ice.enemies[0].has('freeze')).toBe(true)
    // Out of reach of the retreating mage, still inside the original fan.
    ice.enemies[0].x = origin + 3.5
    mirror.seek(36)
    expect(ice.traces.some((t) => t.kind === 'hit' && t.step === 'land')).toBe(true)
  })

  it('protects the piercing volley until the transition to recovery, including the release tick', () => {
    const shot = sample('firing_line')
    const held = new Preview(shot, { incomingAt: 66 }).seek(66).world
    expect(held.hero.hp).toBeLessThan(held.hero.maxHp)
    expect(held.hero.cast?.active).toBe(true)
    shot.demo!.inputs![0].endExclusive = 66
    const release = new Preview(shot, { incomingAt: 66 }).seek(66).world
    expect(release.hero.cast?.active).toBe(true)
    expect(release.hero.cast?.spans.some((s) => s.step.op === 'ArmorWindow')).toBe(false)
    const recover = new Preview(shot, { incomingAt: 67 }).seek(67).world
    expect(recover.hero.cast?.frame).toBe(128)
    expect(recover.hero.cast?.endReason).toBe('hit')
  })

  it('puts two ultimates at the end of each starting deck and reserves autonomous shooting for the bow', () => {
    for (const job of JOBS) {
      const deck = kits[job].ids.map(sample)
      expect(deck.slice(0, 10).every((s) => !s.ultimate)).toBe(true)
      expect(deck.slice(10).filter((s) => s.ultimate)).toHaveLength(2)
    }
    const ids = (pred: (s: Skill) => boolean) =>
      skills
        .filter(pred)
        .map((s) => s.id)
        .sort()
    expect(ids((s) => s.castMode === 'charge')).toEqual(['full_draw', 'heavy_strike'])
    expect(ids((s) => s.castMode === 'channel')).toEqual([
      'aegis_cut',
      'astral_gate',
      'firing_line',
      'sword_echo',
    ])
    expect(ids((s) => Object.values(s.steps).some((t) => t.op === 'Summon'))).toEqual(['gale_quiver'])
  })

  it.each(skills)('$id explains enabled, navigable steps and one playable, measurable parameter', (skill) => {
    const plan = lessons[skill.id]
    expect(plan.path).toContain(plan.step)
    for (const id of plan.path) {
      expect(skill.steps[id], id).toBeDefined()
      expect(skill.steps[id].disabled, id).toBeFalsy()
    }
    expect(parameter(skill, plan)).not.toContain('undefined')
    const source = structuredClone(skill)
    const variant = structuredClone(skill)
    experiment(variant, plan)
    expect(diagnose(variant)).toEqual([])
    expect(compareLesson(skill, plan).length).toBeGreaterThan(0)
    expect(skill).toEqual(source)
  })
})

describe('new composition primitives', () => {
  it('projects onto the finite segment, includes target radius, and handles coincident endpoints', () => {
    const v: Volume = {
      id: 'edge',
      shape: 'segment',
      x: 0,
      z: 0,
      end: { x: 3, z: 4 },
      radius: 0.25,
      facing: -1,
      width: 0,
      depth: 0,
      angle: 0,
    }
    expect(touches(v, { x: 1.9, z: 1.7 }, 0.25)).toBe(true)
    expect(touches(v, { x: 1.91, z: 1.7 }, 0.25)).toBe(false)
    expect(touches(v, { x: 3.3, z: 4.4 }, 0.25)).toBe(true)
    expect(touches(v, { x: 3.6, z: 4.8 }, 0.25)).toBe(false)
    expect(touches(v, { x: -0.6, z: -0.8 }, 0.25)).toBe(false)
    v.end = { x: 0, z: 0 }
    expect(touches(v, { x: 0.4, z: 0 }, 0.15)).toBe(true)
    expect(touches({ ...v, end: undefined }, { x: 0, z: 0 }, 1)).toBe(false)
  })

  it('takes the next target before raising each, including a nested read, then returns to the recorded point', () => {
    const s = fixture({
      home: { op: 'CapturePoint', anchor: 'self', start: 0, slot: 'home' },
      order: {
        op: 'FindTarget',
        start: 1,
        list: 'foes',
        shape: 'circle',
        radius: 10,
        maxTargets: 2,
        sort: 'nearest',
      },
      first: { op: 'TargetOperation', start: 2, list: 'foes', consumeTargets: true, maxTargets: 1 },
      next: { op: 'TargetOperation', on: 'first.each', list: 'foes', consumeTargets: true, maxTargets: 1 },
      blink: { op: 'Teleport', on: 'next.each', anchor: 'hit', distance: -0.4 },
      rest: { op: 'TargetOperation', start: 3, list: 'foes' },
      back: { op: 'Teleport', start: 5, anchor: 'point', point: 'home', distance: 0 },
    })
    const p = new Preview(s, { targets: 3, distance: 2 })
    const { hero } = p.world
    const x = hero.x,
      z = hero.z
    p.seek(4)
    const { traces } = p.world
    expect(traces.filter((t) => t.kind === 'targets').map((t) => t.targets)).toEqual([
      [100, 101],
      [100, 101],
      [101],
      [],
    ])
    const enemy = p.world.getActor(101)!
    expect(hero.x).toBeCloseTo(enemy.x - 0.4)
    expect(hero.z).toBeCloseTo(enemy.z)
    p.step()
    expect(hero).toMatchObject({ x, z })
  })

  it('ends only the last surviving shot once and exposes expiry before ended, then empty', () => {
    const s = fixture({
      fan: { op: 'SpawnProjectile', start: 0, projectile: 'orb', count: 2, spread: 30 },
      end: { op: 'EndProjectile', launcher: 'fan', start: 1, repeat: 3, every: 1 },
      expire: { op: 'EmitSignal', on: 'fan.expire', signal: 'expire' },
      ack: { op: 'EmitSignal', on: 'end.ended', signal: 'ended' },
      none: { op: 'EmitSignal', on: 'end.empty', signal: 'empty' },
    })
    s.projectiles = { orb: { name: '测试球', motion: 'line', speed: 2, lifetime: 30, contact: false } }
    const p = new Preview(s).seek(0)
    const [oldest, latest] = p.world.bullets
    expect(p.seek(1).world.bullets).toEqual([oldest])
    expect(latest.removed).toBe(true)
    const w = p.seek(50).world
    expect(w.traces.filter((t) => t.kind === 'signal').map((t) => t.step)).toEqual([
      'expire',
      'ack',
      'expire',
      'ack',
      'none',
    ])
    expect(w.traces.filter((t) => t.kind === 'projectileEnd').map((t) => t.reason)).toEqual([
      'detonate',
      'detonate',
    ])
    expect(w.activeProjectiles).toBe(0)
    s.steps.loop = { op: 'EndProjectile', on: 'fan.expire', launcher: 'fan' }
    expect(() => compile(s)).toThrow(/循环触发/)
  })

  it('isolates remote endings between overlapping casts and destroys a cancelled gate silently', () => {
    const s = sample('spiral_shot')
    const p = new Preview(s, { autoInput: false }).seek(17)
    const shot = p.world.bullets[0]
    const run = p.world.cast(p.program, p.world.hero, true)!
    expect(run).toBeDefined()
    p.drill = { autoInput: false, keys: { 48: ['attack'] } }
    p.seek(50)
    expect(p.world.bullets).toHaveLength(1)
    expect(p.world.bullets[0]).toBe(shot)
    expect(p.world.traces.filter((t) => t.kind === 'projectileEnd').map((t) => t.t)).toEqual([48])
    const g = new Preview(sample('astral_gate'), { interruptAt: 30 }).seek(190).world
    expect(g.traces.find((t) => t.kind === 'projectileEnd')).toMatchObject({ step: 'open', forced: true })
    expect(g.traces.some((t) => t.step === 'blast' || t.step === 'after')).toBe(false)
    expect(g.activeProjectiles).toBe(0)
  })

  it('preserves end references and segment endpoints through editor operations', () => {
    const s = sample('spiral_shot')
    expect(dependencies(s, ['fly'])).toContain('detonate')
    rename(s, 'fly', 'fuse')
    expect(s.steps.detonate.launcher).toBe('fuse')
    const [shot, trigger] = pasteSteps(s, { fuse: s.steps.fuse, detonate: s.steps.detonate }, 8)
    expect(s.steps[trigger].launcher).toBe(shot)
    const end = makeStep(s, 'EndProjectile', 3, 'fuse.hit')
    expect(s.steps[end].launcher).toBe('fuse')
    const push = makeStep(s, 'Knockback', 3, 'fuse.hit')
    expect(s.steps[push].anchor).not.toBe('hit')
    const trap = sample('falling_knives')
    renamePoint(trap, 'right', 'east')
    for (const id of ['bridge', 'close', 'line_b', 'side_b']) expect(trap.steps[id].endPoint).toBe('east')
    expect(diagnose(trap)).toEqual([])
  })
})

describe('timing and class identity', () => {
  it('counts distinct seals for the finishing cut even if the route revisits the same enemy', () => {
    const skill = sample('phantom_dance')
    const finish = () => {
      const world = new Preview(skill).seek(180).world
      const steps = (kind: string) => world.traces.filter((e) => e.kind === kind).map((e) => e.step)
      return { damage: steps('damage'), signals: steps('signal') }
    }
    const group = finish()
    expect(group.signals).toContain('rage_mode')
    expect(group.damage.filter((id) => id === 'finish')).toHaveLength(4)
    experiment(skill, lessons.phantom_dance)
    const duel = finish()
    expect(duel.damage).toEqual(['cuts', 'cuts', 'cuts', 'cuts', 'duel'])
    expect(duel.signals).toContain('duel_mode')
    expect(duel.signals).not.toContain('rage_mode')
  })

  it('checks the footprint until a late entrant trips the larger snare exactly once', () => {
    const drill = new Preview(sample('thorn_trap'), { targets: 1 }).seek(1)
    const enemy = drill.world.getActor(100)!
    const initial = enemy.x
    enemy.x = initial + 4
    drill.seek(80)
    expect(drill.world.stats.damage).toBe(0)
    enemy.x = initial
    const w = drill.seek(180).world
    expect(w.traces.filter((t) => t.step === 'tick' && t.kind === 'damage')).toHaveLength(1)
    expect(w.traces.find((t) => t.kind === 'projectileEnd' && t.step === 'trap')?.reason).toBe('detonate')
    const empty = drill.seek(1)
    empty.world.getActor(100)!.x = initial + 4
    expect(empty.seek(180).world.stats.damage).toBe(0)
    expect(empty.world.activeProjectiles).toBe(0)
  })

  it('replaces an immune pull with a second slash', () => {
    const hook = sample('hook_blade')
    const normal = new Preview(hook).seek(120).world
    const immune = new Preview(hook, { rules: rulesForTraining({ armor: true, multiplier: 1 }) }).seek(
      120,
    ).world
    expect(normal.traces.some((t) => t.step === 'break')).toBe(false)
    expect(immune.traces.filter((t) => t.kind === 'damage').map((t) => t.step)).toEqual(['hit', 'break'])
    expect(normal.getActor(100)!.x).toBeLessThan(immune.getActor(100)!.x)
  })
})
