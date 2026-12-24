import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import { compile, type Skill } from '../packages/runtime'
import { timeline, type DrillSetup } from '../apps/editor/doc'
import { rehearse } from '../apps/editor/rehearse'
import { editClips } from '../apps/editor/timeline/layout'

const builtin = (id: string) => skills.find((s) => s.id === id)!
function view(skill: Skill, options: DrillSetup = {}) {
  const run = rehearse(skill, options, compile(skill))
  const items = timeline(skill, run)
  return { items, run, find: (id: string) => items.find((t) => t.id === id)! }
}
describe('all authored events on the action timeline', () => {
  it('opens the actual hit stop and shake at the damage tick, without converting listeners to scheduled events', () => {
    const dash = structuredClone(builtin('ember_dash'))
    const before = JSON.stringify(dash)
    const { items, find, run } = view(dash)
    expect(items.map((t) => t.id).sort()).toEqual(Object.keys(dash.steps).sort())
    expect(find('stop')).toMatchObject({
      start: 17,
      track: '顿帧',
      worldFrame: 17,
      link: { signal: 'strike.applied' },
    })
    expect(find('stop').label).toContain('2 帧')
    expect(run.first.get('stop')).toBe(17)
    expect(find('lunge_hit')).toMatchObject({ start: 17, track: '震屏', worldFrame: 17 })
    expect(find('lunge_hit').label).toContain('24%')
    expect(find('ignite')).toMatchObject({ track: '表现', worldFrame: 17 })
    expect(find('kindle')).toMatchObject({ track: '音效', worldFrame: 17 })
    expect(editClips([find('stop'), find('lunge_hit')], 'move', 6, 38)).toEqual([])
    expect(editClips([find('stop'), find('step')], 'move', 1, 38)).toEqual([
      { id: 'step', start: 8, endExclusive: 18 },
    ])
    expect(JSON.stringify(dash)).toBe(before)
  })
  it('retains dormant and disabled listeners and uses a reference position without claiming a hit', () => {
    const s = structuredClone(builtin('ember_dash'))
    const miss = view(s, { targets: 1, distance: 11 })
    for (const id of ['strike', 'stop', 'lunge_hit', 'ignite', 'push', 'scorch', 'kindle']) {
      expect(miss.find(id)).toMatchObject({ start: 17, link: { points: [] } })
      expect(miss.find(id).worldFrame).toBeUndefined()
    }
    s.steps.stop.disabled = true
    expect(view(s).find('stop')).toMatchObject({ disabled: true, link: { points: [] } })
    const blocked = view(builtin('heavy_strike'), { attack: 0, targets: 1 })
    expect(blocked.find('contact').worldFrame).toBe(46)
    expect(blocked.find('impact_view').worldFrame).toBeUndefined()
    expect(view(builtin('heavy_strike'), { autoInput: false }).find('stop').link?.points).toHaveLength(0)
  })
  it('uses simulated world times for late and repeated commands, grouping targets and honoring visual gates', () => {
    const heavy = view(builtin('heavy_strike'))
    expect(heavy.find('weight')).toMatchObject({ track: '暗化', worldFrame: 23 })
    expect(heavy.find('weight').label).toContain('70% · 35 帧')
    expect(heavy.find('stop').link?.points).toEqual([{ column: 46, worldFrame: 46, count: 3 }])
    expect(heavy.find('impact_view').link?.points).toEqual([{ column: 46, worldFrame: 46, count: 1 }])
    const storm = view(builtin('lightning_storm'))
    expect(storm.find('storm_view').link?.points.map((t) => t.worldFrame)).toEqual([32, 122])
    expect(storm.find('scan').link?.points.map((t) => t.worldFrame)).toEqual([32, 50, 68, 86, 104, 122])
    expect(storm.find('scan').link?.points.at(-1)?.column).toBe(
      builtin('lightning_storm').duration + 122 - storm.run.finishedAt!,
    )
    expect(view(builtin('sanctuary'), { incomingAt: -1 }).find('restore').link?.points).toHaveLength(0)
    expect(view(builtin('frost_nova')).find('break').worldFrame).toBe(77)
  })
  it('keeps a trigger after hit stop at the exact world frame and its own action column', () => {
    const skill = structuredClone(builtin('ember_dash'))
    skill.steps.late = { op: 'PlaySound', on: 'back.start', soundId: 'cast' }
    expect(view(skill).find('late')).toMatchObject({ start: 32, worldFrame: 34 })
  })
  it('measures the actual pause after an interrupt, overlapping stops and a missed strike', () => {
    const s = structuredClone(builtin('ember_dash'))
    const cut = view(s, { interruptAt: 19 }).run
    expect(cut.clock.holdAt(17)).toBeUndefined()
    expect(cut.clock.holdAt(18)).toMatchObject({ action: 17, world: 17, ticks: 1 })
    expect(cut.clock.holdAt(19)).toBeUndefined()
    expect(cut.frames[18]).toBe(-1)
    s.steps.extra = { op: 'HitStop', on: 'strike.applied', ticks: 5 }
    const { run } = view(s)
    expect(run.clock.holdAt(22)).toMatchObject({ action: 17, ticks: 5 })
    expect(run.clock.holdAt(23)).toBeUndefined()
    expect(run.frames[18]).toBe(23)
    expect(view(s, { targets: 1, distance: 11 }).run.clock.holds).toEqual([])
  })
  it('indexes each execution of a timed stop using the shifted world clock', () => {
    const s = structuredClone(builtin('ember_dash'))
    s.steps.stop = { op: 'HitStop', start: 5, ticks: 1, repeat: 2, every: 10 }
    const { run } = view(s)
    expect(run.triggers.get('stop')?.map((p) => p.worldFrame)).toEqual([5, 16])
    expect(run.clock.holdAt(6)?.action).toBe(5)
    expect(run.clock.holdAt(17)?.action).toBe(15)
    expect(view(s, { interruptAt: 4 }).run.triggers.has('stop')).toBe(false)
  })
  it.each(skills.map((s) => [s.id, s] as const))(
    '%s shows each definition once, also for unentered branches',
    (_, skill) => {
      for (const options of [{}, { autoInput: false, incomingAt: -1, targets: 1, distance: 11 }]) {
        const { items, run } = view(skill, options)
        expect(items.map((t) => t.id).sort()).toEqual(Object.keys(skill.steps).sort())
        const limit = skill.duration + (run.tail?.length ?? 0)
        for (const item of items) {
          expect(item.start).toBeGreaterThanOrEqual(0)
          expect(item.start).toBeLessThan(limit)
          expect(item.link?.signal).toBe(skill.steps[item.id].on)
          for (const hit of item.link?.points ?? []) {
            expect(hit.column).toBeLessThan(limit)
            expect(hit.worldFrame).toBeLessThan(run.length)
          }
        }
      }
    },
  )
})
