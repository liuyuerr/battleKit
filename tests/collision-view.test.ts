import { afterEach, describe, it, expect, vi } from 'vitest'
import { skills } from '../content'
import { Preview, type Drill, touches } from '../packages/runtime'
import { rehearse } from '../apps/editor/rehearse'
import {
  DEFAULT_DISPLAY,
  DISPLAY_KEY,
  readDisplay,
  writeDisplay,
  rangeOwner,
  overlayFor,
  fitProjection,
  home,
  mapProjection,
  zoomAt,
  MIN_ZOOM,
  MAX_ZOOM,
  type Display,
} from '../apps/editor/collision'

function inspect(id: string, drill: Drill = {}) {
  const skill = skills.find((s) => s.id === id)!
  const preview = new Preview(skill, { ...drill, inspectCollisions: true })
  const rehearsal = rehearse(skill, drill, preview.program)
  const view = (tick: number, selected?: string, patch: Partial<Display> = {}) =>
    overlayFor(preview.seek(tick).world, skill, selected, rehearsal.ranges, { ...DEFAULT_DISPLAY, ...patch })
  return { preview, rehearsal, view, skill }
}

describe('editor XZ collision inspection', () => {
  it.each(skills)(
    '$id • opt-in recording leaves combat traces, outcomes and documents unchanged',
    (skill) => {
      const copy = structuredClone(skill)
      const normal = new Preview(skill).seek(240)
      const { preview } = inspect(skill.id)
      expect(normal.world.inspection).toBeUndefined()
      expect(preview.world.inspection).toBeDefined()
      expect(preview.seek(240).summary()).toEqual(normal.summary())
      expect(preview.world.traces).toEqual(normal.world.traces)
      expect(skill).toEqual(copy)
    },
  )
  it('records the true first world pose, resolves triggered damage, and separates hitstop from a new hit', () => {
    const { view, skill, rehearsal, preview } = inspect('ember_dash')
    const start = view(0, 'strike')
    expect(rangeOwner(skill, 'strike')).toBe('cut')
    expect(start.live.areas).toHaveLength(0)
    expect(start.ghost.map((r) => r.tick)).toEqual([17])
    expect(start.ghost[0].areas[0].x).toBeCloseTo(-0.8)
    expect(start.ghost[0].areas[0].x).not.toBe(preview.world.hero.x)
    expect(view(0, 'strike', { references: 'current' }).ghost).toHaveLength(0)
    const hit = view(17, 'cut')
    expect(hit.ghost).toHaveLength(0)
    expect(hit.live.areas).toEqual(rehearsal.ranges.get('cut')?.areas)
    expect(hit.hits).toEqual(new Set([100]))
    expect(view(18, 'cut').hits.size).toBe(0)
    expect(view(18, 'cut').live.areas).toHaveLength(1)
    expect(view(27, 'cut').live.areas).toHaveLength(0)
    expect(view(62, 'strike').hits.size).toBe(0)
    expect(view(17, 'cut').hits).toEqual(new Set([100]))
  })
  it('marks actual hits even if the rolling log is disabled or exhausted', () => {
    const { view, preview } = inspect('fireball', { trace: false, distance: 5 })
    expect(view(44, 'throw').hits).toEqual(new Set([100, 101]))
    expect(preview.world.traces).toHaveLength(0)
    expect(preview.world.stats.hits).toBe(3)
    expect(view(45, 'throw').hits.size).toBe(0)
  })
  it('records a real miss and omits a window when the cast was interrupted', () => {
    const back = inspect('ember_dash', { face: -1 })
    expect(back.rehearsal.first.get('cut')).toBe(17)
    const miss = back.view(17, 'cut')
    expect(miss.hits.size).toBe(0)
    expect(miss.live.areas[0]).toMatchObject({ facing: -1, x: -5 })
    expect(touches(miss.live.areas[0], { x: -6, z: 0 }, 0.1)).toBe(true)
    const aborted = inspect('ember_dash', { interruptAt: 2 })
    expect(aborted.view(17, 'cut', { references: 'all' }).ghost).toHaveLength(0)
    expect(aborted.rehearsal.ranges.size).toBe(0)
  })
  it('shows every other stage once, conditional on actual combo input', () => {
    const { view } = inspect('triple_slash')
    const all = view(35, 'b', { references: 'all' })
    expect(all.live.areas.map((v) => v.id)).toEqual(['b'])
    expect(all.ghost.map((r) => r.tick)).toEqual([8, 62])
    expect(view(35, 'a').ghost.map((r) => r.id)).toEqual(['a'])
    const single = inspect('triple_slash', { autoInput: false })
    expect([...single.rehearsal.ranges.keys()]).toEqual(['a'])
  })
  it('shows a non-contact throw and its real landing area without adding an airborne hitbox', () => {
    const { view, rehearsal } = inspect('poison_mist', { distance: 3.2 })
    expect(rehearsal.ranges.get('lob')?.tick).toBe(41)
    const arc = view(30, 'lob')
    expect(arc.live.shots[0]).toMatchObject({ id: 'lob', guideOnly: true, airborne: true })
    expect(arc.hits.size).toBe(0)
    expect(arc.live.areas).toHaveLength(0)
    expect(arc.ghost.map(({ id, tick }) => [id, tick])).toEqual([['search', 42]])
    expect(arc.ghost[0].areas[0]).toMatchObject({ radius: 2.5 })
    expect(view(30, 'lob', { shots: false }).live.shots).toHaveLength(0)
    expect(view(30, 'lob', { attacks: false }).ghost).toHaveLength(0)
    expect(view(41, 'lob').hits.size).toBe(0)
    expect(view(42, 'lob').hits.has(100)).toBe(true)
    const interrupted = inspect('poison_mist', { interruptAt: 17 })
    expect(interrupted.rehearsal.ranges.size).toBe(0)
  })
  it('keeps the last clipped projectile segment and the true explosion centre after removal', () => {
    const { view, preview } = inspect('fireball', { distance: 5 })
    const before = view(43, 'throw')
    expect(before.ghost.map((r) => r.id)).toEqual(['blast'])
    const at = view(44, 'throw')
    const b = at.live.shots[0]
    expect(preview.world.bullets).toHaveLength(0)
    expect(b.x - b.dx).toBeCloseTo(before.live.shots[0].x)
    expect(b.dx).toBeCloseTo(0.05)
    expect(b.x).toBeCloseTo(at.live.areas[0].x)
    expect(at.live.areas).toEqual(before.ghost[0].areas)
    expect(at.hits).toEqual(new Set([100, 101]))
    expect(at.ghost).toHaveLength(0)
    expect(view(45, 'throw').live.shots).toHaveLength(0)
  })
  it('anchors a falling rock at landing, with only a projected position in flight', () => {
    const { view, rehearsal } = inspect('meteor_rain')
    expect(rehearsal.first.get('rock')).toBe(19)
    expect(rehearsal.ranges.get('rock')?.tick).toBe(58)
    const air = view(57, 'rock')
    expect(air.live.shots[0].airborne).toBe(true)
    expect(air.live.areas).toHaveLength(0)
    expect(air.ghost.map((r) => r.id)).toEqual(['impact'])
    expect(air.hits.size).toBe(0)
    const landed = view(58, 'rock')
    expect(landed.live.shots[0]).toMatchObject({ airborne: false, x: expect.closeTo(1.5), z: 0 })
    expect(landed.live.areas[0]).toMatchObject({
      shape: 'circle',
      x: expect.closeTo(1.5),
      z: 0,
      radius: 2.45,
    })
    expect(landed.hits.size).toBe(3)
  })
  it('keeps the origin and destination of each chain hop, including a failed lookup', () => {
    const { view } = inspect('chain_lightning')
    const hops = view(22, 'chain').live.chains
    expect(hops).toHaveLength(5)
    for (let i = 1; i < hops.length; i++) expect(hops[i].from).toEqual(hops[i - 1].to)
    const ended = view(23, 'chain')
    expect(ended.live.chains).toHaveLength(0)
    expect(ended.ghost[0].chains).toHaveLength(5)
    const solo = inspect('chain_lightning', { targets: 1 }).view(22, 'chain')
    expect(solo.live.chains).toHaveLength(2)
    expect(solo.live.chains[1].to).toBeUndefined()
  })
  it('filters hits, attack volumes, sweeps and references independently', () => {
    const { view } = inspect('fireball', { distance: 5 })
    const none = view(44, 'throw', { boxes: false })
    expect(none.live).toEqual({ areas: [], chains: [], shots: [] })
    expect(none.hits.size).toBe(0)
    expect(view(0, 'throw', { boxes: false }).ghost).toHaveLength(0)
    const justShots = view(44, 'throw', { attacks: false, contacts: false })
    expect(justShots.hits.size).toBe(0)
    expect(justShots.live.areas).toHaveLength(0)
    expect(justShots.live.shots).toHaveLength(1)
    expect(view(43, 'throw', { attacks: false }).ghost).toHaveLength(0)
    const area = view(44, 'throw', { shots: false })
    expect(area.live.shots).toHaveLength(0)
    expect(area.live.areas).toHaveLength(1)
    expect(area.hits.size).toBe(2)
  })
})
describe('orthographic camera and local preferences', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('preserves the world coordinate under the cursor through zoom and applies the same limits at all scales', () => {
    const anchor = { x: 1.3, z: -0.9 }
    const project = (c: typeof home) => {
      const b = mapProjection(950, 382, c)
      return [b.cx + anchor.x * b.scale, b.base + anchor.z * b.scale]
    }
    const moved = { x: 3, z: 2, zoom: 0.8 }
    for (const amount of [0.0001, 0.55, 3, 200]) {
      const camera = zoomAt(moved, anchor, amount)
      expect(camera.zoom).toBe(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, amount)))
      project(camera).forEach((x, i) => expect(x).toBeCloseTo(project(moved)[i]))
    }
  })
  it('fits real multi-hop footprints on desktop, portrait, and short viewports', () => {
    const { view, preview } = inspect('chain_lightning')
    const v = view(22, 'chain')
    for (const [width, height] of [
      [860, 400],
      [320, 333],
      [640, 167],
    ]) {
      const camera = fitProjection(width, height, preview.world, v)
      const { cx, base, scale } = mapProjection(width, height, camera)
      for (const hop of v.live.chains) {
        expect(Math.abs(cx + hop.from.x * scale - width / 2) + hop.range * scale).toBeLessThan(width / 2 - 40)
        expect(Math.abs(base + hop.from.z * scale - height / 2) + hop.range * scale).toBeLessThanOrEqual(
          height / 2 - 38,
        )
      }
    }
  })
  it('sanitizes local display preferences, tolerates denied storage and never writes to the library', () => {
    const storage = {
      getItem: vi.fn(() => JSON.stringify({ top: true, fill: 500, attacks: 0, references: 'other' })),
      setItem: vi.fn(),
    }
    vi.stubGlobal('localStorage', storage)
    const safe = readDisplay()
    expect(safe).toEqual({ ...DEFAULT_DISPLAY, top: true, fill: 60 })
    writeDisplay(safe)
    expect(storage.setItem).toHaveBeenCalledWith(DISPLAY_KEY, JSON.stringify(safe))
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    storage.getItem.mockReturnValue('bad')
    expect(readDisplay()).toEqual(DEFAULT_DISPLAY)
    storage.setItem.mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => writeDisplay(safe)).not.toThrow()
  })
})
