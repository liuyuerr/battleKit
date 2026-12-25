import { describe, expect, it } from 'vitest'
import { World, Preview, compile, type Projectile, type Skill } from '../packages/runtime'
import { skills } from '../content'

const base: Skill = {
  version: 1,
  id: 'shot_test',
  name: 'test',
  icon: 'fireball',
  element: 'fire',
  duration: 10,
  steps: {},
}
const counter = compile(skills.find((s) => s.id === 'counter')!)
const action: Partial<Projectile> = {
  motion: 'actions',
  startAction: 'out',
  actions: {
    out: {
      name: 'out',
      duration: 5,
      steps: {
        move: { op: 'MoveProjectile', start: 0, endExclusive: 5, mode: 'line', speed: 120, contact: true },
      },
    },
  },
}
function fire(p: Partial<Projectile> = {}, extra: Skill['steps'] = {}) {
  return compile({
    ...base,
    steps: {
      shot: { op: 'SpawnProjectile', projectile: 'p', start: 0 },
      cancel: { op: 'AddCancelPoint', start: 0 },
      flag: { op: 'EmitSignal', on: 'shot.expire', signal: 'explode' },
      ...extra,
    },
    projectiles: {
      p: {
        name: 'p',
        motion: 'line',
        lifetime: 6,
        radius: 0.1,
        speed: 120,
        pierce: 5,
        onInterrupt: 'destroy',
        ...p,
      },
    },
  })
}
function parry(p: Partial<Projectile>, on: string) {
  const w = new World({ targets: 2, enemyCasts: true, inspectCollisions: true })
  w.hero.x = 0
  w.enemies[0].x = 1
  w.enemies[1].x = 1.8
  w.enemies[1].z = 0
  w.cast(fire(p, { strike: { op: 'HitEvent', on, power: 1, target: on === 'shot.hit' ? 'hit' : 'nearest' } }))
  w.cast(counter, w.enemies[0])
  return w.step()
}
const ended = (w: World) => w.traces.filter((t) => t.kind === 'projectileEnd')
const blasts = (w: World) => w.traces.filter((t) => t.note === 'explode')
describe('projectile lifetime inside synchronous callbacks', () => {
  it.each(['interrupt', 'walk', 'cancelForSkill'] as const)(
    'releases all slots immediately on %s',
    (mode) => {
      const w = new World({ targets: 1, spawnLimit: 1 })
      const program = fire({ contact: false })
      w.cast(program)
      w.step()
      if (mode === 'walk') w.walk(1, 0)
      else w[mode]()
      expect(w.pending).toBe(false)
      expect(w.bullets).toHaveLength(0)
      expect(ended(w)).toHaveLength(1)
      expect(ended(w)[0].forced).toBe(true)
      expect(ended(w)[0].reason).toBe(
        mode === 'walk' ? 'move' : mode === 'cancelForSkill' ? 'skill' : 'interrupt',
      )
      w.cast(program)
      w.step()
      expect(w.stats).toMatchObject({ warnings: 0, projectiles: 2, peakProjectiles: 1 })
      expect(blasts(w)).toHaveLength(0)
      expect(ended(w)).toHaveLength(1)
    },
  )
  it('terminates the sweep at the first contact when a counter destroys the shot', () => {
    const w = parry({}, 'shot.hit')
    expect(w.hero.cast?.endReason).toBe('hit')
    expect(w.enemies[1].hp).toBe(1000)
    expect(w.inspection?.travelled[0].x).toBeCloseTo(0.52)
    expect(ended(w)[0].x).toBeCloseTo(0.52)
    expect(ended(w)).toHaveLength(1)
    expect(blasts(w)).toHaveLength(0)
  })
  it.each<[string, Partial<Projectile>, string]>([
    ['wave', { motion: 'wave', waveMode: 'out', waveEnd: 12, followCenter: false }, 'shot.hit'],
    ['pulse', { contact: false, interval: 1 }, 'shot.pulse'],
    ['marker', { contact: false, timeline: { beat: { start: 0 } } }, 'shot.beat'],
    ['last contact', { pierce: 0 }, 'shot.hit'],
    ['last tick', { contact: false, lifetime: 1, interval: 1 }, 'shot.pulse'],
    ['action', { ...action }, 'shot.hit'],
  ])('does not expire a %s shot destroyed from a callback', (_, p, on) => {
    const w = parry(p, on)
    expect(w.hero.cast?.endReason).toBe('hit')
    expect(w.bullets).toHaveLength(0)
    expect(blasts(w)).toHaveLength(0)
    expect(ended(w).map((t) => t.reason)).toEqual(['hit'])
    expect(w.enemies[1].hp).toBe(1000)
  })
  it('stops action commands before motion when a local signal is reflected', () => {
    const def = structuredClone(action)
    def.actions!.out.steps.signal = { op: 'EmitSignal', start: 0, signal: 'beat' }
    const w = parry(def, 'shot.beat')
    expect(ended(w)[0]).toMatchObject({ reason: 'hit', x: 0 })
    expect(blasts(w)).toHaveLength(0)
    expect(w.inspection?.travelled.some((b) => b.dx !== 0)).toBe(false)
  })
  it('does not synthesize expiry for a detached action losing its owner', () => {
    const w = new World({ targets: 1, playerHp: 1, enemyCasts: true })
    w.cast(fire({ ...action, contact: false, onInterrupt: 'keep' }))
    w.cast(
      compile({
        ...base,
        id: 'kill',
        steps: { lethal: { op: 'HitEvent', start: 1, target: 'nearest', power: 1 } },
      }),
      w.enemies[0],
    )
    w.step().step()
    expect(ended(w)[0]).toMatchObject({ reason: 'ownerLost', forced: true })
    expect(ended(w)).toHaveLength(1)
    expect(blasts(w)).toHaveLength(0)
  })
  it('cleans shots interrupted by an entity after projectile movement', () => {
    const w = new World({ targets: 1, enemyCasts: true })
    w.cast(fire({ contact: false }))
    w.cast(
      compile({
        ...base,
        id: 'defend',
        steps: {
          ward: { op: 'Summon', start: 0, ticks: 4, interval: 1 },
          bolt: { op: 'HitEvent', on: 'ward.pulse', power: 1 },
        },
      }),
      w.enemies[0],
    )
    w.step().step()
    expect(w.hero.cast?.endReason).toBe('hit')
    expect(w.bullets).toHaveLength(0)
    expect(blasts(w)).toHaveLength(0)
  })
  it('frees a slot before on-expire spawns and defers new projectile travel', () => {
    const p = new Preview(
      skills.find((s) => s.id === 'poison_mist')!,
      { spawnLimit: 1 },
    ).seek(41)
    expect(p.world.bullets[0]).toMatchObject({ age: 0, step: { id: 'fog' } })
    expect(p.seek(203).world.stats).toMatchObject({
      peakProjectiles: 1,
      projectiles: 2,
      damage: 750,
      warnings: 0,
    })
    expect(ended(p.world)).toHaveLength(2)
  })
  it('keeps other projectiles moving on their original tick and ends each destroyed sibling once', () => {
    const w = new World({ targets: 1, enemyCasts: true, distance: 1 })
    w.cast(
      fire(
        {},
        {
          shot: { op: 'SpawnProjectile', start: 0, projectile: 'p', count: 3 },
          strike: { op: 'HitEvent', on: 'shot.hit', power: 1 },
        },
      ),
    )
    const defense = skills.find((s) => s.id === 'counter')!
    w.cast(
      compile({
        ...defense,
        steps: { ...defense.steps, own: { op: 'SpawnProjectile', start: 0, projectile: 'own' } },
        projectiles: { own: { name: 'own', motion: 'line', lifetime: 10, contact: false } },
      }),
      w.enemies[0],
    )
    w.step()
    expect(w.bullets).toHaveLength(1)
    expect(w.bullets[0]).toMatchObject({ age: 1, step: { id: 'own' } })
    expect(ended(w)).toHaveLength(3)
    expect(blasts(w)).toHaveLength(0)
  })
  it('preserves detached keep shots and natural contact expiry', () => {
    const w = parry({ onInterrupt: 'keep' }, 'shot.hit')
    expect(w.enemies[1].hp).toBe(900)
    expect(w.bullets).toHaveLength(1)
    expect(blasts(w)).toHaveLength(0)
    const contact = parry({ onInterrupt: 'keep', pierce: 0 }, 'shot.hit')
    expect(blasts(contact)).toHaveLength(1)
    expect(ended(contact)[0].forced).toBeUndefined()
    expect(ended(contact)[0].x).toBeCloseTo(0.52)
  })
})

it('also cleans up on direct scheduler cancellation and reports each shot once', () => {
  const w = new World({ targets: 1 })
  const c = w.cast(
    fire({ contact: false }, { shot: { op: 'SpawnProjectile', start: 0, count: 3, projectile: 'p' } }),
  )!
  w.step()
  const active: number[] = []
  w.onTrace((t) => {
    if (t.kind === 'interrupt' || t.kind === 'projectileEnd') active.push(w.activeProjectiles)
  })
  w.cancel(c)
  expect(active).toEqual([0, 0, 0, 0])
  expect(new Set(ended(w).map((t) => t.shot)).size).toBe(3)
  expect(w.bullets.length).toBe(0)
  expect(w.pending).toBe(false)
})
it('stops marker dispatch when a trace subscriber interrupts before the listener', () => {
  const w = new World({ targets: 1 })
  w.cast(
    fire(
      { contact: false, timeline: { beat: { start: 0 } } },
      { bonus: { op: 'HitEvent', on: 'shot.beat', target: 'nearest' } },
    ),
  )
  w.onTrace((t) => {
    if (t.kind === 'signal' && t.note === 'shot.beat') w.interrupt()
  })
  w.step()
  expect(w.stats.damage).toBe(0)
  expect(w.activeProjectiles).toBe(0)
})
