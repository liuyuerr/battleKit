import { describe, it, expect } from 'vitest'
import {
  defaultLayout,
  shortcuts,
  readLayout,
  code,
  keyName,
  label,
  equip,
  rebind,
  demoRoute,
  nextId,
  controlsList,
  movement,
  type Layout,
} from './shortcuts'

const book = (...ids: string[]) => ids.map((id) => ({ program: { id } }))
const entries = book('counter', 'returning_sword', ...defaultLayout().ids.slice().reverse())
const roundTrip = (layout: Layout) => readLayout(JSON.stringify(layout), entries)

describe('training loadout', () => {
  it('keeps the 12 physical keys independent of book order and leaves movement and reset free', () => {
    const layout = defaultLayout(entries)
    const bar = shortcuts(entries, layout)
    expect(layout.keys.join('')).toBe('1234~QEFZXCV')
    expect(layout.controls).toEqual({
      counter: 'J',
      dodge: 'K',
      combo: 'G',
      incoming: 'H',
      cycleEnemies: 'I',
      boxes: 'B',
    })
    expect(bar.byCode.size).toBe(12 + controlsList.length)
    expect(bar.order.filter((s) => s.divider).map((s) => s.key)).toEqual(['Q', 'Z'])
    expect(bar.cycle.map((i) => entries[i].program.id)).toEqual(layout.ids)
    expect(bar.byCode.get('Backquote')).toBe(bar.cycle[4])
    expect(keyName('Backquote')).toBe('~')
    expect(label('~')).toBe('~')
    for (const k of ['KeyR', 'Digit5', 'Tab', 'Escape', ...Object.keys(movement)])
      expect(bar.byCode.has(k)).toBe(false)
    expect(roundTrip(layout)).toEqual(layout)
  })
  it('swaps assignments without changing skills and swaps skills without changing shortcuts', () => {
    const l = defaultLayout(entries)
    expect(rebind(l, 0, '2')).toBe(1)
    expect(l.ids[0]).toBe('fireball')
    expect(rebind(l, 'counter', '2')).toBe(0)
    expect(l.controls.counter).toBe('2')
    expect(l.keys[0]).toBe('J')
    expect(rebind(l, 1, 'Numpad5')).toBeUndefined()
    expect(rebind(l, 1, 'Numpad5')).toBeUndefined()
    expect(rebind(l, 'dodge', 'Space')).toBeUndefined()
    equip(l, 1, 'fireball')
    expect(l.ids.slice(0, 2)).toEqual(['ember_dash', 'fireball'])
    expect(l.keys.slice(0, 2)).toEqual(['J', 'Numpad5'])
    expect(roundTrip(l)).toEqual(l)
    const bar = shortcuts(entries, l)
    expect(bar.byCode.get(code('Numpad5'))).toBe(bar.cycle[1])
    expect(bar.order[1].next).toBe(bar.cycle[0])
    expect(bar.byCode.get('Digit2')).toBe('counter')
    expect(bar.byCode.get('Space')).toBe('dodge')
  })
  it('keeps empty and missing slots inert, retains their keys, and resolves the skill again by ID', () => {
    const l = defaultLayout(entries)
    equip(l, 1, '')
    equip(l, 4, 'temporary_copy')
    expect(roundTrip(l)).toEqual(l)
    const bar = shortcuts(entries, l)
    expect(bar.byCode.has('Digit2')).toBe(false)
    expect(bar.byCode.has('Backquote')).toBe(false)
    expect(bar.order).toHaveLength(12)
    expect(bar.cycle).toHaveLength(10)
    expect(bar.order[0].next).toBeUndefined()
    expect(demoRoute(l)).toEqual([])
    const later = shortcuts([...entries, ...book('temporary_copy')], l)
    expect(later.byCode.get('Backquote')).toBe(entries.length)
    equip(l, 1, 'temporary_copy')
    expect(l.ids[4]).toBe('')
    expect(l.ids[1]).toBe('temporary_copy')
  })
  it('uses the configured links, stopping on a loop, a missing next skill or a disabled start', () => {
    const layout = defaultLayout(entries)
    expect(demoRoute(layout)).toEqual(['fireball', 'ember_dash', 'detonate'])
    layout.links.detonate = 'fireball'
    layout.demo = 'ember_dash'
    expect(demoRoute(layout)).toEqual(['ember_dash', 'detonate', 'fireball'])
    expect(nextId(layout, 'toString')).toBe('')
    equip(layout, 0, 'returning_sword')
    expect(demoRoute(layout)).toEqual(['ember_dash', 'detonate'])
    layout.demo = ''
    expect(demoRoute(layout)).toEqual([])
  })
  it('rejects reserved keys on edit and restore, even on a command or an empty slot', () => {
    const clean = defaultLayout(entries)
    for (const k of [
      'W',
      'A',
      'S',
      'D',
      'R',
      'ArrowUp',
      'ArrowLeft',
      'ArrowRight',
      'ArrowDown',
      'Escape',
      'Tab',
      'KeyW',
      'ShiftLeft',
      '',
      'constructor',
    ]) {
      const l = defaultLayout(entries)
      expect(() => rebind(l, 'dodge', k)).toThrow()
      expect(() => rebind(l, 0, k)).toThrow()
      expect(l).toEqual(clean)
      l.controls.dodge = k
      expect(roundTrip(l)).toEqual(clean)
      l.controls.dodge = 'K'
      equip(l, 0, '')
      l.keys[0] = k
      expect(roundTrip(l)).toEqual(clean)
    }
  })
  it('recovers from invalid JSON, incompatible capacities and duplicates', () => {
    const clean = defaultLayout(entries)
    for (const v of [
      null,
      '',
      '{',
      'null',
      'true',
      '[]',
      JSON.stringify({ ...clean, keys: clean.keys.slice(1) }),
      JSON.stringify({ ...clean, controls: {} }),
    ])
      expect(readLayout(v, entries)).toEqual(clean)
    const l = defaultLayout(entries)
    l.keys[1] = l.controls.counter
    expect(roundTrip(l)).toEqual(clean)
    l.keys[1] = '2'
    l.ids[3] = l.ids[1]
    expect(roundTrip(l)).toEqual(clean)
  })
})
