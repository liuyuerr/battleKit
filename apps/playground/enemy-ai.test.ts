import { describe, it, expect } from 'vitest'
import { skills, buffLibrary } from '../../content'
import { compile, dist2, touches, World, type InputKey, type Trace } from '../../packages/runtime'
import { Training } from './training'
import { type EnemyMode } from './enemy-ai'
import slash from './enemies/slash.json'
import bolt from './enemies/bolt.json'

const idle = { x: 0, z: 0 }
const still = new Set<InputKey>()
const program = (id: string) => compile(skills.find((s) => s.id === id)!)
function drill(mode: EnemyMode, distance = 4, id = 'counter', targets = 1) {
  const messages: string[] = [],
    events: Trace[] = []
  const game = new Training('#id=' + id, (m) => messages.push(m))
  game.settings = { targets, distance, targetHp: 1000, defense: 0 }
  game.reset()
  game.setEnemyMode(mode)
  const world = game.world
  world.onTrace((t) => events.push(t))
  const cast = (key: InputKey = 'attack') => game.tick(idle, [key], new Set([key]))
  function until(time: number, motion = idle) {
    while (world.time < time) game.tick(motion, [], still)
  }
  const enemy = world.enemies[0],
    hero = world.hero
  return { game, world, enemy, hero, events, messages, cast, until }
}

describe('host-controlled opponents', () => {
  it('takes a real first cut without a flinch and loses the cast to the second attacker', () => {
    const { hero, world, events, messages, cast, until } = drill('normal', 1.35, 'ignition', 4)
    until(16)
    cast()
    const victim = hero.cast
    until(21)
    expect(hero.hp).toBe(939)
    expect(hero.hurtAt).toBeLessThan(0)
    expect(hero.flashAt).toBe(20)
    expect(hero.cast).toBe(victim)
    expect(victim?.active).toBe(true)
    expect(messages.at(-1)).toContain('稳住招式')
    until(64)
    expect(hero.hp).toBe(878)
    expect(hero.hurtAt).toBe(63)
    expect(victim?.endReason).toBe('hit')
    expect(events.filter((e) => e.kind === 'interrupt' && e.caster === world.hero.id)).toHaveLength(1)
  })

  it('offers unmodified interruptions and an uninterrupted drill with identical hit damage', () => {
    for (const mode of ['none', 'practice'] as const) {
      const { hero, game, messages, cast, until } = drill('normal', 1.35, 'ignition', 4)
      game.aiProtection = mode
      until(16)
      cast()
      until(21)
      expect(hero.hp).toBe(939)
      expect(hero.cast?.active).toBe(mode === 'practice')
      until(64)
      expect(hero.hp).toBe(878)
      expect(messages.filter((m) => m.includes('练招保护'))).toHaveLength(mode === 'practice' ? 2 : 0)
      until(120)
      expect(hero.cast?.endReason).toBe(mode === 'practice' ? 'finish' : 'hit')
    }
  })

  it('keeps the telegraphed bolt interruptible outside practice and lethal in every mode', () => {
    for (const mode of ['none', 'first', 'practice'] as const) {
      for (const lethal of [false, true]) {
        const { hero, game, cast, until } = drill('hard', 4, 'ignition')
        game.aiProtection = mode
        until(71)
        if (lethal) hero.hp = 1
        cast()
        until(79)
        expect(hero.hp).toBe(lethal ? 0 : 894)
        expect(hero.cast?.active).toBe(!lethal && mode === 'practice')
        expect(hero.alive).toBe(!lethal)
      }
    }
  })

  it('does not spend light protection inside armor or refresh it by switching modes', () => {
    const { hero, world, game, messages } = drill('normal', 1, 'ignition', 3)
    const victim = world.cast(
      compile({
        version: 1,
        id: 'armored_test',
        name: '起手霸体',
        element: 'physical',
        duration: 96,
        cooldown: 0,
        icon: 'heavy_strike',
        steps: { protect: { op: 'ArmorWindow', start: 0, endExclusive: 23 } },
      }),
    )!
    for (const enemy of world.enemies) {
      enemy.x = hero.x + 1
      enemy.z = hero.z
      enemy.facing = -1
      world.cast(compile(slash), enemy)
      for (let t = 0; t < 24; t++) world.step()
      if (enemy === world.enemies[1]) {
        expect(victim.active).toBe(true)
        game.setEnemyMode('off')
        game.setEnemyMode('easy')
      }
    }
    expect(hero.hp).toBe(817)
    expect(messages.filter((t) => t.includes('稳住'))).toHaveLength(1)
    expect(victim.endReason).toBe('hit')
  })

  it('does not spend protection on a shield and gives a new cast its own allowance', () => {
    const { hero, world, messages } = drill('normal', 1, 'ignition', 3)
    const spell = compile({
      version: 1,
      id: 'protected_test',
      name: '带盾读条',
      element: 'ice',
      duration: 47,
      cooldown: 0,
      icon: 'sanctuary',
      buffs: { ward: { name: '测试盾', kind: 'shield', duration: 30, value: 61 } },
      steps: { ward: { op: 'AddBuff', start: 0, buff: 'ward', target: 'self' } },
    })
    const first = world.cast(spell)!
    for (const [i, enemy] of world.enemies.entries()) {
      enemy.x = hero.x + 1
      enemy.z = hero.z
      enemy.facing = -1
      if (i === 2) {
        expect(first.endReason).toBe('finish')
        world.cast(program('ignition'))
      }
      world.cast(compile(slash), enemy)
      for (let t = 0; t < 24; t++) world.step()
      expect(hero.hp).toBe(1000 - 61 * i)
      expect(messages.filter((t) => t.includes('稳住'))).toHaveLength(i)
    }
    expect(hero.cast?.active).toBe(true)
  })

  it('keeps basic attacks, heavy hits, lethal hits and dummy drills interruptible', () => {
    for (const mode of ['basic', 'dodge', 'heavy', 'lethal', 'dummy'] as const) {
      const { game, hero, world, enemy, messages } = drill(mode === 'dummy' ? 'off' : 'normal', 1)
      if (mode !== 'heavy') game.aiProtection = 'practice'
      if (mode === 'lethal') hero.hp = 1
      const victim = world.cast(
        compile({
          version: 1,
          id: 'open_test',
          name: '读条',
          element: 'physical',
          duration: 96,
          cooldown: 0,
          icon: 'heavy_strike',
          actionType: mode === 'basic' || mode === 'dodge' ? mode : 'skill',
          steps: { open: { op: 'Pose', pose: 'charge', start: 0, endExclusive: 96 } },
        }),
      )!
      world.cast(compile(mode === 'heavy' ? bolt : slash), enemy)
      for (let t = 0; t < 46; t++) world.step()
      expect(victim.active, mode).toBe(false)
      expect(hero.alive).toBe(mode !== 'lethal')
      expect(messages.some((t) => /稳住|练招保护/.test(t))).toBe(false)
    }
  })

  it('preserves the default owner guard and allows only actors from this world after opt-in', () => {
    const w = new World({ enemyCasts: true }),
      other = new World()
    const p = program('triple_slash')
    expect(w.cast(p, other.enemies[0])).toBeUndefined()
    expect(other.cast(p, other.enemies[0])).toBeUndefined()
    const c = w.cast(p, w.enemies[0])!
    expect(c.actor).toBe(w.enemies[0])
    for (let i = 0; i < 100; i++) w.step([12, 37].includes(i) ? ['attack'] : [])
    expect(c.pressed.attack).toBe(-Infinity)
    expect(w.traces.some((t) => t.kind === 'input')).toBe(false)
    expect(w.pending).toBe(false)
  })
  it.each(['fireball', 'pulse_ring', 'returning_sword', 'meteor_rain', 'chain_lightning'])(
    'uses caster-relative targets for %s, including the default fast path',
    (id) => {
      for (const custom of [false, true]) {
        const w = new World({
          targets: 3,
          distance: 3,
          rules: custom ? { candidates: (_q, pool) => pool } : undefined,
          enemyCasts: true,
        })
        const c = w.cast(program(id), w.enemies[0])!
        for (let i = 0; i < 480 && w.pending; i++) w.step()
        expect(c.endReason).toBe('finish')
        expect(w.hero.hp, id).toBeLessThan(w.hero.maxHp)
        expect(w.enemies.every((e) => e.hp === e.maxHp)).toBe(true)
        expect(w.traces.filter((t) => t.kind === 'hit').map((t) => t.target)).toContain(w.hero.id)
        expect(w.pending).toBe(false)
      }
    },
  )
  it('allows an independent strategy to be injected and cleaned up without changing a player skill', () => {
    let steps = 0,
      stops = 0
    const game = new Training(
      '#id=counter',
      () => {},
      (w) => ({
        tick() {
          steps++
          w.walk(0, 1, w.enemies[0], 0.5)
        },
        stop() {
          stops++
        },
        warnings() {
          return []
        },
      }),
    )
    game.tick(idle, [], still)
    expect(steps).toBe(0)
    game.setEnemyMode('easy')
    game.tick(idle, [], still)
    expect(game.world.enemies[0].z).toBeCloseTo(0.0345)
    game.reset()
    game.setEnemyMode('off')
    game.tick(idle, [], still)
    expect(steps).toBe(1)
    expect(stops).toBe(2)
  })
})

describe('live AI levels', () => {
  it('keeps a passive dummy and an easy opponent still, checking the XZ distance before committing', () => {
    const { game, world, hero, enemy, until } = drill('off', 1.2)
    until(80)
    expect(hero.hp).toBe(1000)
    expect(game.warnings).toBeUndefined()
    hero.z = 2.2
    game.setEnemyMode('easy')
    until(180)
    expect(enemy.cast).toBeUndefined()
    expect(enemy.x).toBe(enemy.origin.x)
    expect(enemy.z).toBe(enemy.origin.z)
    hero.z = 0
    until(191)
    const mark = game.warnings![0]
    expect(mark.source).toBe(enemy.id)
    expect(mark.label).toBe('近身斩')
    expect(mark.progress).toBeCloseTo(0.55)
    expect(touches(mark.area, hero, hero.radius)).toBe(true)
    expect(world.areas).toHaveLength(0)
    expect(hero.hp).toBe(1000)
    until(201)
    expect(world.areas).toEqual([mark.area])
    expect(enemy.pose).toBe('slash')
    expect(enemy.progress).toBeCloseTo(0.48)
    expect(game.warnings).toEqual([])
    expect(hero.hp).toBe(939)
    expect(game.streak).toBe(0)
    expect(game.score).toEqual({ hits: 0, damage: 0 })
    expect(enemy.x).toBe(enemy.origin.x)
  })
  it('uses a fixed swing and allows retreat, dodging, or countering the actual attacker', () => {
    const retreat = drill('easy', 1.3)
    retreat.until(3)
    retreat.until(30, { x: -1, z: 0 })
    expect(retreat.hero.hp).toBe(1000)
    const dodge = drill('easy', 1.3)
    dodge.until(14)
    dodge.cast('dodge')
    dodge.until(29)
    expect(dodge.hero.hp).toBe(1000)
    expect(dodge.events.some((t) => t.reason === 'invulnerable')).toBe(true)
    const guard = drill('easy', 1.3, 'counter', 2)
    guard.world.enemies[1].x = guard.enemy.x
    guard.world.enemies[1].z = 0
    guard.cast()
    guard.until(38)
    expect(guard.hero.hp).toBe(1000)
    expect(guard.enemy.hp).toBe(752)
    expect(guard.world.enemies[1].hp).toBe(1000)
    expect(guard.game.score).toEqual({ hits: 1, damage: 248 })
    expect(guard.events.find((t) => t.kind === 'blocked')).toMatchObject({
      target: 1,
      caster: 100,
      reason: 'guard',
    })
  })
  it.each([
    ['easy', 20],
    ['hard', 78],
  ] as const)('can block the exact impact tick of %s attacks', (mode, at) => {
    const d = drill(mode, mode === 'easy' ? 1.3 : 4)
    d.until(at - 1)
    expect(d.game.warnings?.[0].progress).toBe(1)
    d.cast()
    expect(d.hero.hp).toBe(1000)
    expect(d.enemy.hp).toBe(752)
    expect(d.game.score).toEqual({ hits: 1, damage: 248 })
  })
  it('pursues a moving target on XZ and does not spend the hero’s streak on enemy hits', () => {
    const { hero, enemy, world, events, until, game } = drill('normal', 5)
    until(34, { x: 0, z: 1 })
    expect(enemy.z).toBeGreaterThan(0)
    expect(enemy.x).toBeLessThan(enemy.origin.x)
    until(185)
    expect(hero.hp).toBeLessThan(1000)
    expect(game.streak).toBe(0)
    expect(game.score.damage).toBe(0)
    expect(world.stats.damage).toBe(1000 - hero.hp)
    expect(events.filter((t) => t.kind === 'cast').every((t) => t.skill === 'sparring_slash')).toBe(true)
  })
  it('lets the player leave the lightning circle and interrupt enemy casting', () => {
    const { hero, enemy, world, game, until } = drill('hard', 4)
    until(50)
    const warning = game.warnings![0]
    expect(warning.label).toBe('定点落雷')
    expect(warning.area).toMatchObject({ x: hero.x, z: hero.z, hostile: true })
    until(77, { x: 0, z: 1 })
    expect(game.warnings![0].area).toEqual(warning.area)
    until(78)
    expect(world.areas).toEqual([warning.area])
    expect(world.effects.find((e) => e.step === 'bolt')).toMatchObject({ sound: true })
    expect(world.effects.find((e) => e.step === 'blast')).toMatchObject({ sound: false })
    expect(hero.hp).toBe(1000)
    expect(enemy.hp).toBe(1000)
    const cancel = drill('hard', 4, 'detonate')
    cancel.until(43)
    cancel.cast()
    cancel.until(53)
    expect(cancel.enemy.cast?.endReason).toBe('hit')
    expect(cancel.game.warnings).toEqual([])
    expect(cancel.world.effects.some((e) => e.boundCast === cancel.enemy.cast?.serial)).toBe(false)
    cancel.until(79)
    expect(cancel.hero.hp).toBe(1000)
  })
  it('slows pursuit and leaves a real pause before advancing after lightning', () => {
    const middle = drill('normal', 4)
    const hard = drill('hard', 4)
    middle.until(59)
    hard.until(59)
    expect(middle.enemy.origin.x - middle.enemy.x).toBeCloseTo(0.069 * 0.42 * 60)
    expect(hard.enemy.x).toBe(hard.enemy.origin.x)
    hard.until(132)
    expect(hard.enemy.x).toBe(hard.enemy.origin.x)
    hard.until(152)
    expect(hard.enemy.origin.x - hard.enemy.x).toBeCloseTo(0.069 * 0.48 * 20)
  })
  it('limits the melee approach to one enemy and backs off after the swing', () => {
    const d = drill('hard', 3, 'counter', 5)
    d.until(198)
    expect(d.world.enemies.filter((a) => dist2(a, d.hero) < 2 ** 2)).toHaveLength(1)
    const duel = drill('hard', 1.35)
    duel.until(55)
    const x = duel.enemy.x
    duel.until(86)
    expect(duel.enemy.x).toBeGreaterThan(x + 0.6)
  })
  it('casts a real ranged attack on an idle player and uses melee in between cooldowns', () => {
    const { hero, events, game, until } = drill('hard', 4)
    until(77)
    expect(hero.hp).toBe(1000)
    until(78)
    expect(hero.hp).toBe(894)
    expect(events.find((t) => t.kind === 'damage')).toMatchObject({
      skill: 'sparring_bolt',
      caster: 100,
      target: 1,
      amount: 106,
    })
    until(240)
    expect(events.some((t) => t.kind === 'damage' && t.skill === 'sparring_slash')).toBe(true)
    expect(game.score.damage).toBe(0)
  })
})

describe('evasion, cooldowns and state changes', () => {
  it.each(['meteor_rain', 'poison_mist', 'frost_nova'])(
    'can evade %s without seeing pending player input or gaining immunity',
    (id) => {
      const hard = drill('hard', 3.7, id)
      const normal = drill('normal', 3.7, id)
      for (const d of [hard, normal]) {
        d.cast()
        d.until(5)
        expect(d.events.some((t) => t.skill === 'sparring_step')).toBe(false)
        d.until(125)
        expect(d.enemy.has('invulnerable')).toBe(false)
      }
      expect(hard.events.filter((t) => t.kind === 'cast' && t.skill === 'sparring_step')).toHaveLength(1)
      expect(hard.game.score.hits).toBe(0)
      expect(normal.game.score.hits).toBeGreaterThan(0)
    },
  )
  it.each(['pulse_ring', 'lightning_storm', 'heavy_strike', 'orbit_blades'])(
    'reacts to the shape, not the skill ID, for %s',
    (id) => {
      const source = skills.find((s) => s.id === id)!
      const hash = '#skill=' + encodeURIComponent(JSON.stringify({ ...source, id: 'custom_danger' }))
      const trials = [1.4, 2.5, 3.5, 5.7].map((distance) => {
        const g = new Training(hash, () => {})
        expect(g.current.skill.id).toBe('custom_danger')
        g.settings = { targets: 1, distance, targetHp: 1000, defense: 0 }
        g.setEnemyMode('hard')
        g.reset()
        const steps: number[] = []
        g.world.onTrace((t) => {
          if (t.kind === 'cast' && t.skill === 'sparring_step') steps.push(t.t)
        })
        for (let i = 0; i < 180; i++)
          g.tick(idle, i <= 30 ? ['attack'] : [], i === 0 ? new Set(['attack']) : still)
        for (let i = 1; i < steps.length; i++) expect(steps[i] - steps[i - 1]).toBeGreaterThanOrEqual(96)
        return steps.length
      })
      expect(trials.some((n) => n > 0)).toBe(true)
    },
  )
  it('backs away from an advancing spin before committing to a spell, but can still be caught up close', () => {
    const far = drill('hard', 3.5, 'whirlwind')
    const close = drill('hard', 1.4, 'whirlwind')
    for (const d of [far, close]) {
      d.cast()
      d.until(87)
      expect(d.events.some((t) => t.kind === 'cast' && t.skill === 'sparring_step')).toBe(true)
    }
    expect(far.game.score.hits).toBe(0)
    expect(close.game.score.hits).toBeGreaterThan(1)
  })
  it('does not automatically nullify a homing projectile', () => {
    const { game, cast, until, events } = drill('hard', 5, 'fireball')
    cast()
    until(140)
    expect(events.some((t) => t.skill === 'sparring_step')).toBe(true)
    expect(game.score.damage).toBeGreaterThan(0)
  })
  it('changes difficulty without resetting player combat and cancels a pending hostile area', () => {
    const { game, world, cast, hero, enemy, until } = drill('hard', 4, 'meteor_rain')
    until(48)
    expect(game.warnings![0].label).toBe('定点落雷')
    cast()
    until(62)
    expect(hero.cast?.active).toBe(true)
    const action = hero.cast,
      x = enemy.x,
      wait = game.cooldown(game.current.program)
    const hp = hero.hp
    game.setEnemyMode('off')
    expect(game.world).toBe(world)
    expect(game.warnings).toBeUndefined()
    expect(enemy.cast?.active).toBe(false)
    expect(hero.cast).toBe(action)
    expect(game.cooldown(game.current.program)).toBe(wait)
    until(100)
    expect(hero.hp).toBe(hp)
    expect(enemy.x).toBe(x)
    expect(world.bullets.length).toBeGreaterThan(0)
    game.setEnemyMode('easy')
    until(120)
    expect(game.score.damage).toBe(228)
    expect(enemy.hp).toBe(772)
    const before = world.stats.damage
    game.setEnemyMode('normal')
    expect(world.stats.damage).toBe(before)
    expect(game.score.damage).toBe(228)
    game.reset()
    expect(game.enemyMode).toBe('normal')
    expect(game.score).toEqual({ damage: 0, hits: 0 })
    expect(game.world).not.toBe(world)
  })
  it('does not respawn moving enemies when the player changes slots before the first attack', () => {
    const game = new Training('#id=meteor_rain', () => {})
    const w = game.world
    game.setEnemyMode('normal')
    for (let i = 0; i < 8; i++) game.tick(idle, [], still)
    expect(w.enemies[0].x).toBeLessThan(w.enemies[0].origin.x)
    game.pick(0)
    game.setEnemyMode('off')
    game.pick(1)
    expect(game.world).toBe(w)
  })
  it('suppresses automatic and manual training strikes until switching back to a dummy', () => {
    const { game, events, cast, until } = drill('off', 8)
    game.autoIncoming = true
    cast()
    until(3)
    game.attackHero()
    game.setEnemyMode('easy')
    game.attackHero()
    until(55)
    expect(events.some((t) => t.step === 'incoming')).toBe(false)
    game.setEnemyMode('off')
    until(90)
    cast()
    until(112)
    expect(events.some((t) => t.step === 'incoming' && t.kind === 'blocked')).toBe(true)
  })
  it('keeps enemy starts staggered even when 50 enemies occupy the same point', () => {
    const d = drill('normal', 1.3, 'counter', 50)
    for (const a of d.world.enemies) {
      a.x = d.hero.x + 1.3
      a.z = d.hero.z
    }
    d.until(315)
    const starts = d.events.filter((t) => t.kind === 'cast')
    expect(starts.length).toBeGreaterThanOrEqual(6)
    expect(new Set(starts.map((t) => t.caster)).size).toBe(starts.length)
    for (let i = 1; i < starts.length; i++) expect(starts[i].t - starts[i - 1].t).toBeGreaterThanOrEqual(43)
    expect(d.world.stats.warnings).toBe(0)
    expect(d.hero.alive).toBe(true)
  })
  it('gives a defeated player a safe respawn, then resumes combat', () => {
    const { hero, until, game } = drill('normal', 1.25)
    hero.hp = 10
    until(21)
    expect(hero.alive).toBe(false)
    until(110)
    expect(hero.hp).toBe(1000)
    expect(game.warnings).toEqual([])
    until(148)
    expect(hero.hp).toBe(1000)
    until(175)
    expect(hero.hp).toBe(939)
  })
})

describe('the same status gates apply to enemies', () => {
  function apply(id: string, distance = 4, mode: EnemyMode = 'normal') {
    const d = drill('off', distance)
    const status = compile({
      version: 1,
      name: '限制行动',
      icon: 'counter',
      id: 'test_restrict',
      element: 'shadow',
      duration: 1,
      buffs: { [id]: { ...buffLibrary[id], duration: 110 } },
      steps: { debuff: { op: 'AddBuff', start: 0, target: 'nearest', buff: id } },
    })
    d.world.cast(status)
    d.until(0)
    expect(d.enemy.statuses[0].id).toBe(id)
    d.game.setEnemyMode(mode)
    return d
  }
  it.each(['root', 'freeze', 'stun'])('does not walk through %s and resumes after expiration', (id) => {
    const d = apply(id)
    d.until(105)
    expect(dist2(d.enemy, d.enemy.origin)).toBe(0)
    d.until(225)
    expect(d.enemy.x).toBeLessThan(d.enemy.origin.x)
    expect(d.hero.hp).toBe(939)
  })
  it('slows pursuit, allows a rooted melee strike and blocks lightning while silenced', () => {
    const slow = apply('slow')
    slow.until(50)
    expect(slow.enemy.origin.x - slow.enemy.x).toBeCloseTo(0.069 * 0.42 * 0.6 * 50, 5)
    const close = apply('root', 1.3)
    close.until(25)
    expect(close.hero.hp).toBe(939)
    const silenced = apply('silence', 4, 'hard')
    silenced.until(138)
    expect(silenced.hero.hp).toBe(939)
    expect(silenced.events.some((t) => t.skill === 'sparring_bolt')).toBe(false)
  })
})
