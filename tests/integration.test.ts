import { PROJECTILE_OPS } from '../packages/schema/model'
import { commandHandler } from '../packages/runtime/commands'
import { describe, expect, it } from 'vitest'
import { skills, buffLibrary } from '../content'
import thrust from '../examples/scorch_thrust.json'
import wisp from '../examples/wisp.json'
import {
  Preview,
  World,
  Timeline,
  compile,
  makePlan,
  loadPlan,
  linkBuffs,
  changeHealth,
  rulesForTraining,
  type HitEvent,
  type BattleRules,
  type Cast,
  type Context,
  type Span,
  type Instruction,
  type Skill,
} from '../packages/runtime'

const skill = (id: string) => skills.find((s) => s.id === id)!
const dash = skill('ember_dash')
const slash = linkBuffs(thrust, buffLibrary)
const run = (s: Skill, rules: BattleRules = {}, end = 120) =>
  new Preview(s, { targets: 1, distance: 4.1, rules }).seek(end).world
const hp = (s: Skill, rules: BattleRules) => run(s, rules).enemies[0].hp

describe('one request per hit, one owner of HP', () => {
  it('forwards contact, direct and timed results in order without retriggering hit poses', () => {
    const requests: Array<[string, number, number]> = []
    const w = run(
      dash,
      {
        hit: (e, resolve) => {
          requests.push([e.source, e.time, e.target.hp])
          return resolve(e)
        },
      },
      62,
    )
    expect(requests).toEqual([
      ['direct', 17, 1000],
      ['tick', 32, 814],
      ['tick', 47, 796],
      ['tick', 62, 778],
    ])
    expect(w.enemies[0]).toMatchObject({ hurtAt: 17, flashAt: 17, damagedAt: 62, hp: 760 })
    expect(w.stats).toMatchObject({ hits: 1, damage: 240 })
    expect(w.effects.filter((e) => e.cue === 'damage').every((e) => !e.sound)).toBe(true)
  })
  it('uses the same presentation policy for legacy private tick commands', () => {
    const s: Skill = {
      ...dash,
      duration: 6,
      steps: {
        add: { op: 'AddBuff', start: 0, target: 'nearest', buff: 'p' },
        tick: { op: 'Damage', on: 'buff.p.tick', power: 0.1 },
      },
      buffs: { p: { name: '毒', kind: 'mark', interval: 2, duration: 5 } },
      demo: {},
    }
    expect(run(s).enemies[0]).toMatchObject({ hp: 980, hurtAt: -100, flashAt: -100, damagedAt: 4 })
    expect(run(s, { reaction: () => 'flash' }).enemies[0]).toMatchObject({
      hp: 980,
      hurtAt: -100,
      flashAt: 4,
    })
  })
  it('records contacts with no HP changes, no fake applied and no follow-up', () => {
    const ids: string[] = []
    const w = run(dash, {
      hit(e) {
        ids.push(e.stepId)
        return { status: 'ignored' }
      },
    })
    expect(ids).toEqual(['strike'])
    expect(w.stats).toMatchObject({ hits: 1, damage: 0, blocked: 0 })
    expect(w.enemies[0].hp).toBe(1000)
    expect(w.traces.filter((t) => ['add', 'blocked', 'damage', 'knockback'].includes(t.kind))).toEqual([])
  })
  it('does not infer damage from a hit, even on a zero-valued custom result', () => {
    const w = run(slash, { hit: () => ({ status: 'applied', amount: 0 }) })
    expect(w.traces.filter((t) => t.kind === 'cue').map((t) => t.step)).toContain('arc')
    expect(w.traces.find((t) => t.kind === 'blocked')?.reason).toBe('zero_damage')
    expect(w.traces.some((t) => t.kind === 'add')).toBe(false)
    expect(run(slash, { overlaps: () => false }).traces.some((t) => t.step === 'arc')).toBe(false)
    expect(run(slash, { target: () => false }).stats.hits).toBe(0)
  })
  it('accepts complete host replacement without running the reference formula twice', () => {
    const w = run(dash, {
      hit: (e) => ({ status: 'applied', amount: -changeHealth(e.target, -7) }),
    })
    expect(w.stats.damage).toBe(28)
    expect(w.enemies[0].hp).toBe(972)
    expect(hp(dash, { damage: (_a, _b, raw) => raw * 2 })).toBe(520)
    expect(() => run(dash, { damage: () => Infinity })).toThrow(/有限值/)
    expect(() => run(dash, { hit: () => ({ status: 'applied', amount: NaN }) })).toThrow(/同步/)
  })
  it('keeps immunity, killing, healing and counterattack paths observable', () => {
    const seen: HitEvent['source'][] = []
    const rules: BattleRules = {
      hit: (e, next) => {
        seen.push(e.source)
        return next(e)
      },
    }
    const p = new Preview(dash, { rules, targets: 1, targetHp: 80, distance: 4.1 }).seek(100)
    expect(p.world.stats).toMatchObject({ damage: 80, kills: 1 })
    expect(p.world.hero.cast?.flagged.has('strike.kill')).toBe(true)
    const test: Skill = {
      ...dash,
      duration: 6,
      demo: {},
      steps: { heal: { op: 'Heal', power: 0.2, start: 3 } },
    }
    // Keep the original uninterrupted-heal case for projects that explicitly allow it.
    const hero = new Preview(test, { incomingAt: 1, rules: { ...rules, interrupt: () => false } }).seek(6)
      .world.hero
    expect(hero.hp).toBe(935)
    expect(seen).toEqual(['direct', 'incoming', 'heal'])
    expect(
      run(dash, { hit: () => ({ status: 'blocked', reason: 'ward' }) }).hero.cast?.flagged.has(
        'strike.blocked',
      ),
    ).toBe(true)
  })
  it('uses the grant snapshot once for settlement and preserves attribution', () => {
    const sources: string[] = []
    const w = new World({
      targets: 1,
      distance: 4.1,
      rules: {
        ...rulesForTraining({ multiplier: 2 }),
        hit(e, next) {
          sources.push(e.source)
          return next(e)
        },
      },
    })
    w.cast(compile(dash))
    while (w.time < 40) w.step()
    w.cast(compile(skill('detonate')))
    while (w.pending && w.time < 160) w.step()
    expect(sources).toEqual(['direct', 'tick', 'tick', 'direct', 'settle'])
    expect(w.traces.find((t) => t.reason === 'settle' && t.kind === 'damage')?.amount).toBe(36)
  })
})
describe('project control policies', () => {
  it.each(['fireball', 'ember_dash', 'frost_nova'])('%s isolates resistance per target', (id) => {
    const s = skill(id),
      before = JSON.stringify(s)
    const { world: w } = new Preview(s, {
      targets: 2,
      positions: [
        { id: 100, x: 1.2, z: 0.2 },
        { id: 101, x: 1.2, z: -0.2 },
      ],
      rules: {
        control: (_kind, t) => (t.id === 101 ? 'control_immune' : undefined),
        reaction: (source, t) => (t.id === 101 || source === 'tick' ? 'none' : 'hit'),
      },
    }).seek(125)
    const [normal, armor] = w.enemies
    expect(armor.x).toBe(1.2)
    expect(armor.hurtAt).toBe(-100)
    expect(w.traces.filter((t) => t.reason === 'control_immune').map((t) => t.target)).toEqual([101])
    if (id === 'frost_nova') {
      expect(normal.hp).toBe(848)
      expect(armor.hp).toBe(903)
      expect(w.traces.filter((t) => t.step === 'break').map((t) => t.target)).toEqual([100])
    } else {
      expect(normal.x).toBeGreaterThan(armor.x)
      expect(armor.hp).toBe(normal.hp)
      expect(w.traces.some((t) => t.kind === 'add' && t.target === 101)).toBe(true)
    }
    expect(JSON.stringify(s)).toBe(before)
  })
  it('dispatches independent control and status refusal signals', () => {
    const w = run(dash, { control: () => 'no_push', buff: () => 'no_burn' })
    expect([...w.hero.cast!.flagged]).toEqual(expect.arrayContaining(['push.blocked', 'scorch.blocked']))
    expect(w.stats.damage).toBe(186)
  })
  it('allows an alternate projectile sweep even outside the default broad phase', () => {
    const s = skill('fireball')
    expect(run(s, { sweep: () => 0 }, 20).stats.hits).toBeGreaterThan(0)
    expect(run(s, { sweep: () => Infinity }, 20).stats.hits).toBe(0)
  })
})
describe('standalone scheduler and build artifacts', () => {
  type Unit = { id: number; facing: 1 | -1 }
  class Probe extends Timeline<Unit> {
    log: string[] = []
    actor: Unit = { id: 7, facing: 1 }
    stacks() {
      return 0
    }
    target(c: Cast<Unit>, by: string, ctx: Context<Unit>) {
      return by === 'self' ? c.actor : ctx.target
    }
    notice() {}
    span(c: Cast<Unit>, sp: Span) {
      if (sp.step.op === 'HitWindow' && c.frame === sp.start)
        this.raise(c, sp.step.id + '.hit', { target: this.actor })
    }
    command(_c: Cast<Unit>, s: Instruction, ctx: Context<Unit>) {
      if (s.op === 'HitEvent') this.log.push([this.time, s.id, ctx.target?.id].join('/'))
    }
  }
  it('runs precompiled data on actor handles with no attributes or battle module', () => {
    const p = compile(dash),
      plan = JSON.parse(JSON.stringify(makePlan(p)))
    expect(() => loadPlan(plan, [])).toThrow(/宿主缺少命令/)
    const game = new Probe()
    const cast = game.createCast(
      loadPlan(
        plan,
        p.ops.map((o) => o.op),
      ),
      game.actor,
    )
    for (let n = 0; n < 60; n++) {
      game.beginFrame()
      game.advance(cast)
      game.commit(cast)
    }
    expect(game.log).toEqual(['17/strike/7'])
    expect(cast.active).toBe(false)
    expect(cast.flagged.has('strike.applied')).toBe(false)
    expect(game.actor).not.toHaveProperty('hp')
  })
  it('keeps a shared cast graph after a plan round trip, including order and timing', () => {
    for (const s of skills) {
      const p = compile(s),
        copy = loadPlan(JSON.parse(JSON.stringify(makePlan(p))), [
          ...p.ops.map((o) => o.op),
          ...PROJECTILE_OPS,
        ])
      // Standalone plans omit callbacks. A host must supply its trusted project handlers.
      for (const op of copy.ops) if (op.signals) op.handler = commandHandler(op.op)
      const a = new Preview(s).seek(245).world,
        b = new Preview(s, {}, copy).seek(245).world
      expect(b.traces).toEqual(a.traces)
      expect(b.stats).toEqual(a.stats)
    }
  })
  it('rejects plans with an unbound extension in the default host', () => {
    const plan = JSON.parse(JSON.stringify(makePlan(compile(wisp))))
    expect(() => new World().cast(loadPlan(plan, ['Summon', 'HitEvent', 'Pose', 'PlayCue']))).toThrow(
      /执行器/,
    )
  })
})
