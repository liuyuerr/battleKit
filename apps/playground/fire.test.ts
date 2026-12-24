import { describe, expect, it } from 'vitest'
import { skills } from '../../content'
import { remainingDamage, type InputKey, type Skill } from '../../packages/runtime'
import { BattleLabels } from '../../packages/renderer/fx'
import { Training } from './training'

const skill = (id: string) => structuredClone(skills.find((s) => s.id === id)!)
const linked = (list: unknown[], id = 'detonate') =>
  new Training('#book=' + encodeURIComponent(JSON.stringify({ list, id })), () => {})
const start = () => new Training('#id=detonate', () => {})
const idle = { x: 0, z: 0 }
const noInput = new Set<InputKey>()
function until(game: Training, frame: number) {
  while (game.world.time < frame) game.tick(idle, [], noInput)
}

describe('battle label placement', () => {
  it('preserves health labels, shifts damage clear of the right panel, and reuses space on a new frame', () => {
    const labels = new BattleLabels()
    labels.reset(568, 320, { left: 392, bottom: 102 })
    const hp = labels.place(405, 108, 25, 10)!
    const first = labels.place(405, 101, 20, 24, true)!
    const next = labels.place(405, 101, 20, 24, true)!
    expect(hp).toEqual({ x: 405, y: 108 })
    expect(first.x + 20).toBeLessThan(392)
    expect(next.y + 24).toBeLessThanOrEqual(first.y)
    labels.reset(568, 320)
    expect(labels.place(405, 101, 20, 24, true)).toEqual({ x: 405, y: 101 })
  })
})

describe('linked playground books', () => {
  it('uses the editor order and selected ID, including skills outside the built-in roster', () => {
    const added: Skill = { ...skill('counter'), id: 'authored', name: '我的技能' }
    const game = linked([skill('fireball'), added], 'authored')
    expect(game.book.linked).toBe(true)
    expect(game.book.entries.map((e) => e.program.id)).toEqual(['fireball', 'authored'])
    expect(game.current.program.name).toBe('我的技能')
    expect(game.combo).toHaveLength(0)
    game.toggleCombo()
    until(game, 2)
    expect(game.world.stats.casts).toBe(0)
    expect(game.current.legacyCharge).toBe(false)
  })

  it('rejects malformed lists atomically, including duplicates and invalid unselected skills', () => {
    const selected = skill('detonate')
    const bad = [
      linked([]),
      linked([selected], 'missing'),
      linked([selected, { ...selected }]),
      linked([selected, { ...skill('fireball'), duration: 0 }]),
      linked([selected, null]),
      linked(
        Array.from({ length: 121 }, (_, i) => ({ ...selected, id: 'copy_' + i })),
        'copy_0',
      ),
      new Training('#book=%ZZ', () => {}),
    ]
    for (const g of bad) {
      expect(g.book.warning).toBeTruthy()
      expect(g.book.linked).toBe(false)
      expect(g.book.entries).toHaveLength(skills.length)
      expect(g.current.skill).toBe(skills[0])
    }
  })

  it('plays a reordered book with locally edited damage, without mutating the originals', () => {
    const finisher = skill('detonate')
    finisher.steps.strike.power = 2
    const game = linked([finisher, skill('ember_dash'), skill('fireball')])
    expect(game.combo).toEqual([2, 1, 0])
    game.toggleCombo()
    until(game, 120)
    expect(game.detonation).toMatchObject({ direct: 280, settlement: 72, layers: 2 })
    expect(game.world.stats.damage).toBe(785)
    expect(skill('detonate').steps.strike.power).toBe(1)
  })

  it('propagates single-skill shared overrides to every referencing cast but never edits the source roster', () => {
    const custom = skill('detonate')
    custom.buffs!.burn.dotPower = 0.3
    const game = new Training('#skill=' + encodeURIComponent(JSON.stringify(custom)), () => {})
    expect(game.book.warning).toBe('')
    for (const index of game.combo) expect(game.book.entries[index].program.buffs.burn.dotPower).toBe(0.3)
    game.toggleCombo()
    until(game, 90)
    expect(game.detonation).toMatchObject({ direct: 140, settlement: 120, layers: 2 })
    expect(game.world.stats.damage).toBe(753)
    expect(skill('fireball').buffs!.burn.dotPower).toBe(0.18)
  })

  it('rejects inconsistent shared definitions before any casts enter the world', () => {
    const custom = skill('fireball')
    custom.buffs!.burn.duration = 100
    const game = linked([custom, skill('ember_dash'), skill('detonate')])
    expect(game.book.linked).toBe(false)
    expect(game.book.warning).toContain('burn')
    expect(game.current.skill).toBe(skills[0])
    game.toggleCombo()
    until(game, 120)
    expect(game.world.stats.casts).toBe(3)
  })

  it('keeps an old private inline burn isolated from shared status references', () => {
    const own = skill('ember_dash')
    own.buffs = { burn: { kind: 'mark', name: '旧版', duration: 30, interval: 5 } }
    const hash = '#skill=' + encodeURIComponent(JSON.stringify(own))
    const game = new Training(hash, () => {})
    expect(game.book.warning).toBe('')
    expect(game.current.program.buffs.burn.scope).toBe('skill')
    expect(game.book.entries[game.combo[0]].program.buffs.burn.scope).toBe('caster')
    expect(linked([own, skill('detonate')]).book.warning).toBe('')
  })
})

describe('live burn combo', () => {
  it('uses three natural casts in one world, preserving clock, health, knockback and pending burn damage', () => {
    const game = start()
    const w = game.world
    const target = w.enemies[0]
    const casts: [string | undefined, number][] = []
    w.onTrace((e) => {
      if (e.kind === 'cast') casts.push([e.skill, e.t])
    })
    game.toggleCombo()
    until(game, 38)
    expect(game.burn).toMatchObject({ stacks: 1, expires: 98, nextTick: 53 })
    expect(remainingDamage(game.burn!)).toBe(54)
    expect(target.hp).toBe(843)
    until(game, 54)
    expect(game.burn).toMatchObject({ stacks: 2, expires: 114, nextTick: 68 })
    expect(target.x).toBeGreaterThan(target.origin.x)
    expect(target.hp).toBe(639)
    expect(remainingDamage(game.burn!)).toBe(144)
    until(game, 85)
    expect(remainingDamage(game.burn!)).toBe(72)
    expect(target.hp).toBe(567)
    until(game, 86)
    expect(game.burn).toBeUndefined()
    expect(game.detonation).toMatchObject({ direct: 140, settlement: 72, layers: 2 })
    expect(game.detonation?.targets).toEqual(new Set([target.id]))
    expect(target.hp).toBe(355)
    until(game, 130)
    expect(w).toBe(game.world)
    expect(casts).toEqual([
      ['fireball', 0],
      ['ember_dash', 37],
      ['detonate', 78],
    ])
    expect(w.stats).toMatchObject({ casts: 3, damage: 645, warnings: 0 })
    expect(game.comboStep).toBe(-1)
    expect(game.current.program.id).toBe('detonate')
  })

  it('sums actual damage across distinct enemies without double-counting settle summaries', () => {
    const game = new Training('#id=ember_dash', () => {})
    game.toggleCombo()
    until(game, 86)
    expect(game.detonation).toMatchObject({ direct: 360, settlement: 72, layers: 3 })
    expect(game.detonation?.targets.size).toBe(3)
    expect(game.world.stats.damage).toBe(1076)
  })

  it('reports only effective settled damage when a low-HP target dies mid-settlement', () => {
    const game = start()
    game.settings = { ...game.recommended, targetHp: 600 }
    game.reset()
    game.toggleCombo()
    until(game, 87)
    expect(game.detonation).toMatchObject({ direct: 140, settlement: 27 })
    expect(game.world.stats).toMatchObject({ damage: 600, kills: 1 })
    expect(game.world.enemies[0].hp).toBe(0)
  })

  it('cancels the queue while allowing an already launched projectile to run naturally', () => {
    const game = start()
    game.toggleCombo()
    until(game, 23)
    game.toggleCombo()
    until(game, 110)
    expect(game.world.stats).toMatchObject({ casts: 1, damage: 211 })
    expect(game.detonation).toBeUndefined()
    expect(game.comboStep).toBe(-1)
  })

  it('honors cooldowns, manual picks, dodge gates and resets', () => {
    const game = start()
    const fireball = game.book.entries[game.combo[0]]
    game.world.hero.cooldowns.set(fireball.program.id, 10)
    game.toggleCombo()
    until(game, 12)
    expect(game.world.stats.casts).toBe(0)
    expect(game.comboStep).toBe(-1)
    game.toggleCombo()
    until(game, 15)
    game.pick(game.combo[2])
    expect(game.comboStep).toBe(-1)
    until(game, 60)
    expect(game.world.stats.casts).toBe(1)
    game.reset()
    game.toggleCombo()
    until(game, 8)
    game.tick(idle, ['dodge'], new Set(['dodge']))
    until(game, 130)
    // K still stops the queue. It cannot erase the active spell during windup.
    expect(game.world.stats).toMatchObject({ casts: 1, damage: 211 })
    expect(game.comboStep).toBe(-1)
    game.reset()
    game.toggleCombo()
    until(game, 25)
    game.tick(idle, ['dodge'], new Set(['dodge']))
    expect(game.world.stats.casts).toBe(2)
    expect(game.comboStep).toBe(-1)
    game.toggleCombo()
    until(game, 132)
    game.reset()
    expect(game.comboStep).toBe(-1)
    expect(game.world.stats.casts).toBe(0)
    expect(game.detonation).toBeUndefined()
  })
})
