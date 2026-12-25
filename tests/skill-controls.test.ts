import { it, expect, describe } from 'vitest'
import { skills } from '../content'
import { rehearse } from '../apps/editor/rehearse'
import { Training } from '../apps/playground/training'
import { compile, World, Preview, type InputKey, type Skill } from '../packages/runtime'

const doc = (id: string) => structuredClone(skills.find((s) => s.id === id)!)
const game = (id: string) => new Training('#id=' + id, () => {})
const still = { x: 0, z: 0 },
  north = { x: 0, z: 1 }
const zero = new Set<InputKey>(),
  attack = new Set<InputKey>(['attack'])
function advance(g: Training, t: number, keyFrames: number[] = [0], motion = still, hold = 0) {
  while (g.world.time < t) {
    const i = g.world.time + 1,
      j = keyFrames.includes(i)
    g.tick(motion, j || i < hold ? ['attack'] : [], j ? attack : zero)
  }
  return g.world
}
describe('one attack control, authored input and armor', () => {
  it('uses only the selected skill for tap and hold', () => {
    expect(advance(game('heavy_strike'), 95).stats.damage).toEqual(94 + 12)
    expect(advance(game('heavy_strike'), 95, [0], still, 24).stats.damage).toEqual(912 + 3 * 19)
    const g = game('ember_dash')
    advance(g, 90, [0], still, 40)
    expect(g.world.hero.cast?.program.id).toBe('ember_dash')
    expect(g.world.stats.casts).toBe(1)
    const custom = doc('heavy_strike')
    custom.id = 'another'
    custom.steps.hold.input = 'charge'
    expect(
      advance(
        new Training('#skill=' + encodeURIComponent(JSON.stringify(custom)), () => {}),
        110,
        [0],
        still,
        24,
      ).stats.damage,
    ).toBe(912 + 6 * 19)
  })
  it('allows ordinary hits in windup and still completes a released light or full strike', () => {
    for (const length of [1, 35]) {
      for (const when of [12, 35, 36, 40]) {
        const g = game('heavy_strike')
        advance(g, when - 1, [0], still, length)
        g.attackHero()
        const w = advance(g, 110, [0], still, length)
        expect(w.hero.hp).toBe(915)
        expect(w.stats.damage).toBe(when < 36 ? 0 : length < 24 ? 94 + 2 * 12 : 912 + 6 * 19)
      }
    }
  })
})
describe('separate stepping, combo and running', () => {
  it('takes a cast before free movement, keeps only the step of the authored attack', () => {
    const g = game('triple_slash')
    const { hero } = g.world
    advance(g, 15, [0], north)
    expect(hero.z).toBeCloseTo(hero.origin.z)
    expect(hero.x - hero.origin.x).toBeCloseTo(0.82)
    expect(g.cancelSkill).toBe(true)
    expect(g.cancelMove).toBe(false)
    advance(g, 16, [0], north)
    expect(g.cancelMove).toBe(true)
    advance(g, 17, [0], north)
    expect(hero.z - hero.origin.z).toBeCloseTo(0.069)
    expect(hero.cast?.endReason).toBe('move')
  })
  it.each([
    [16, 42],
    [17, 43],
    [8, 33],
  ])('keeps accepted attacks ahead of held movement at %i and %i', (second, last) => {
    const g = game('triple_slash')
    const w = advance(g, 70, [0, second, last], north)
    expect(w.stats.damage).toBe(590)
    expect(w.stats.casts).toBe(1)
    expect(w.hero.z - w.hero.origin.z).toBeCloseTo(0)
    expect(w.hero.x - w.hero.origin.x).toBeCloseTo(1.14)
    expect(g.cancelMove).toBe(false)
    advance(g, 72, [], north)
    expect(w.hero.z - w.hero.origin.z).toBeCloseTo(0.069)
  })
  it('does not restart from the first cut on a fourth press in the final recovery', () => {
    const w = advance(game('triple_slash'), 94, [0, 16, 42, 70, 84])
    expect(w.stats.casts).toBe(1)
    expect(w.stats.damage).toBe(590)
  })
  it('prioritizes a valid different skill rather than canceling it with an old direction', () => {
    const g = game('triple_slash')
    const w = advance(g, 12, [0], north)
    const c = w.hero.cast!
    g.pick(g.book.entries.findIndex((i) => i.skill.id === 'fireball'))
    advance(g, 13, [13], north)
    expect(c.endReason).toBe('skill')
    expect(w.hero.cast?.program.id).toBe('fireball')
    expect(w.hero.z).toBeCloseTo(w.hero.origin.z)
  })
})
describe('channel or detached emission', () => {
  it('ignores steering until whirlwind ends and does not allow manually escaping its active hits', () => {
    const g = game('whirlwind')
    const w = advance(g, 33, [0], north)
    expect(w.hero.cast?.active).toBe(true)
    g.tick(north, ['dodge'], new Set(['dodge']))
    expect(w.hero.cast?.program.id).toBe('whirlwind')
    advance(g, 84, [], north)
    expect(w.hero.z).toBeCloseTo(w.hero.origin.z)
    expect(w.stats.damage).toBe(546)
    advance(g, 92, [], north)
    expect(w.hero.z).toBeGreaterThan(w.hero.origin.z)
    const other = game('whirlwind')
    advance(other, 35)
    other.attackHero()
    const end = advance(other, 88)
    expect(end.hero.cast?.endReason).toBe('hit')
    expect(end.stats.damage).toBeLessThan(546)
    expect(end.effects.some((e) => e.cue === 'vortex')).toBe(false)
  })
  it('finishes the four sword summon without input, then follows movement and survives a hit', () => {
    const g = game('orbit_blades')
    const w = advance(g, 15)
    expect(w.hero.cast?.active).toBe(false)
    expect(w.bullets).toHaveLength(4)
    g.attackHero()
    advance(g, 35, [], north)
    expect(w.hero.z - w.hero.origin.z).toBeCloseTo(0.069 * 20)
    expect(w.hero.x).toBe(w.hero.origin.x)
    expect(w.bullets).toHaveLength(4)
    expect(advance(game('orbit_blades'), 155).stats.damage).toBe(258)
  })
  it.each(['meteor_rain'])('keeps %s collision, burst and damage after walking out', (id) => {
    const g = game(id)
    const w = advance(g, 19)
    advance(g, 58, [], north)
    expect(w.stats.damage).toBe(684)
    expect(w.effects.map((e) => e.cue)).toEqual(expect.arrayContaining(['burst', 'shockwave']))
    expect(w.hero.z - w.hero.origin.z).toBeGreaterThan(2)
  })
})
describe('guarded retaliation', () => {
  it('never damages either side on L alone in the arena, including legacy drill data', () => {
    const g = game('counter')
    const w = advance(g, 120)
    expect([w.hero.hp, w.stats.damage, w.stats.blocked]).toEqual([1000, 0, 0])
  })
  it.each([0, 1, 5, 6, 18, 29, 30, 35])('distinguishes a real blocked attack from a miss at F%i', (at) => {
    const g = game('counter')
    const guarded = at >= 0 && at < 30
    advance(g, at - 1)
    g.attackHero()
    const w = advance(g, 100)
    expect([w.hero.hp, w.stats.damage, w.stats.blocked]).toEqual(guarded ? [1000, 248, 1] : [915, 0, 0])
    expect(w.enemies[0].hp).toBe(guarded ? 752 : 1000)
    expect(w.enemies[1].hp).toBe(1000)
  })
  it('preserves an authored windup when a custom counter opens later', () => {
    const delayed = doc('counter')
    delayed.steps.parry.start = 6
    for (const t of [0, 5, 6]) {
      const result = new Preview(delayed, { incomingAt: t }).seek(60).world
      expect(result.hero.hp).toBe(t < 6 ? 915 : 1000)
      expect(result.stats.damage).toBe(t < 6 ? 0 : 248)
    }
  })
  it('does not react to ignored attacks, generic shields or invulnerability', () => {
    for (const reason of ['absorbed', 'invulnerable', 'zero_damage', 'project_rule']) {
      const w = new Preview(doc('counter'), {
        rules: { hit: (e, local) => (e.source === 'incoming' ? { status: 'blocked', reason } : local(e)) },
      }).seek(90).world
      expect(w.stats.damage).toBe(0)
      expect(w.hero.x).toBe(w.hero.origin.x)
    }
  })
  it('uses the same window against a direct hit from an enemy ability', () => {
    const w = new World({ players: 2, targets: 1, rules: { compareTargets: (a, b) => b.id - a.id } })
    const attacker = w.players[1]
    attacker.team = 'enemy'
    attacker.x = w.hero.x + 1.85
    attacker.z = w.hero.z
    w.enemies[0].x = attacker.x
    w.enemies[0].z = attacker.z
    const hit: Skill = {
      version: 1,
      id: 'test_attack',
      element: 'wind',
      icon: 'counter',
      name: 'attack',
      duration: 25,
      steps: {
        cut: { op: 'AreaQuery', start: 10, shape: 'circle', radius: 3, side: 'enemy', excludeSelf: true },
        damage: { op: 'HitEvent', on: 'cut.hit', power: 1 },
      },
    }
    w.cast(compile(doc('counter')))
    w.cast(compile(hit), attacker)
    for (let t = 0; t < 70; t++) w.step()
    expect(w.hero.hp).toBe(1000)
    expect(attacker.hp).toBe(attacker.maxHp - 248)
    expect(w.enemies[0].hp).toBe(w.enemies[0].maxHp)
  })
})

it('attributes incoming damage and its block to the actual enemy in the log', () => {
  for (const t of [30, 18]) {
    const w = new Preview(doc('counter'), { incomingAt: t }).seek(60).world
    const event = w.traces.find((t) => t.step === 'incoming' && ['blocked', 'damage'].includes(t.kind))
    expect(event?.target).toBe(w.hero.id)
    expect(event?.caster).toBe(w.enemies[0].id)
    const frame = new Preview(doc('counter'), { incomingAt: t }).seek(t).world
    const cue = frame.effects.find(
      (e) => e.cue === (t === 30 ? 'damage' : 'blocked') && e.target === frame.hero.id,
    )
    expect(cue?.source).toBe(w.enemies[0].id)
    if (t === 18) expect(cue?.defense).toBe('guard')
  }
})

it('shows the defender separately from damage dealt to the attacker in the rehearsal', () => {
  const s = doc('counter')
  const program = compile(s)
  const run = (incomingAt: number) => rehearse(s, { incomingAt }, program).results
  const blocked = run(18)
  expect(blocked.find((t) => t.track === '受击预演')).toMatchObject({
    label: '格挡成功',
    worldFrame: 18,
    locked: true,
  })
  expect(blocked.find((t) => t.track === '生命变化')).toMatchObject({ label: '-248', worldFrame: 18 })
  expect(run(0).find((t) => t.track === '受击预演')?.label).toBe('格挡成功')
  const late = run(30)
  expect(late.find((t) => t.track === '受击预演')?.label).toContain('85')
  expect(late.some((t) => t.track === '生命变化')).toBe(false)
  expect(run(-1).some((t) => t.track === '受击预演' || t.track === '生命变化')).toBe(false)
})
it('keeps a successful block separate from invulnerability, absorption and an unvalued direct hit', () => {
  const s = doc('counter')
  for (const kind of ['shield', 'invulnerable'] as const) {
    const g = structuredClone(s)
    g.buffs = { ward: { kind, name: 'ward', value: 250, duration: 30 } }
    g.steps.ward_buff = { op: 'AddBuff', target: 'self', start: 0, buff: 'ward' }
    g.steps.parry.start = 20
    const a = new Preview(g, { incomingAt: 15 }).seek(22).world
    expect(a.hero.hp).toBe(1000)
    expect(a.stats.damage).toBe(0)
    expect(a.stats.blocked).toBe(1)
    if (kind === 'invulnerable') {
      g.steps.parry.start = 6
      const b = new Preview(g, { incomingAt: 15 }).seek(22).world
      expect(b.stats.damage).toBe(0)
    }
  }
  const noDamage = new Preview(s, { rules: { damage: () => 0 } }).seek(23).world
  expect(noDamage.stats.damage).toBe(0)
  expect(noDamage.hero.cast?.flagged.has('parry.block')).toBe(false)
})
