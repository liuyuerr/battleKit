import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import { compile, Preview, loadPlan, makePlan, stripEditorData, type Skill, World } from '../packages/runtime'
import { Training } from '../apps/playground/training'

const skill = (id: string) => structuredClone(skills.find((s) => s.id === id)!)
const starts = {
  ember_dash: 24,
  triple_slash: 16,
  heavy_strike: 50,
  blade_fan: 21,
  fireball: 20,
  chain_lightning: 22,
  whirlwind: null,
  poison_mist: 18,
  pulse_ring: 12,
  returning_sword: 10,
  meteor_rain: 19,
  orbit_blades: 14,
  marked_blades: 16,
  frost_nova: 23,
  ignition: 16,
  counter: 38,
  detonate: 8,
  lightning_storm: 15,
  sanctuary: 10,
  sword_basic: 12,
  wind_draw: 22,
  aegis_cut: 105,
  skyfall: 40,
  sword_echo: 130,
  knife_basic: 8,
  twin_fang: 24,
  shadow_pass: 16,
  veil_step: 38,
  hook_blade: 34,
  last_light: 28,
  venom_edge: 26,
  venom_burst: 32,
  shade_mark: 23,
  night_rush: 50,
  falling_knives: 79,
  phantom_dance: 105,
  bow_basic: 13,
  split_shot: 16,
  full_draw: 47,
  vault_shot: 24,
  pinning_arrow: 19,
  echo_arrow: 16,
  hawk_eye: 20,
  firing_line: 131,
  thorn_trap: 17,
  star_rain: 49,
  spiral_shot: 20,
  gale_quiver: 20,
  sun_arrow: 68,
  staff_basic: 15,
  frost_step: 42,
  star_familiar: 79,
  astral_gate: 117,
}
const followup = compile({
  version: 1,
  id: 'other',
  name: '接招',
  duration: 3,
  icon: 'ember_dash',
  element: 'wind',
  steps: {},
})
describe('template cancel contract', () => {
  it('covers the entire book', () =>
    expect(skills.map((s) => s.id).sort()).toEqual(Object.keys(starts).sort()))
  for (const [id, frame] of Object.entries(starts)) {
    it(id + ' releases movement and follow-up after contact', () => {
      const s = skill(id)
      const drill = new Preview(s, { autoInput: false })
      const w = drill.world
      for (let t = 0; t < s.duration; t++) {
        drill.step()
        if (w.canCancel(w.hero, 'move')) break
        expect(w.canCancel(w.hero, 'skill', followup)).toBe(id === 'triple_slash' && t >= 12)
      }
      if (frame === null) {
        expect(w.hero.cast!.active).toBe(true)
        expect(w.canCancel(w.hero, 'move')).toBe(false)
        expect(w.cast(followup)).toBeUndefined()
        drill.step()
        expect(w.hero.cast!.active).toBe(false)
        expect(w.cast(followup)).toBeDefined()
        return
      }
      expect(w.hero.cast?.frame).toBe(frame)
      expect(w.canCancel(w.hero, 'move')).toBe(true)
      expect(w.canCancel(w.hero, 'skill', followup)).toBe(true)
      const x = w.hero.x,
        z = w.hero.z
      w.walk(0, 1)
      expect(w.hero.cast?.endReason).toBe('move')
      expect(w.hero.x).toBeCloseTo(x)
      const speedBonus = id === 'vault_shot' || id === 'veil_step' ? 0.25 : id === 'phantom_dance' ? 0.2 : 0
      expect(w.hero.z - z).toBeCloseTo(0.069 * (1 + speedBonus), 5)
      const w2 = new Preview(s, { autoInput: false }).seek(w.time).world
      const previous = w2.hero.cast!
      expect(w2.cast(followup)).toBeTruthy()
      expect(previous.endReason).toBe('skill')
      expect(w2.hero.x).toBeCloseTo(x)
      expect(w2.hero.z).toBeCloseTo(z)
    })
  }
  it('cleans up bound visuals on natural finish and does not restart them on later pulses', () => {
    const doc = skill('lightning_storm')
    doc.steps.gather.ticks = 150
    doc.steps.echo = {
      op: 'PlayCue',
      on: 'cloud.strike',
      cue: 'fx/echo',
      bindCast: true,
      ticks: 150,
      anchor: 'hit',
    }
    doc.steps.tail = { op: 'PlayCue', start: 0, cue: 'fx/tail', ticks: 150 }
    const p = new Preview(doc)
    const at = (t: number) => p.seek(t).world.effects.map((e) => e.cue)
    expect(at(32)).toEqual(expect.arrayContaining(['cloud_spiral', 'fx/echo', 'fx/tail']))
    const done = at(38)
    expect(done).not.toContain('cloud_spiral')
    expect(done).not.toContain('fx/echo')
    expect(done).toContain('fx/tail')
    const later = at(50)
    expect(later).not.toContain('fx/echo')
    expect(later).toContain('lightning')
  })
  it('stops the channel and its linked visual only on an actual interruption', () => {
    const w = new Preview(skill('whirlwind')).seek(24).world
    expect(w.effects.some((e) => e.cue === 'turning_edge')).toBe(true)
    const hits = w.stats.hits
    w.walk(1, 0)
    expect(w.effects.some((e) => e.cue === 'turning_edge')).toBe(true)
    w.interrupt()
    expect(w.effects.some((e) => e.cue === 'turning_edge')).toBe(false)
    for (let i = 0; i < 80; i++) w.step()
    expect(w.stats.hits).toBe(hits)
    expect(w.effects.some((e) => e.cue === 'turning_edge')).toBe(false)
  })
})
describe('damage interruption is a project rule', () => {
  it('separates pre-launch, post-launch, voluntary exit and defense', () => {
    const run = (id: string, t: number) => new Preview(skill(id), { incomingAt: t }).seek(70).world
    expect(run('fireball', 19).stats.projectiles).toBe(0)
    expect(run('fireball', 20).stats.damage).toBeGreaterThan(0)
    const orbit = run('orbit_blades', 16)
    expect(orbit.bullets).toHaveLength(4)
    expect(orbit.hero.cast?.active).toBe(false)
    expect(run('orbit_blades', 13).bullets).toHaveLength(0)
    const guard = run('counter', 18)
    expect(guard.stats.blocked).toBe(1)
    expect(guard.stats.damage).toBeGreaterThan(0)
    const miss = new Preview(skill('counter'), { incomingAt: 30 }).seek(45).world
    expect(miss.hero.cast?.endReason).toBe('hit')
    expect(miss.stats.damage).toBe(0)
  })
  it('supports an explicit armor interval, overrides, and unconditional interrupts', () => {
    const s = skill('heavy_strike')
    const run = (incomingAt: number, can?: boolean) =>
      new Preview(s, { incomingAt, rules: can === undefined ? {} : { interrupt: () => can } }).seek(60).world
    expect(run(10).stats.damage).toBe(0)
    expect(run(40).stats.damage).toBeGreaterThan(0)
    expect(run(40).hero.hp).toBeLessThan(1000)
    expect(run(40, true).stats.damage).toBe(0)
    expect(run(10, false).stats.damage).toBeGreaterThan(0)
    expect(new Preview(s, { interruptAt: 40 }).seek(60).world.stats.damage).toBe(0)
    expect(new Preview(s, { autoInput: false, incomingAt: 40 }).seek(60).world.stats.damage).toBe(94)
  })
})
describe('separate attack stages', () => {
  it.each([
    [undefined, 72],
    [16, 260],
    [42, 590],
  ])('only enters a stage with a fresh accepted tap %s', (last, damage) => {
    const p = new Preview(skill('triple_slash'), {
      autoInput: false,
      keys: last ? { 16: ['attack'], 42: last === 42 ? ['attack'] : [] } : {},
    })
    expect(p.seek(100).world.stats.damage).toBe(damage)
  })
  it('closes the previous cancel point and exposes each independent stage to a plan host', () => {
    const s = skill('triple_slash')
    const compiled = compile(stripEditorData(s))
    const plan = loadPlan(
      makePlan(compiled),
      compiled.ops.map((s) => s.op),
    )
    const p = new Preview(s, {}, plan)
    for (const [t, id, move] of [
      [0, 'horizontal', false],
      [12, 'horizontal', false],
      [16, 'horizontal', false],
      [24, 'thrust', false],
      [38, 'thrust', false],
      [42, 'thrust', false],
      [51, 'finisher', false],
      [68, 'finisher', false],
      [71, 'finisher', true],
    ] as const) {
      const w = p.seek(t).world
      expect(w.hero.cast?.stage?.id).toBe(id)
      expect(w.canCancel(w.hero, 'move')).toBe(move)
    }
  })
  it.each([
    [5, 0],
    [19, 72],
    [28, 72],
    [44, 260],
    [57, 260],
  ])('interrupts on F%d without leaking later hits', (incomingAt, damage) => {
    const w = new Preview(skill('triple_slash'), { incomingAt }).seek(110).world
    expect(w.hero.cast?.endReason).toBe('hit')
    expect(w.stats.damage).toBe(damage)
  })
  it('keeps a very late continuation inside stage two rather than restarting the whole skill', () => {
    const g = new Training('#id=triple_slash', () => {})
    for (let t = 0; t < 100; t++) {
      const pressed = [0, 16, 50].includes(t)
      g.tick({ x: 0, z: 0 }, pressed ? ['attack'] : [], new Set(pressed ? ['attack'] : []))
    }
    expect(g.world.stats.casts).toBe(1)
    expect(g.world.stats.damage).toBe(590)
  })
  it('latches the H key over a heavy strike press arriving inside the same display frame', () => {
    const g = new Training('#id=heavy_strike', () => {})
    g.attackHero()
    g.tick({ x: 0, z: 0 }, ['attack'], new Set(['attack']))
    expect(g.world.hero.cast?.endReason).toBe('hit')
    expect(g.world.hero.hp).toBe(915)
    g.tick({ x: 0, z: 0 }, [], new Set())
    expect(g.world.hero.hp).toBe(915)
  })
  it('a real hit cancels pending combos and an escape keeps the released swords', () => {
    const g = new Training('#id=orbit_blades', () => {})
    const tick = (key?: 'attack' | 'dodge') =>
      g.tick({ x: 0, z: 0 }, key ? [key] : [], new Set(key ? [key] : []))
    tick('attack')
    for (let i = 0; i < 17; i++) tick()
    tick('dodge')
    expect(g.world.bullets).toHaveLength(4)
    g.reset()
    tick('attack')
    g.attackHero()
    tick()
    expect(g.world.hero.cast?.endReason).toBe('hit')
    for (let i = 0; i < 30; i++) tick()
    expect(g.world.stats.projectiles).toBe(0)
  })
  it('drives the actual playground for three consecutive attack inputs, even once same-skill cooldown expires', () => {
    const g = new Training('#id=triple_slash', () => {})
    for (let t = 0; t < 100; t++) {
      const pressed = [0, 16, 42].includes(t)
      g.tick({ x: 0, z: 0 }, pressed ? ['attack'] : [], new Set(pressed ? ['attack'] : []))
    }
    expect(g.world.stats.casts).toBe(1)
    expect(g.world.stats.damage).toBe(590)
  })
})
describe('independent projectile pulses', () => {
  it('pulses at the projectile after movement, even after the caster has left, before natural expiry', () => {
    const s: Skill = {
      version: 1,
      id: 'probe',
      name: '空投',
      duration: 3,
      icon: 'fireball',
      element: 'wind',
      projectiles: {
        p: { name: '风眼', motion: 'line', speed: 6, contact: false, lifetime: 6, interval: 2 },
      },
      steps: {
        spawn: { op: 'SpawnProjectile', projectile: 'p', start: 0, forward: 0 },
        center: { op: 'CapturePoint', on: 'spawn.pulse', slot: 'mid', anchor: 'hit' },
        finish: { op: 'EmitSignal', on: 'spawn.expire', signal: 'done' },
      },
    }
    const w = new World({ distance: 0.5, targets: 1 })
    w.cast(compile(s))
    const x = w.hero.x
    for (let t = 0; t < 7; t++) w.step()
    expect(w.stats.hits).toBe(0)
    const points = w.traces.filter((t) => t.kind === 'point')
    expect(points.map((t) => t.t)).toEqual([1, 3, 5])
    points.forEach((p, i) => expect(p.x - x).toBeCloseTo(0.2 * (i + 1)))
    expect(w.traces.find((t) => t.kind === 'signal' && t.note === 'done')?.t).toBe(5)
    expect(w.pending).toBe(false)
  })
  it('keeps the storm active across a new cast and reselects targets, without retaining the caster position', () => {
    const p = new Preview(skill('lightning_storm'))
    const w = p.seek(15).world
    expect(w.bullets.length).toBe(1)
    expect(w.cast(followup)).toBeTruthy()
    const first = w.bullets[0].x
    p.seek(19)
    w.walk(-1, 0)
    p.seek(39)
    expect(w.stats.damage).toBeGreaterThan(0)
    expect(w.bullets[0].x).toBeGreaterThan(first)
    const beam = w.effects.find((effect) => effect.cue === 'lightning')!
    expect(beam.y2).toBeCloseTo(2.65)
    expect(beam.x2).toBeCloseTo(first + (17 * 1.45) / 60)
    const hits = w.stats.hits
    for (const a of w.enemies) a.x = 20
    p.seek(60)
    expect(w.stats.hits).toBe(hits)
    w.enemies[0].x = w.bullets[0].x
    p.seek(170)
    expect(w.stats.hits).toBeGreaterThan(hits)
    expect(w.pending).toBe(false)
    expect(w.stats.warnings).toBe(0)
  })
})
