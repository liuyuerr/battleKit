import { describe, expect, it } from 'vitest'
import {
  boxBetween,
  editClips,
  intersects,
  layout,
  ROW,
  scaleSteps,
  type TimelineItem,
} from '../apps/editor/timeline/layout'

function clip(id: string, start: number, endExclusive?: number, track = '判定'): TimelineItem {
  return { id, start, endExclusive, track, label: id, color: '#ff7b50' }
}

describe('time edits in [start, endExclusive)', () => {
  it('allows touching either end while keeping at least one tick', () => {
    const a = clip('a', 5, 12)
    expect(editClips([a], 'left', -999, 30)).toEqual([{ id: 'a', start: 0, endExclusive: 12 }])
    expect(editClips([a], 'right', 999, 30)).toEqual([{ id: 'a', start: 5, endExclusive: 30 }])
    expect(editClips([a], 'left', 999, 30)).toEqual([{ id: 'a', start: 11, endExclusive: 12 }])
    expect(editClips([a], 'right', -999, 30)).toEqual([{ id: 'a', start: 5, endExclusive: 6 }])
  })

  it('moves points and regions together without turning a point into a region', () => {
    const selection = [clip('a', 3, 6), clip('b', 10)]
    expect(editClips(selection, 'move', 10, 12)).toEqual([
      { id: 'a', start: 4, endExclusive: 7 },
      { id: 'b', start: 11 },
    ])
    expect(editClips(selection, 'move', -10, 12)).toEqual([
      { id: 'a', start: 0, endExclusive: 3 },
      { id: 'b', start: 7 },
    ])
    expect(selection[0].start).toBe(3)
  })

  it('allows disabled edits but never modifies locked events', () => {
    const locked = { ...clip('a', 0, 12), locked: true }
    const disabled = { ...clip('b', 3, 6), disabled: true }
    expect(editClips([locked, disabled], 'move', 4, 12)).toEqual([{ id: 'b', start: 7, endExclusive: 10 }])
    expect(editClips([locked], 'right', -2, 12)).toEqual([])
    expect(editClips([disabled], 'move', 0.25, 12)).toEqual([])
    expect(editClips([clip('p', 11)], 'move', 10, 12)).toEqual([])
    expect(editClips([clip('p', 2)], 'left', 1, 12)).toEqual([])
  })
})

describe('track layout', () => {
  it('packs overlaps in the same track, keeps consecutive intervals on a single row', () => {
    const data = [clip('b', 4, 10), clip('a', 0, 4), clip('c', 3, 5), clip('d', 0, 10, '状态')]
    const result = layout(data, 12, 15)
    expect(result.height).toBe(ROW * 3)
    expect(result.tracks.map((t) => t.name)).toEqual(['判定', '状态'])
    const [a, c, b] = result.tracks[0].clips
    expect(a.y).toBe(b.y)
    expect(c.y).toBe(a.y + ROW)
    expect(data[0].id).toBe('b')
    expect(result.tracks[1].top).toBe(ROW * 2)
  })

  it('avoids point collisions and gives labels only the free space on their lane', () => {
    const points = [clip('a', 4), clip('b', 5), clip('c', 10)]
    const fit = layout(points, 8, 50)
    const zoom = layout(points, 24, 50)
    expect(fit.height).toBe(ROW * 2)
    expect(zoom.height).toBe(ROW)
    expect(fit.tracks[0].clips[0].labelRoom).toBe(30)
    expect(layout([], 15, 60)).toEqual({ tracks: [], height: 0 })
  })

  it('supports reverse marquee drags and integer ruler labels at different zooms', () => {
    const box = boxBetween({ x: 11, y: 22 }, { x: 1, y: 2 })
    expect(box).toEqual({ x: 1, y: 2, w: 10, h: 20 })
    expect(intersects(box, { x: 8, y: 5, w: 6, h: 2 })).toBe(true)
    expect(intersects(box, { x: 11, y: 0, w: 1, h: 50 })).toBe(false)
    for (const unit of [0.007, 0.2, 1, 2, 3, 5.5, 12, 25, 48]) {
      const { major, minor } = scaleSteps(unit)
      expect(major % minor).toBe(0)
      expect(major * unit).toBeGreaterThanOrEqual(43)
      expect(minor * unit).toBeGreaterThanOrEqual(5)
    }
  })

  it('leaves room for adjacent cue labels and puts a final tick label on its left', () => {
    const group = [clip('焰影残像', 7), clip('拔刀留影', 12), clip('收刀', 37)]
    const [first, second, last] = layout(group, 8, 38).tracks[0].clips
    expect(first.y).not.toBe(second.y)
    expect(first.labelRoom).toBeGreaterThanOrEqual(48)
    expect(last.labelLeft).toBe(true)
    expect(last.labelRoom).toBeGreaterThanOrEqual(24)
    expect(last.x + last.w / 2).toBe(37 * 8)
    expect(layout(group, 18, 38).height).toBe(ROW)
  })
})
