import { describe, expect, it } from 'vitest'
import { castGuide, castState } from './cast-state'
import { Training } from './training'

const play = (id: string) => new Training('#id=' + id, () => {})
const tick = (g: Training, held = true) => {
  g.tick({ x: 0, z: 0 }, held ? ['attack'] : [], new Set(g.world.hero.cast ? [] : ['attack']))
  return castState(g.world.hero.cast!, g.lastCast?.guide)
}

describe('arena cast feedback', () => {
  it('shows a real branch when enough separate hits connect, independently of time held', () => {
    const g = play('sword_echo')
    let state
    for (let i = 0; i <= 48; i++) state = tick(g)
    expect(g.castHint).toBe('冰脊就绪')
    expect(state!.percent).toBeLessThan(100)
    for (let i = 0; i < 32; i++) tick(g, false)
    expect(g.castHint).toBe('冰脊破阵')
    g.reset()
    expect(g.castHint).toBe('')
    tick(g)
    for (let i = 0; i < 35; i++) tick(g, false)
    expect(g.castHint).toBe('短突刺')
  })
  it('ignores delayed outcomes from a released sword array after another skill has started', () => {
    const g = play('blade_fan')
    for (let i = 0; i < 26; i++) tick(g)
    const blade = g.world.hero.cast!
    const other = g.book.entries.find((e) => e.skill.id === 'star_familiar')!
    for (let i = 0; i < 70; i++)
      g.tick({ x: 0, z: 0 }, [], new Set(), { pressed: i === 0 ? other.slot : undefined, held: new Set() })
    expect(g.lastCast?.skill.id).toBe('star_familiar')
    expect(blade.flagged.has('reunited.start')).toBe(true)
    expect(g.castHint).toBe('日轮贯穿')
  })
  it('uses the real hold window, even if a one-frame input confirmation precedes it', () => {
    const { book } = play('heavy_strike')
    for (const { skill, guide, windows } of book.entries) {
      if (skill.actionType === 'basic' || !skill.castMode) expect(guide, skill.id).toBeUndefined()
      else {
        expect(guide?.mode).toBe(skill.castMode)
        expect(guide?.hold?.holdTicks).toBeGreaterThan(1)
        expect(castGuide({ ...skill, castMode: undefined }, windows)?.mode).toBe('charge')
      }
    }
  })

  it.each(['heavy_strike', 'full_draw', 'aegis_cut', 'sword_echo', 'firing_line', 'astral_gate'])(
    '%s follows simulation frames through slow motion, hold acceptance and automatic release',
    (id) => {
      const g = play(id)
      const { hold, release } = g.current.guide!
      let reached = false
      let state
      for (let i = 0; i < 360; i++) {
        state = tick(g)
        const cast = g.world.hero.cast!
        const span = cast.spans.find((s) => s.step === hold)
        if (span) {
          expect(state.percent).toBe(Math.floor((100 * span.hold) / hold!.holdTicks))
          if (span.accepted) {
            reached = true
            expect(state.action).toBe(release ? '松开' : undefined)
          } else expect(state.action).toBe('按住')
        }
        if (!cast.active) break
      }
      expect(reached).toBe(true)
      expect(state?.percent).toBeUndefined()
      expect(state?.action).toBeUndefined()
    },
  )

  it('preserves the release result after a timeline jump and never shows progress after interruption', () => {
    const g = play('astral_gate')
    for (let i = 0; i < 3; i++) tick(g)
    expect(tick(g, false)).toEqual({ label: '已松开' })
    for (let i = 0; i < 24; i++) tick(g, false)
    expect(tick(g, false)).toEqual({ label: '提前收束' })
    g.reset()
    expect(g.lastCast).toBeUndefined()
    expect(tick(g)).toMatchObject({ label: '引导中' })
    g.world.interrupt()
    expect(tick(g)).toEqual({ label: '已打断' })
  })
})
