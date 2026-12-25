import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buffLibrary, projectileLibrary, skills } from '../content'
import jobKits from '../content/jobs.json'
import cases from '../content/cases/local.json'
import { JOBS, type Job } from '../packages/runtime'
import { CATALOG, PROJECTILE_CATALOG } from '../packages/schema/catalog'
import { defaultLayout, demoRoute, shortcuts } from '../apps/playground/shortcuts'
import { Training } from '../apps/playground/training'

const still = { x: 0, z: 0 }
const gameFor = (job: Job) => {
  const game = new Training('#id=' + jobKits[job].ids[0], () => {})
  game.profile = job
  game.reset()
  return game
}

function play(game: Training, slot?: number, hold = 0, incomingAt = -1, frames = 180) {
  const held = new Set<number>()
  if (slot !== undefined && hold) held.add(slot)
  for (let i = 0; i < frames; i++) {
    if (i === incomingAt) game.attackHero()
    if (i === hold) held.clear()
    game.tick(still, [], new Set(), { pressed: i === 0 ? slot : undefined, held })
  }
  return game.world.stats
}

describe('built-in job examples', () => {
  it('has 48 separate skill slots, four normal attacks and one shared counter with icons and CLI drills', () => {
    const ids = JOBS.flatMap((job) => jobKits[job].ids)
    const normal = JOBS.map((job) => jobKits[job].basic)
    expect(new Set(ids).size).toBe(48)
    expect(
      skills
        .filter((s) => s.actionType === 'basic')
        .map((s) => s.id)
        .sort(),
    ).toEqual([...normal].sort())
    expect(skills.map((s) => s.id).sort()).toEqual([...ids, ...normal, 'counter'].sort())
    expect(new Set(skills.map((s) => s.icon)).size).toBe(skills.length)
    for (const skill of skills) {
      expect(existsSync('public/skills/' + skill.icon + '.svg'), skill.id).toBe(true)
      expect(
        cases.some((row) => row.skill === skill.id),
        skill.id,
      ).toBe(true)
    }
  })
  it('shows each public command, projectile command, buff and projectile in the authoring examples', () => {
    const steps = skills.flatMap((s) => Object.values(s.steps))
    const flight = Object.values(projectileLibrary).flatMap((p) =>
      Object.values(p.actions ?? {}).flatMap((a) => Object.values(a.steps)),
    )
    // Damage is a legacy spelling of HitEvent.
    expect(Object.keys(CATALOG).filter((op) => !steps.some((s) => s.op === op))).toEqual(['Damage'])
    for (const op of Object.keys(PROJECTILE_CATALOG))
      expect(
        flight.some((s) => s.op === op),
        op,
      ).toBe(true)
    for (const id of Object.keys(buffLibrary))
      expect(
        steps.some((s) => s.buff === id),
        id,
      ).toBe(true)
    for (const id of Object.keys(projectileLibrary))
      expect(
        steps.some((s) => s.projectile === id),
        id,
      ).toBe(true)
  })
  it.each(JOBS)(
    'runs all twelve %s shortcuts without changing the selection or sharing the attack slot',
    (job) => {
      const game = gameFor(job)
      const layout = defaultLayout(game.book.entries, job)
      const bar = shortcuts(game.book.entries, layout)
      expect(layout.ids).toHaveLength(12)
      expect(layout.ids).toEqual(jobKits[job].ids)
      expect(bar.byCode.get('KeyJ')).toBe('basic')
      expect(bar.byCode.get('KeyK')).toBe('dodge')
      expect(bar.byCode.get('KeyL')).toBe('counter')
      const initial = game.current
      for (const { slot, position } of bar.order) {
        const entry = game.book.entries[slot]
        expect(entry.program).toMatchObject({ job, id: layout.ids[position] })
        game.settings = {
          ...game.recommended,
          distance: entry.skill.demo?.distance ?? 3.7,
          targets: entry.skill.demo?.targets ?? 3,
        }
        game.reset()
        game.autoIncoming = true
        const stats = play(game, slot)
        expect(game.current).toBe(initial)
        expect(game.world.hero.job).toBe(job)
        expect(game.world.hero.cast?.program.id).toBe(entry.program.id)
        expect(stats, entry.program.id).toMatchObject({ casts: 1, warnings: 0 })
        expect(stats.damage + stats.healed, entry.program.id).toBeGreaterThan(0)
      }
    },
  )
  it.each(JOBS)('supports one tap, sustained normal attacks and a guarded reply on %s', (job) => {
    const game = gameFor(job)
    const selected = game.current
    expect(game.basic.skill).toMatchObject({ job, id: jobKits[job].basic, actionType: 'basic' })
    expect(play(game, game.basic.slot)).toMatchObject({ casts: 1, hits: 1, warnings: 0 })
    game.reset()
    const stats = play(game, game.basic.slot, 100)
    expect(stats.casts).toBeGreaterThan(1)
    expect(stats.hits).toBeGreaterThan(stats.casts)
    expect(game.world.hero.cast?.active).toBeFalsy()
    game.reset()
    expect(play(game, game.counter.slot, 0, 18)).toMatchObject({ hits: 1, damage: 248, blocked: 1 })
    expect(game.world.hero.hp).toBe(1000)
    expect(game.world.hero.job).toBe(job)
    expect(game.current).toBe(selected)
  })
  it.each(JOBS)('lands every move of the %s demo from its opening position', (job) => {
    const game = gameFor(job)
    const layout = defaultLayout(game.book.entries, job)
    const hits = new Set<string>()
    game.world.onTrace((t) => {
      if (t.kind === 'hit' && t.skill) hits.add(t.skill)
    })
    const route = demoRoute(layout)
    expect(route).toEqual(jobKits[job].chains[0])
    game.setCombo(route)
    game.toggleCombo()
    expect(play(game, undefined, 0, -1, 360)).toMatchObject({ casts: 3, warnings: 0 })
    expect(hits).toEqual(new Set(route))
    expect(game.comboStep).toBe(-1)
  })
  it.each(JOBS)('connects the %s demo through combat state that persists between casts', (job) => {
    const g = gameFor(job)
    const route = demoRoute(defaultLayout(g.book.entries, job))
    g.setCombo(route)
    g.world.hero.hp = 733
    const steps: string[] = []
    g.world.onTrace((t) => steps.push([t.skill, t.kind, t.step, t.target].join('.')))
    g.toggleCombo()
    const result = play(g, undefined, 0, -1, 390)
    const expected = {
      swordsman: [
        'wind_draw.add.expose.101',
        'orbit_blades.remove.weakness.101',
        'orbit_blades.add.lock.101',
        'heavy_strike.remove.freeze.101',
        'heavy_strike.signal.swing_reward.101',
      ],
      assassin: [
        'twin_fang.add.blood.100',
        'venom_edge.remove.bleed.100',
        'venom_edge.add.spread.101',
        'venom_burst.remove.poison.101',
      ],
      archer: [
        'pinning_arrow.add.root.100',
        'split_shot.signal.guided.105',
        'split_shot.add.slow.105',
        'star_rain.hit.area_left.105',
      ],
      mage: [
        'fireball.add.scorch.100',
        'detonate.remove.burn.100',
        'detonate.settle.settle.100',
        'ignition.remove.ember.100',
      ],
    }[job]
    let i = -1
    for (const step of expected) {
      const next = steps.indexOf(step, i + 1)
      expect(next, step).toBeGreaterThan(i)
      i = next
    }
    if (job === 'assassin') expect(result.healed).toBe(96)
    if (job === 'archer') expect(steps.some((s) => s.startsWith('split_shot.spawn.fork.'))).toBe(false)
  })
  it('keeps a full draw separate from J and accepts the precise slow windup boundary', () => {
    const game = new Training('#id=full_draw', () => {})
    for (const ticks of [1, 20, 21, 75]) {
      game.reset()
      expect(play(game, game.current.slot, ticks).damage).toBe(ticks < 21 ? 87 : 474)
    }
    game.reset()
    expect(play(game, game.basic.slot).damage).toBe(63)
    expect(game.current.skill.id).toBe('full_draw')
  })
  it('keeps the current preview usable in an exported book without host actions', () => {
    const id = 'twin_fang'
    const list = skills.filter((s) => s.id === id)
    const game = new Training('#book=' + encodeURIComponent(JSON.stringify({ id, list })), () => {})
    expect(game.book.entries).toHaveLength(1)
    expect(new Set([game.current.slot, game.counter.slot, game.basic.slot]).size).toBe(3)
    expect(play(game, game.basic.slot).damage).toBe(39)
    game.reset()
    expect(play(game, game.counter.slot, 0, 18).blocked).toBe(1)
    expect(game.current.skill.id).toBe(id)
  })
})
