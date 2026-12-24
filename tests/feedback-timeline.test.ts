import { describe, it, expect } from 'vitest'
import { compile, type Skill } from '../packages/runtime'
import { skills } from '../content'
import { timeline } from '../apps/editor/doc'
import { rehearse } from '../apps/editor/rehearse'
import { layout, editClips } from '../apps/editor/timeline/layout'
import { projectTime } from '../apps/editor/timeline/clock'

const builtin = (id: string) => structuredClone(skills.find((s) => s.id === id)!)
function project(skill: Skill, miss = false) {
  const run = rehearse(skill, miss ? { distance: 11, targets: 1 } : {}, compile(skill))
  const clock = run.clock
  const original = timeline(skill, run)
  const visual = original.map((item) => projectTime(item, clock))
  const cols = skill.duration + clock.extra + (run.tail?.length ?? 0)
  const all = layout(visual, 10, cols).tracks.flatMap((t) => t.clips)
  return { clock, original, visual, cols, find: (k: string) => all.find((c) => c.item.id === k)! }
}
describe('world duration bars on an editable action ruler', () => {
  it('holds F17 while the camera continues, then restores the action and post-action clock', () => {
    const s = builtin('ember_dash')
    const { clock, cols, find, original } = project(s)
    expect(clock.extra).toBe(2)
    expect([17, 18, 19, 20, 34].map((t) => clock.action(t))).toEqual([17, 17, 17, 18, 32])
    expect([17, 18, 19, 20].map((t) => clock.heldWorld(t))).toEqual([undefined, 18, 19, undefined])
    expect(clock.column(17, 19)).toBe(19)
    expect(clock.column(18)).toBe(20)
    expect(clock.column(32)).toBe(34)
    expect(cols).toBe(78)
    expect(find('stop').item).toMatchObject({ ticks: 2, start: 17 })
    expect(find('lunge_hit').item).toMatchObject({ ticks: 9, start: 17 })
    expect(find('stop').w).toBe(20)
    expect(find('lunge_hit').w).toBe(90)
    expect(find('cut').item.endExclusive).toBe(s.steps.cut.endExclusive! + 2)
    expect(original.find((i) => i.id === 'cut')?.endExclusive).toBe(25)
    expect(editClips([find('stop').item], 'right', 3, 38)).toEqual([])
    expect(s.steps.stop).not.toHaveProperty('start')
  })
  it('does not stretch missed feedback, summed targets or unrelated action data', () => {
    const miss = project(builtin('ember_dash'), true)
    expect(miss.clock.extra).toBe(0)
    expect(miss.find('stop').item.link?.points).toEqual([])
    expect(miss.find('stop').item.ticks).toBe(2)
    const heavy = project(builtin('heavy_strike'))
    expect(heavy.clock.extra).toBe(4)
    expect(heavy.find('weight').w).toBe(350)
    expect(heavy.find('impact_view').w).toBe(160)
    expect(heavy.find('stop').item.link?.points[0].count).toBe(3)
  })
  it('keeps scheduled effects editable by start only and shows every actual repeated shake', () => {
    const s = builtin('ember_dash')
    s.steps.fixed = { op: 'CameraShake', start: 25 }
    const { find, original } = project(s)
    expect(find('fixed').item).toMatchObject({ start: 27, ticks: 10 })
    expect(
      editClips(
        original.filter((i) => i.id === 'fixed'),
        'move',
        3,
        38,
      ),
    ).toEqual([{ id: 'fixed', start: 28 }])
    const storm = project(builtin('lightning_storm'))
    expect(storm.find('storm_view').item.link?.points.map((p) => p.worldFrame)).toEqual([32, 122])
  })
  it.each(skills.map((s) => [s.id, s] as const))(
    '%s maps each scheduled action to its original frame',
    (_, s) => {
      const { clock } = project(s)
      for (let i = 0; i <= s.duration; i++) expect(clock.action(clock.column(i))).toBe(i)
    },
  )
})
