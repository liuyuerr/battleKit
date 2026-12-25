import { describe, expect, it } from 'vitest'
import { skills } from '../../content'
import type { InputKey } from '../../packages/runtime'
import { Training } from './training'
import { code, defaultLayout, equip, shortcuts } from './shortcuts'

const idle = { x: 0, z: 0 }
const play = (id: string) => new Training('#id=' + id, () => {})
const load = (data: unknown) => new Training('#skill=' + encodeURIComponent(JSON.stringify(data)), () => {})

function run(id: string, command: InputKey, keys: (tick: number) => InputKey[] = () => []) {
  const game = play(id)
  for (let tick = 0; tick < 200; tick++) {
    const down = keys(tick)
    if (tick === 0) down.push(command)
    game.tick(idle, down, new Set(tick === 0 ? [command] : []))
  }
  return game.world
}

describe('playground', () => {
  it('validates edited skills, preserves the library and recovers from invalid links', () => {
    const base = skills[0]
    const edit = load({ ...base, name: '临时修改' })
    expect(edit.current.skill.name).toBe('临时修改')
    expect(edit.book.entries).toHaveLength(skills.length)
    expect(base.name).not.toBe('临时修改')
    expect(load({ ...base, id: 'new_example' }).book.entries).toHaveLength(skills.length + 1)
    expect(load({ ...base, duration: 0 }).book.warning).toBeTruthy()
    expect(play('unknown').book.warning).toBeTruthy()
    expect(new Training('#skill=%ZZ', () => {}).current.skill).toBe(base)
  })

  it('preserves position and cooldowns on switching in combat and uses configured targets on reset', () => {
    const game = play('ember_dash')
    game.tick({ x: -1, z: 0 }, ['attack'], new Set(['attack']))
    const original = game.world
    game.pick(1)
    expect(game.world).toBe(original)
    expect(game.cooldown(game.book.entries[0].program)).toBeGreaterThan(0)
    game.settings = { distance: 5, targets: 1, targetHp: 500, defense: 60 }
    game.reset()
    expect(game.world.enemies).toHaveLength(1)
    expect(game.world.enemies[0]).toMatchObject({ hp: 500, defense: 60 })
    expect(game.world.enemies[0].x - game.world.hero.x).toBeCloseTo(5)
  })

  it('requires real input windows for combos, charge, and counter attacks', () => {
    const light = run('heavy_strike', 'attack')
    const heavy = run('heavy_strike', 'attack', (t) => (t > 0 && t < 30 ? ['attack'] : []))
    expect(heavy.stats.damage).toBeGreaterThan(light.stats.damage)
    const single = run('triple_slash', 'attack')
    const full = run('triple_slash', 'attack', (t) => (t === 16 || t === 42 ? ['attack'] : []))
    expect(full.stats.damage).toBeGreaterThan(single.stats.damage)
    const missed = run('counter', 'attack')
    expect(missed).toMatchObject({ hero: { hp: 1000 }, stats: { damage: 0, blocked: 0 } })
    const guard = play('counter')
    guard.autoIncoming = true
    guard.tick(idle, ['attack'], new Set(['attack']))
    while (guard.world.time < 50) guard.tick(idle, [], new Set())
    const blocked = guard.world
    expect(blocked.hero.hp).toBe(blocked.hero.maxHp)
    expect(blocked.stats.blocked).toBe(1)
    expect(blocked.stats.damage).toBeGreaterThan(0)
  })

  it('lets the player walk with burn still active and keeps all three single-hit ticks', () => {
    const game = play('ember_dash')
    const w = game.world
    const burns: number[][] = []
    w.onTrace((t) => {
      if (t.step === 'dot' && t.kind === 'damage') burns.push([t.t, t.amount])
    })
    game.tick(idle, ['attack'], new Set(['attack']))
    while (w.time < 40) game.tick(idle, [], new Set())
    expect(w.hero.cast?.active).toBe(false)
    expect(w.pending).toBe(true)
    expect(w.enemies[0].statuses[0]).toMatchObject({ id: 'burn', stacks: 1 })
    const z = w.hero.z
    game.tick({ x: 0, z: 1 }, [], new Set())
    expect(w.hero.z).toBeGreaterThan(z)
    expect(w.hero.pose).toBe('run')
    while (w.time < 77) game.tick(idle, [], new Set())
    expect(burns).toEqual([
      [32, 18],
      [47, 18],
      [62, 18],
    ])
    expect(w.stats.damage).toBe(240)
    expect(w.pending).toBe(false)
  })

  it('stacks successive real hits on the same target without resetting the burn tick timer', () => {
    const game = play('ember_dash')
    const w = game.world
    const applied: number[][] = [],
      ticks: number[][] = []
    w.onTrace((t) => {
      if (t.target !== 100) return
      if (t.step === 'scorch' && t.kind === 'add') applied.push([t.t, t.amount])
      if (t.step === 'dot' && t.kind === 'damage') ticks.push([t.t, t.amount])
    })
    for (let i = 0; i <= 161; i++) {
      const pressed = [0, 26, 41, 42, 84].includes(i)
      game.tick(idle, pressed ? ['attack'] : [], new Set(pressed ? ['attack'] : []))
      if (i === 101) {
        expect(w.enemies[0].statuses).toHaveLength(1)
        expect(w.enemies[0].statuses[0]).toMatchObject({ stacks: 3, expires: 161 })
        expect(w.enemies[0].statuses[0].cast).toBe(w.hero.cast)
      }
    }
    expect(w.stats.casts).toBe(3)
    expect(applied).toEqual([
      [17, 1],
      [59, 2],
      [101, 3],
    ])
    expect(ticks).toEqual([
      [32, 18],
      [47, 18],
      [62, 36],
      [77, 36],
      [92, 36],
      [107, 54],
      [122, 54],
      [137, 54],
      [152, 54],
    ])
    expect(w.enemies[0].statuses).toHaveLength(0)
  })
})

describe('independent skill shortcuts', () => {
  function tick(g: Training, pressed?: number, held: number[] = []) {
    g.tick(idle, [], new Set(), { pressed, held: new Set(held) })
  }
  it('binds built-ins by ID, keeps counter available in a partial book and uses spare keys for copies', () => {
    const original = skills.find((s) => s.id === 'fireball')!
    const extra = { ...original, id: 'fireball_copy' }
    const g = new Training(
      '#book=' + encodeURIComponent(JSON.stringify({ id: extra.id, list: [extra, original] })),
      () => {},
    )
    const bar = shortcuts(g.book.entries)
    expect(bar.byCode.get('Digit1')).toBe(1)
    expect(bar.byCode.get('Digit2')).toBe(0)
    expect(bar.cycle).toEqual([1, 0])
    expect(g.counter.program.id).toBe('counter')
    expect(g.counter.slot).toBe(2)
    tick(g, g.counter.slot)
    expect(g.active).toBe(g.counter)
    expect(g.current.skill.id).toBe(extra.id)
    expect(g.book.entries).toHaveLength(2)
  })
  it.each([
    { keys: '123', at: [0, 21, 48], distance: 4.1, damage: 591 },
    { keys: 'QEEEF', at: [0, 15, 30, 56, 84], distance: 2.5, damage: 676 },
    // At this range three outgoing blades connect, all seven converge and the final sword lands.
    { keys: 'QEF', swords: true, at: [0, 11, 28], distance: 4.1, damage: 180 + 120 + 3 * 68 + 7 * 22 + 265 },
    { keys: '4~V', at: [0, 20, 44], distance: 3.1, damage: 630 },
    { keys: 'ZXC', at: [0, 13, 29], distance: 3.1, damage: 691 },
  ])('lands the grouped $keys sequence in one encounter', ({ keys, at, distance, damage, swords }) => {
    const g = play('counter')
    g.settings = { targets: 1, distance, targetHp: 10000, defense: 0 }
    g.reset()
    const layout = defaultLayout(g.book.entries)
    if (swords) ['returning_sword', 'marked_blades', 'blade_fan'].forEach((id, i) => equip(layout, i + 5, id))
    const bar = shortcuts(g.book.entries, layout)
    const events = new Map(at.map((t, i) => [t, bar.byCode.get(code(keys[i]))]))
    for (let t = 0; t < 385; t++) {
      const requested = events.get(t)
      tick(g, typeof requested === 'number' ? requested : undefined)
    }
    expect(g.current.skill.id).toBe('counter')
    expect(g.world.stats.casts).toBe(3)
    expect(g.score.damage).toBe(damage)
    if (keys === '123') expect(g.detonation?.layers).toBe(2)
  })
  it('uses the supplied skill order, keeps the selected skill and never restages a shortcut cast', () => {
    const sample = (id: string) => skills.find((s) => s.id === id)!
    const list = [sample('counter'), sample('triple_slash'), sample('fireball')]
    const g = new Training('#book=' + encodeURIComponent(JSON.stringify({ id: 'counter', list })), () => {})
    const w = g.world
    const picked = g.current
    tick(g, 2)
    expect(g.world).toBe(w)
    expect(g.active?.program.id).toBe('fireball')
    expect(g.current).toBe(picked)
    expect(g.cooldown(picked.program)).toBe(0)
    while (w.time < 42) tick(g)
    expect(g.cooldown(g.book.entries[2].program)).toBeGreaterThan(0)
    tick(g, 2)
    expect(w.stats.casts).toBe(1)
    tick(g, 0)
    expect(g.active).toBe(picked)
    expect(w.stats.casts).toBe(2)
    expect(w.time).toBe(44)
  })
  it.each(['move', 'skill'])(
    'keeps all seven returning blades and the finisher after a %s cancel',
    (reason) => {
      const g = play('blade_fan')
      g.profile = 'swordsman'
      g.settings = { targets: 1, distance: 4.1, targetHp: 10000, defense: 0 }
      g.reset()
      const kit = defaultLayout(g.book.entries, 'swordsman')
      const bar = shortcuts(g.book.entries, kit)
      const impacts: string[] = []
      g.world.onTrace((t) => {
        if (t.kind === 'damage' && t.skill === 'blade_fan') impacts.push(t.step)
      })
      tick(g, bar.byCode.get('KeyC') as number)
      const launched = g.world.hero.cast!
      while (!g.cancelMove && launched.active) tick(g)
      if (reason === 'move') g.tick({ x: -1, z: 0 }, [], new Set())
      else tick(g, g.counter.slot)
      expect(launched.endReason).toBe(reason)
      while (g.world.time < 200) tick(g)
      expect(impacts.filter((id) => id === 'graze')).toHaveLength(7)
      expect(impacts.at(-1)).toBe('blast')
    },
  )
  it.each([10, 14])('does not feed a different shortcut into an open combo window at F%i', (frame) => {
    const g = play('counter')
    const moves: string[] = []
    g.world.onTrace((t) => {
      if (t.kind === 'cast') moves.push(t.skill!)
    })
    let accepted = 0
    g.world.onTrace((t) => {
      if (t.kind === 'input') accepted++
    })
    for (let t = 0; t < 80; t++) tick(g, t === 0 ? 1 : t === frame ? 4 : undefined)
    // A different key cannot continue the combo. After F12 it may instead cancel into a new skill.
    expect(accepted).toBe(0)
    expect(moves).toEqual(frame < 12 ? ['triple_slash'] : ['triple_slash', 'fireball'])
    expect(g.world.hero.cast?.active).toBe(false)
    expect(g.current.program.id).toBe('counter')
  })
  it('does not let a second key or a selection change supply another skill’s charge', () => {
    const charged = (keepOriginal: boolean) => {
      const g = play('counter')
      let accepts = 0
      g.world.onTrace((t) => {
        if (t.kind === 'input') accepts++
      })
      tick(g, 2)
      g.pick(1)
      for (let i = 1; i < 48; i++) tick(g, undefined, keepOriginal ? [2] : [1])
      expect(g.current.program.id).toBe('triple_slash')
      return accepts
    }
    expect(charged(false)).toBe(0)
    expect(charged(true)).toBe(1)
  })
  it('keeps the next-key hint after a short cast, but clears it on expiry, hit, selection or a missed stage', () => {
    const g = play('orbit_blades')
    const cast = (frames: number) => {
      g.reset()
      tick(g, g.current.slot)
      for (let i = 1; i < frames; i++) tick(g)
    }
    cast(19)
    expect(g.active).toBeUndefined()
    expect(g.followSource).toBe(g.current)
    for (let i = 0; i < 46; i++) tick(g)
    expect(g.followSource).toBeUndefined()
    cast(7)
    g.attackHero()
    tick(g)
    expect(g.followSource).toBeUndefined()
    cast(19)
    g.pick(1)
    expect(g.followSource).toBeUndefined()
    cast(32)
    expect(g.current.skill.id).toBe('triple_slash')
    expect(g.followSource).toBeUndefined()
  })
  it('keeps the inspected skill through the demonstration', () => {
    const g = play('counter')
    g.toggleCombo()
    for (let i = 0; i < 135; i++) {
      tick(g)
      expect(g.current.program.id).toBe('counter')
    }
    expect(g.world.stats.casts).toBe(3)
  })
  it('enforces the same opening, slot cooldown, interrupt and death locks', () => {
    const g = play('fireball')
    tick(g, 6)
    for (let i = 0; i < 9; i++) tick(g)
    tick(g, 11)
    expect(g.active?.program.id).toBe('whirlwind')
    g.attackHero()
    tick(g)
    expect(g.world.hero.hp).toBe(915)
    expect(g.world.hero.cast?.endReason).toBe('hit')
    tick(g, 11)
    expect(g.active?.program.id).toBe('counter')
    g.world.interrupt()
    tick(g, 11)
    expect(g.world.stats.casts).toBe(2)
    g.world.hero.hp = 0
    tick(g, 0)
    expect(g.world.stats.casts).toBe(2)
  })
})
