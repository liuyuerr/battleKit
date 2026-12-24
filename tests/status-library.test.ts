import { describe, it, expect } from 'vitest'
import { buffLibrary, skills } from '../content'
import {
  World,
  compile,
  adjustedDamage,
  rulesForTraining,
  type Skill,
  type BattleRules,
} from '../packages/runtime'
import { restoreLibrary, fresh } from '../apps/editor/doc'

function apply(id: string, who = 'self', rules: BattleRules = {}, duration = 8) {
  const world = new World({ targets: 1, rules })
  const skill = {
    version: 1,
    id: 'probe',
    name: '试验',
    icon: 'counter',
    element: 'physical',
    duration: 1,
    steps: { grant: { op: 'AddBuff', buff: id, target: who, start: 0 } },
    buffs: { [id]: { ...buffLibrary[id], duration } },
  }
  world.cast(compile(skill))
  world.step()
  world.step() // the one-frame probe has now finished
  return world
}
const request = (actionType: 'skill' | 'basic' | 'dodge' = 'skill') =>
  compile({
    version: 1,
    id: 'move_test',
    name: '行动',
    icon: 'counter',
    element: 'fire',
    actionType,
    duration: 5,
    steps: {
      move: { op: 'Move', start: 0, endExclusive: 2, distance: 1 },
      blink: { op: 'Teleport', start: 2, distance: 1 },
    },
  })
describe('status book and training host', () => {
  it('ships a single falling meteor and upgrades legacy unedited catalogs without reviving the old throw', () => {
    const book = fresh()
    const entry = book.list.find((s) => s.id === 'meteor_rain')!
    expect(entry.name).toBe('陨星坠落')
    expect(entry.variantOf).toBeUndefined()
    expect(entry.steps.rock).toMatchObject({ anchor: 'point', endAnchor: 'point', offsetZ: -1.25 })
    expect(book.list.filter((s) => s.name.startsWith('陨星坠落'))).toHaveLength(1)
    const old = { ...entry, id: 'meteor' }
    const upgraded = restoreLibrary(JSON.stringify({ id: 'meteor', list: [old], inherited: ['meteor'] }))
    expect(upgraded.id).toBe('meteor_rain')
    expect(upgraded.list.some((s) => s.id === 'meteor')).toBe(false)
    const myOld = restoreLibrary(
      JSON.stringify({ id: 'meteor', list: [{ ...old, name: '我的旧稿' }], inherited: [] }),
    )
    expect(myOld.list.find((s) => s.id === 'meteor')?.name).toBe('我的旧稿')
  })
  it('separates silence, immobilization and stun without reading a specific skill id', () => {
    const silent = apply('silence')
    const start = silent.hero.x
    silent.walk(1, 0)
    expect(silent.hero.x).toBeGreaterThan(start)
    expect(silent.cast(request())).toBeUndefined()
    expect(silent.cast(request('basic'))).toBeTruthy()
    expect(apply('silence').cast(request('dodge'))).toBeTruthy()
    const root = apply('root')
    const x = root.hero.x
    root.walk(1, 0)
    expect(root.cast(request('dodge'))).toBeUndefined()
    expect(root.cast(request())).toBeTruthy()
    for (let i = 0; i < 3; i++) root.step()
    expect(root.hero.x).toBe(x)
    for (const key of ['freeze', 'stun']) {
      const w = apply(key)
      const pos = w.hero.x
      w.walk(1, 0)
      expect(w.hero.x).toBe(pos)
      expect(w.cast(request('basic'))).toBeUndefined()
      while (w.time < 8) w.step()
      expect(w.cast(request())).toBeTruthy()
    }
  })
  it('stun interrupts while freeze suspends an existing timeline, and armor prevents hard control', () => {
    for (const id of ['stun', 'freeze', 'armor']) {
      const w = new World({ targets: 1 })
      const cast = w.cast(
        compile({
          version: 1,
          id: 'hold',
          name: '动作',
          icon: 'counter',
          element: 'wind',
          duration: 20,
          steps: {
            hold: { op: 'Pose', pose: 'cast', start: 0, endExclusive: 20 },
            one: { op: 'AddBuff', buff: id, target: 'self', start: 1 },
            ...(id === 'armor' ? { two: { op: 'AddBuff', buff: 'stun', target: 'self', start: 2 } } : {}),
          },
          buffs: { [id]: { ...buffLibrary[id], duration: 5 }, stun: { ...buffLibrary.stun, duration: 5 } },
        }),
      )!
      for (let i = 0; i < 4; i++) w.step()
      if (id === 'stun') expect(cast.active).toBe(false)
      if (id === 'freeze') expect(cast.next).toBe(2)
      if (id === 'armor') expect(w.hero.has('stun')).toBe(false)
    }
  })
  it('uses separate speed, outgoing damage, incoming damage and healing rates, then removes them', () => {
    for (const [id, factor] of [
      ['slow', 0.6],
      ['rage', 1.2],
      ['haste', 1.25],
    ] as const) {
      const w = apply(id),
        x = w.hero.x
      w.walk(1, 0)
      expect(w.hero.x - x).toBeCloseTo(0.069 * factor)
      while (w.time < 8) w.step()
      const y = w.hero.x
      w.walk(1, 0)
      expect(w.hero.x - y).toBeCloseTo(0.069)
    }
    for (const [id, amount] of [
      ['weakness', 75],
      ['rage', 130],
      ['vulnerable', 110],
      ['protection', 75],
    ] as const) {
      const w = apply(id, ['vulnerable', 'protection'].includes(id) ? 'nearest' : 'self')
      expect(adjustedDamage(w.hero, w.enemies[0], 100)).toBe(amount)
    }
    const injured = apply('wound')
    const h = injured.hero
    h.hp = 100
    injured.cast(
      compile({
        version: 1,
        id: 'cure',
        name: '治疗',
        icon: 'counter',
        element: 'wind',
        duration: 1,
        steps: { heal: { op: 'Heal', target: 'self', start: 0, flat: 100, power: 0 } },
      }),
    )
    injured.step()
    expect(h.hp).toBe(150)
  })
  it('training enemies resist control but retain poison, weakness and vulnerability', () => {
    for (const id of ['stun', 'root', 'silence', 'freeze', 'slow', 'poison', 'weakness', 'vulnerable']) {
      const w = apply(id, 'nearest', rulesForTraining({ armor: true }), 90)
      expect(w.enemies[0].statuses.length, id).toBe(['poison', 'weakness', 'vulnerable'].includes(id) ? 1 : 0)
    }
  })
  it.each([
    ['heavy_strike', 'bleed', 'physical'],
    ['poison_mist', 'poison', 'poison'],
    ['chain_lightning', 'shock', 'lightning'],
  ])('%s demonstrates a public %s dot', (id, key, el) => {
    const skill = skills.find((s) => s.id === id) as Skill
    expect(skill.buffs?.[key]).toEqual(buffLibrary[key])
    const w = new World({ targets: 1, distance: 1.6 })
    w.cast(compile(skill))
    for (let i = 0; i < 500; i++) w.step(i < 30 ? ['attack'] : [])
    const ticks = w.traces.filter((t) => t.kind === 'damage' && t.buff === key && t.reason === 'tick')
    expect(ticks.length).toBeGreaterThan(0)
    expect(ticks.every((t) => t.element === el)).toBe(true)
    expect(w.pending).toBe(false)
  })
})

describe('control and status lifecycle', () => {
  it.each(['freeze', 'stun', 'root'])('%s and forced movement are distinct', (id) => {
    const w = new World({ targets: 1 })
    const s = compile({
      version: 1,
      id: 'crowd',
      name: '控制',
      icon: 'counter',
      element: 'ice',
      duration: 3,
      steps: {
        first: { op: 'Knockback', start: 0, target: 'nearest', force: 1 },
        cc: { op: 'AddBuff', start: 0, target: 'nearest', buff: id, order: 1 },
        second: { op: 'Knockback', start: 1, target: 'nearest', force: 1 },
      },
      buffs: { [id]: buffLibrary[id] },
    })
    w.cast(s)
    const e = w.enemies[0],
      x = e.x
    w.step()
    w.step([], true)
    w.step()
    if (id === 'root') {
      expect(e.x).toBeGreaterThan(x)
      expect(w.hero.hp).toBe(915)
    } else {
      expect(e.x).toBe(x)
      expect(w.hero.hp).toBe(1000)
      expect(w.traces.filter((t) => t.kind === 'blocked' && t.step === 'second')).toHaveLength(1)
    }
  })
  it('does not apply bleed when the host blocks direct damage, nor restart hurt reactions on ticks', () => {
    for (const block of [true, false]) {
      const w = new World({
        targets: 1,
        distance: 1.8,
        rules: {
          hit: (event, local) =>
            block && event.source === 'direct' ? { status: 'blocked', reason: 'parry' } : local(event),
        },
      })
      w.cast(compile(skills.find((s) => s.id === 'heavy_strike')))
      for (let i = 0; i < 160; i++) w.step(['attack'])
      const e = w.enemies[0]
      expect(w.traces.filter((t) => t.kind === 'add' && t.buff === 'bleed').length).toBe(block ? 0 : 1)
      expect(w.traces.filter((t) => t.kind === 'damage' && t.buff === 'bleed').map((t) => t.amount)).toEqual(
        block ? [] : [19, 19, 19],
      )
      if (!block) expect(e.hurtAt).toBe(46)
    }
  })
  it('preserves a tuned poison when the old library lacks an element and honors an explicit override', () => {
    for (const element of [undefined, 'shadow']) {
      const poison = { ...buffLibrary.poison, dotPower: 0.42, element }
      const s = restoreLibrary(
        JSON.stringify({
          format: 2,
          id: 'meteor',
          list: [],
          buffLibrary: { poison },
          inheritedBuffs: [],
          builtinBuffIds: ['poison'],
        }),
      )
      expect(s.buffLibrary.poison).toMatchObject({ dotPower: 0.42, element: element ?? 'poison' })
      expect(s.list.find((s) => s.id === 'poison_mist')?.buffs?.poison).toEqual(s.buffLibrary.poison)
    }
  })
  it('accepts identical old and current precompiled states in the same battle but rejects changed effects', () => {
    const w = new World()
    const old = compile(skills.find((s) => s.id === 'ember_dash'))
    const next = compile(skills.find((s) => s.id === 'fireball'))
    for (const key of ['dealtRate', 'takenRate', 'moveRate', 'healRate'] as const)
      Reflect.deleteProperty(old.buffs.burn, key)
    expect(w.cast(old)).toBeTruthy()
    expect(w.cast(next, w.hero, true)).toBeTruthy()
    const conflict = compile(skills.find((s) => s.id === 'fireball'))
    conflict.buffs.burn.moveRate = -0.15
    expect(() => w.cast(conflict, w.hero, true)).toThrow(/冲突/)
  })
  it('preserves super armor during training mode and blocks knockback and control without blocking direct damage', () => {
    for (const rules of [{}, rulesForTraining({ armor: true })]) {
      const w = new World({ rules })
      const p = compile({
        version: 1,
        id: 'defend',
        icon: 'counter',
        name: '防御',
        element: 'physical',
        duration: 14,
        buffs: { armor: buffLibrary.armor, stun: buffLibrary.stun },
        steps: {
          protect: { op: 'AddBuff', start: 0, buff: 'armor', target: 'self' },
          attack: { op: 'AddBuff', start: 1, target: 'self', buff: 'stun' },
        },
      })
      const cast = w.cast(p)!
      w.step()
      w.step([], true)
      expect(w.hero.hp).toBe(915)
      expect(w.hero.has('stun')).toBe(false)
      expect(cast.active).toBe(true)
    }
  })
})
