import { describe, it, expect } from 'vitest'
import {
  Preview,
  World,
  compile,
  validateProjectileLibrary,
  makePlan,
  loadPlan,
  stripEditorData,
  type Skill,
  type Projectile,
  type WorldOptions,
} from '../packages/runtime'
import prototypes from '../content/projectiles.json'
import example from '../content/skills/returning_sword.json'
import { linkProjectiles, stepSignals } from '../packages/compiler'
import { OPS } from '../packages/schema/model'
const fresh = () => structuredClone(prototypes.Returning_Sword) as Projectile
function launch(def = fresh(), opts: WorldOptions = {}) {
  const skill: Skill = {
    version: 1,
    id: 'probe',
    name: '最小发射',
    element: 'fire',
    icon: 'fireball',
    duration: 1,
    projectiles: { probe: def },
    steps: { fire: { op: 'SpawnProjectile', start: 0, projectile: 'probe' } },
  }
  return new Preview(skill, { targets: 1, distance: 6, inspectCollisions: true, ...opts })
}
function shot(p: Preview, f: number) {
  return p.seek(f).world.inspection!.travelled[0]
}
const ids = (w: World) => w.traces.filter((t) => t.kind === 'projectileAction').map((t) => t.action)
describe('independent projectile actions', () => {
  it('reports local cue positions at the projectile, then at its hit target, with the original shot metadata', () => {
    const w = launch().seek(210).world
    const cues = w.traces.filter((t) => t.kind === 'cue')
    expect(cues.map((t) => t.action)).toEqual(['wait', 'strike', 'recall'])
    for (const t of cues) {
      expect(t).toMatchObject({ shot: 1, launcher: 'fire', projectile: 'probe', cueX: t.x, cueZ: t.z })
    }
    expect(cues[0].x).not.toBe(w.hero.x)
    expect(cues[1].x).toBe(w.enemies[0].x)
  })
  it('flies, hovers for thirty ticks, then locks once and returns with a one-step launcher', () => {
    const p = launch(),
      w = p.world
    const start = w.hero.x
    expect(shot(p, 0).action?.id).toBe('launch')
    expect(shot(p, 17).x).toBeCloseTo(start + 2.4)
    expect(shot(p, 18).action?.frame).toBe(0)
    expect(shot(p, 47).x).toBeCloseTo(start + 2.4)
    expect(w.traces.some((t) => t.kind === 'targets')).toBe(false)
    expect(shot(p, 48).action?.target).toBe(w.enemies[0])
    expect(w.hero.cast?.active).toBeFalsy()
    p.seek(200)
    expect(ids(w)).toEqual(['launch', 'wait', 'strike', 'recall'])
    expect(w.stats).toMatchObject({ hits: 1, damage: 180, warnings: 0 })
    expect(w.traces.find((t) => t.kind === 'damage')).toMatchObject({ target: 100, element: 'wind' })
    expect(w.traces.at(-1)).toMatchObject({
      kind: 'projectileEnd',
      reason: 'arrive',
      x: w.hero.x,
      z: w.hero.z,
    })
    expect(w.pending).toBeFalsy()
  })
  it('chooses at chase time relative to the projectile, ignores other enemies in the way and keeps the lock', () => {
    const p = launch(fresh(), { targets: 2 }),
      w = p.seek(47).world
    const [a, b] = w.enemies
    a.x = w.hero.x + 0.5
    b.x = w.hero.x + 3.9
    b.z = 0
    expect(shot(p, 48).action?.target).toBe(b)
    a.x = w.bullets[0].x
    b.z = 2
    p.seek(199)
    expect(a.hp).toBe(a.maxHp)
    expect(b.hp).toBe(b.maxHp - 180)
  })
  it('uses the host filter, sorting, sweep and settlement instead of directly changing hp', () => {
    const def = fresh()
    def.actions!.strike.steps.seek.targetRule = 'host'
    let filters = 0,
      contacts = 0,
      requests = 0
    const p = launch(def, {
      targets: 2,
      distance: 4,
      rules: {
        compareTargets(a, b, q) {
          if (q.targetRule === 'host') return b.id - a.id
        },
        target(_a, q) {
          if (q.targetRule === 'host') filters++
          return true
        },
        sweep() {
          contacts++
          return 0.5
        },
        hit(e) {
          requests++
          expect(e.target.id).toBe(101)
          expect(e.power).toBe(1.8)
          return { status: 'blocked', reason: 'guard' }
        },
      },
    })
    p.seek(200)
    expect(filters).toBeGreaterThan(0)
    expect(contacts).toBe(1)
    expect(requests).toBe(1)
    expect(p.world.stats).toMatchObject({ hits: 1, damage: 0, blocked: 1 })
    expect(ids(p.world).at(-1)).toBe('recall')
  })
  it('reacquires on death, returns when nobody is eligible and honors the switch', () => {
    for (const reacquire of [true, false]) {
      const def = fresh()
      def.actions!.strike.steps.seek.reacquire = reacquire
      const p = launch(def, { targets: 2, distance: 4 }),
        w = p.seek(48).world
      w.enemies[0].hp = 0
      p.seek(199)
      expect(w.stats.hits).toBe(Number(reacquire))
      expect(ids(w).at(-1)).toBe('recall')
    }
    const empty = launch(fresh(), { rules: { candidates: () => [] } })
    expect(shot(empty, 49).action?.id).toBe('recall')
    empty.seek(199)
    expect(empty.world.stats.damage).toBe(0)
  })
  it('catches the live owner in XZ after free movement, with no return damage', () => {
    const p = launch(),
      w = p.seek(50).world
    w.hero.x -= 1
    w.hero.z = 2
    while (w.bullets.length && w.time < 198) {
      if (w.bullets[0].action?.id === 'recall') w.walk(0, -1)
      p.step()
    }
    expect(w.time).toBeLessThan(150)
    expect(w.inspection?.travelled[0]).toMatchObject({ x: w.hero.x, z: w.hero.z, removed: true })
    expect(w.stats.hits).toBe(1)
  })
  it('keeps the example independent across cancels and rejects attacks before release', () => {
    const skill = linkProjectiles(example as Skill, prototypes as Record<string, Projectile>, {})
    const a = new Preview(skill, { interruptAt: 9 }).seek(210)
    expect(a.world.stats.projectiles).toBe(0)
    const b = new Preview(skill).seek(10),
      w = b.world
    expect(w.canCancel(w.hero, 'move')).toBe(true)
    w.walk(1, 1)
    expect(w.hero.cast?.active).toBeFalsy()
    w.cast(launch().program)
    b.seek(210)
    expect(w.stats.hits).toBe(2)
    expect(w.traces.filter((t) => t.kind === 'projectileEnd')).toHaveLength(2)
  })
  it('saves the local command schedule in an exported plan and resolves onHit signals only once', () => {
    const def = fresh()
    def.actions!.strike.steps.emit = { op: 'EmitSignal', signal: 'thrust', on: 'hit' }
    const s = launch(def).skill
    expect(stepSignals(s, s.steps.fire)).toContain('thrust')
    s.steps.e = { op: 'PlayCue', on: 'fire.thrust', cue: 'burst', anchor: 'hit' }
    const stripped = stripEditorData(s)
    const plan = JSON.parse(JSON.stringify(makePlan(compile(stripped))))
    const p = new Preview(s, { targets: 1, distance: 6 }, loadPlan(plan, [...OPS, 'MoveProjectile'])).seek(
      210,
    )
    expect(p.world.stats.hits).toBe(1)
    expect(p.world.traces.filter((t) => t.note === 'fire.thrust')).toHaveLength(1)
    expect(p.world.traces.filter((t) => t.kind === 'cue' && t.step === 'e')).toHaveLength(1)
  })
  it('validates action edges, local frame ranges, command scope and movement overlap', () => {
    for (const edit of [
      (p: Projectile) => delete p.startAction,
      (p: Projectile) => (p.startAction = 'missing'),
      (p: Projectile) => (p.actions!.launch.next = 'bad'),
      (p: Projectile) => (p.actions!.wait.steps.stay.endExclusive = 31),
      (p: Projectile) => (p.actions!.launch.steps.fly.op = 'Teleport' as never),
      (p: Projectile) => (p.actions!.wait.steps.double = { ...p.actions!.wait.steps.stay }),
      (p: Projectile) => (p.actions!.strike.steps.cut.on = 'lost'),
      (p: Projectile) => (p.motion = 'line'),
    ]) {
      const p = fresh()
      edit(p)
      expect(() => validateProjectileLibrary({ p })).toThrow()
    }
  })
})
describe('shot lifecycle and host contracts', () => {
  it('reuses a definition twice while keeping clocks, targeting origin, hit attribution and owners separate', () => {
    const contacts: {
      caster: number
      target: number
      phase: string
      id: number
      at: number
      launcher: string
    }[] = []
    const p = launch(fresh(), {
      players: 2,
      targets: 2,
      distance: 4,
      rules: {
        hit: (e) => {
          const s = e.projectile!
          contacts.push({
            caster: e.caster.id,
            target: e.target.id,
            phase: s.action,
            id: s.shot,
            at: s.localFrame,
            launcher: s.launcher,
          })
          expect(s.id).toBe('probe')
          expect(Math.hypot(e.target.x - s.x, e.target.z - s.z)).toBeCloseTo(0.61, 6)
          return { status: 'ignored' }
        },
      },
    })
    const w = p.world
    w.enemies[0].z = w.players[0].z
    w.enemies[1].z = w.players[1].z
    p.seek(49)
    expect(w.bullets[0].action).not.toBe(w.bullets[1].action)
    expect(w.bullets[0].def).toBe(w.bullets[1].def)
    expect(w.bullets.map((b) => b.action?.target?.id)).toEqual([100, 101])
    p.seek(200)
    expect(contacts).toEqual([
      { caster: 1, target: 100, id: 1, phase: 'strike', launcher: 'fire', at: expect.any(Number) },
      { caster: 2, target: 101, id: 2, phase: 'strike', launcher: 'fire', at: expect.any(Number) },
    ])
    for (const t of w.traces.filter((t) => t.kind === 'projectileEnd')) {
      const a = w.getActor(t.caster)!
      expect(t).toMatchObject({ launcher: 'fire', action: 'recall', x: a.x, z: a.z })
    }
    expect(w.stats.damage).toBe(0)
  })
  it('never damages a bystander on the outbound leg and turns around for an enemy behind', () => {
    const p = launch(fresh(), { distance: 1 })
    expect(shot(p, 47).x).toBeGreaterThan(p.world.enemies[0].x)
    expect(p.world.stats.hits).toBe(0)
    expect(shot(p, 48).dx).toBeLessThan(0)
    p.seek(210)
    expect(p.world.stats.hits).toBe(1)
    expect(p.world.traces.at(-1)?.reason).toBe('arrive')
  })
  it('picks again when a target leaves range, preserving the project selection rule', () => {
    const def = fresh()
    def.actions!.strike.steps.seek.sort = 'lowestHp'
    const p = launch(def, { targets: 2, distance: 3.8 }),
      w = p.seek(44).world
    w.enemies[1].hp = 550
    expect(shot(p, 48).action?.target?.id).toBe(101)
    w.enemies[1].x = 13
    expect(shot(p, 49).action?.target?.id).toBe(100)
    p.seek(210)
    expect(w.enemies[0].hp).toBe(820)
    expect(w.enemies[1].hp).toBe(550)
  })
  it('a one-tick loop can never block a tick or exceed lifetime, even when owner action is gone', () => {
    const def = fresh()
    def.lifetime = 9
    def.startAction = 'loop'
    def.actions = {
      loop: {
        name: '驻留',
        duration: 1,
        next: 'loop',
        steps: { pulse: { op: 'EmitSignal', on: 'end', signal: 'beat' } },
      },
    }
    def.timeline = { independent: { start: 7 } }
    const p = launch(def).seek(19)
    expect(ids(p.world)).toHaveLength(9)
    expect(p.world.traces.filter((t) => t.note === 'fire.beat')).toHaveLength(9)
    expect(p.world.traces.filter((t) => t.note === 'fire.independent')).toHaveLength(1)
    expect(p.world.traces.at(-1)).toMatchObject({ kind: 'projectileEnd', t: 8, reason: 'lifetime' })
    expect(p.world.pending).toBe(false)
  })
  it('detection is swept, a last-frame contact wins over the timeout, and terminal actions can be chained', () => {
    const def = fresh()
    def.startAction = 'strike'
    def.actions!.strike = {
      name: '直行',
      duration: 1,
      onHit: 'recall',
      steps: {
        dash: { op: 'MoveProjectile', start: 0, endExclusive: 1, mode: 'line', speed: 120, contact: true },
        hit: { op: 'HitEvent', on: 'hit', flat: 4, power: 0 },
      },
    }
    const p = launch(def, { distance: 1 })
    const b = shot(p, 0)
    expect(b.x - p.world.hero.x).toBeCloseTo(0.39)
    expect(b.action?.event).toBe('hit')
    expect(shot(p, 1).action?.id).toBe('recall')
    p.seek(12)
    expect(p.world.stats).toMatchObject({ hits: 1, damage: 4 })
  })
  it('times out into return when turn/speed restrictions prevent contact; no damage under a sweep veto', () => {
    for (const veto of [true, false]) {
      const def = fresh()
      if (!veto) def.actions!.strike.steps.chase.speed = 0.1
      const p = launch(def, { rules: veto ? { sweep: () => Infinity } : {} })
      expect(shot(p, 119).action?.event).toBe('end')
      expect(shot(p, 120).action?.id).toBe('recall')
      p.seek(214)
      expect(p.world.stats.hits).toBe(0)
      expect(p.world.pending).toBe(false)
    }
  })
  it('clears target for the return signal, can stop on interrupt and drops a shot with a lost owner', () => {
    const def = fresh()
    def.onInterrupt = 'destroy'
    const cancel = launch(def)
    cancel.skill.duration = 25
    const cut = new Preview(cancel.skill, { interruptAt: 1 }).seek(80)
    expect(cut.world.stats.hits).toBe(0)
    expect(cut.world.bullets.length).toBe(0)
    const death = launch(fresh()).seek(40)
    death.world.hero.hp = 0
    death.seek(70)
    expect(death.world.traces.at(-1)?.reason).toBe('ownerLost')
    expect(death.world.stats.hits).toBe(0)
    def.actions!.recall.steps.home = { op: 'EmitSignal', on: 'arrive', signal: 'home' }
    const p = launch(def).seek(150)
    expect(p.world.traces.find((t) => t.note === 'fire.home')).toMatchObject({
      target: 1,
      x: p.world.hero.x,
      z: p.world.hero.z,
    })
  })
  it('retains movement across a frame gap only where it was explicitly authored', () => {
    const def = fresh()
    def.actions!.launch.steps.fly.endExclusive = 3
    def.actions!.launch.steps.again = {
      op: 'MoveProjectile',
      mode: 'line',
      speed: 6,
      start: 10,
      endExclusive: 13,
    }
    const p = launch(def)
    const at3 = shot(p, 2).x
    expect(shot(p, 9).x).toBe(at3)
    expect(shot(p, 10).x).toBeCloseTo(at3 + 0.1)
    expect(shot(p, 17).x).toBeCloseTo(at3 + 0.3)
  })
  it('rejects plans missing independent command implementations before any movement', () => {
    const plan = makePlan(launch().program)
    expect(() => loadPlan(plan, ['SpawnProjectile'])).toThrow(/缺少投射物命令/)
  })
  it('charges subcommands to the same frame budget and never emits them after exhaustion', () => {
    const def = fresh()
    def.actions!.launch.steps.extra = { op: 'EmitSignal', signal: 'extra', start: 0 }
    const p = launch(def, { budget: 1 }).seek(0)
    expect(p.world.stats.warnings).toBe(1)
    expect(p.world.traces.some((t) => t.note === 'fire.extra')).toBe(false)
  })
})
