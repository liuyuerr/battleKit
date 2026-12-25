import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import { Preview, World, compile, makePlan, loadPlan, stripEditorData, type Skill } from '../packages/runtime'
import { OPS } from '../packages/schema/model'
import { samplePresentation } from '../packages/renderer/presentation'
import { flightHeight } from '../packages/renderer/actors/motion'
import { rehearse } from '../apps/editor/rehearse'

const fixture: Skill = {
  version: 1,
  id: 'rhythm',
  name: '打击测试',
  icon: 'heavy_strike',
  element: 'physical',
  duration: 30,
  steps: {
    swing: { op: 'Pose', pose: 'slam', start: 0, endExclusive: 20, accentAt: 7, poseHold: 2 },
    dark: { op: 'SceneDim', start: 1, opacity: 0.6, ticks: 20, bindCast: true },
    area: { op: 'AreaQuery', start: 7, shape: 'circle', radius: 10, every: 2, repeat: 3 },
    hit: { op: 'HitEvent', on: 'area.hit', power: 1 },
    kick: { op: 'CameraShake', on: 'hit.applied', strength: 0.8, ticks: 8, axis: 'vertical', minGap: 4 },
    cue: { op: 'PlayCue', on: 'area.hit', cue: 'spark', anchor: 'hit', ticks: 6, sound: false },
    clang: { op: 'PlaySound', on: 'hit.applied', soundId: 'impact', gain: 0.7 },
  },
}
const rows = (p: Preview, id: string) => p.world.traces.filter((t) => t.step === id).map((t) => t.t)
const builtin = (id: string) => skills.find((s) => s.id === id)!

describe('skill presentation', () => {
  it.each([
    ['skyfall', 23],
    ['night_rush', 39],
    ['frost_step', 18],
  ] as const)('keeps labels clear when %s switches poses in midair', (id, tick) => {
    const p = new Preview(builtin(id))
    const before = p.seek(tick - 1).world.hero.pose
    const height = flightHeight(p.world.hero)
    expect(height).toBeGreaterThan(1.04)
    const hero = p.seek(tick).world.hero
    expect(hero.pose).not.toBe(before)
    expect(Math.abs(flightHeight(hero) - height)).toBeLessThan(0.06)
    expect(flightHeight(p.seek(builtin(id).duration + 12).world.hero)).toBe(0)
  })

  it('indexes real cue times for the selected branch, including detached projectile tails', () => {
    const skill = builtin('heavy_strike')
    const charged = rehearse(skill, {}, compile(skill))
    const tap = rehearse(skill, { autoInput: false }, compile(skill))
    expect(charged.first.get('ready_glint')).toBe(23)
    expect(charged.first.get('impact_view')).toBe(46)
    expect(charged.first.has('flick')).toBe(false)
    expect(tap.first.has('ready_glint')).toBe(false)
    expect(tap.first.get('flick')).toBe(45)
    const sword = builtin('returning_sword')
    const run = rehearse(sword, {}, compile(sword))
    expect(run.first.get('tip')).toBe(70)
    expect(run.first.get('@Returning_Sword/recall/catch')).toBe(91)
    expect(run.length).toBeGreaterThanOrEqual(104)
    expect(run.tail?.worldStart).toBe(24)
  })
  it('keeps sanctuary pulses visible at full HP without healing sounds or zero labels', () => {
    const p = new Preview(builtin('sanctuary')).seek(105)
    expect(rows(p, 'petal_fall')).toEqual([33, 57, 81, 105])
    expect(rows(p, 'restore')).toEqual([33, 57])
    expect(rows(p, 'chime')).toEqual([33, 57])
    const full = new Preview(builtin('sanctuary'), { incomingAt: -1 }).seek(105)
    expect(rows(full, 'restore')).toEqual([])
    expect(rows(full, 'chime')).toEqual([])
    expect(full.world.effects.some((e) => e.cue === 'healNumber')).toBe(false)
  })
  it('samples camera by world time, preserves one axis, limits overlap and respects reduced motion', () => {
    const effects = new Preview(fixture, { targets: 1, distance: 1 }).seek(7).world.effects
    const kick = samplePresentation(effects, 7)
    expect(kick).toMatchObject({ x: 0, opacity: 0.6 })
    expect(Math.abs(kick.y)).toBeCloseTo(0.8)
    expect(samplePresentation([...effects, ...effects], 7)).toEqual(kick)
    expect(samplePresentation(effects, 7, true)).toEqual({ x: 0, y: 0, punch: 0, opacity: 0.6 })
    expect(samplePresentation(effects, 1).opacity).toBeCloseTo(0.2)
    expect(samplePresentation(effects, 20).opacity).toBeCloseTo(0.1)
    expect(samplePresentation(effects, 21)).toEqual({ x: 0, y: 0, punch: 0, opacity: 0 })
    expect(samplePresentation(effects, 7)).toEqual(kick)
  })
  it('keeps local contact per target, limits camera and sound per cast, and releases bound effects', () => {
    const p = new Preview(fixture, { targets: 3, distance: 1, interruptAt: 12 }).seek(11)
    expect(rows(p, 'cue')).toHaveLength(9)
    expect(rows(p, 'kick')).toEqual([7, 11])
    expect(rows(p, 'clang')).toEqual([7, 9, 11])
    expect(p.world.effects.some((e) => e.presentation?.op === 'SceneDim')).toBe(true)
    p.step()
    expect(p.world.effects.some((e) => e.presentation?.op === 'SceneDim')).toBe(false)
    expect(p.world.effects.some((e) => e.presentation?.op === 'CameraShake')).toBe(true)
    expect(p.seek(30).world.effects.every((e) => e.cue === 'damage')).toBe(true)
    expect(p.seek(51).world.effects).toHaveLength(0)
  })

  it('holds only the authored contact pose and never pauses the input or collision clock', () => {
    const p = new Preview(fixture).seek(7)
    const peak = p.world.hero.progress
    expect(peak).toBeCloseTo(0.48)
    expect(p.seek(9).world.hero.progress).toBe(peak)
    expect(p.world.hero.cast?.frame).toBe(9)
    expect(p.seek(10).world.hero.progress).toBeGreaterThan(peak)
    expect(p.seek(19).world.hero.progress).toBe(1)
  })

  it('can release on the last action frame without an early reset to idle', () => {
    const p = new Preview(builtin('orbit_blades')).seek(14)
    expect(p.world.hero.progress).toBeCloseTo(0.48)
    expect(p.world.bullets).toHaveLength(4)
    expect(p.seek(15).world.hero.pose).toBe('idle')
  })
  it('takes the same pose as the motor if an accent overlaps another pose', () => {
    const p = new Preview({
      ...fixture,
      steps: {
        base: { op: 'Pose', pose: 'idle', start: 0, endExclusive: 25 },
        accent: { op: 'Pose', pose: 'sweep', start: 3, endExclusive: 12 },
        trail: { op: 'PlayCue', cue: 'afterimage', start: 4 },
      },
    }).seek(4)
    const hero = p.world.hero
    expect(hero.pose).toBe('sweep')
    expect(p.world.effects.find((e) => e.step === 'trail')?.afterimage).toMatchObject({
      pose: hero.pose,
      progress: hero.progress,
    })
  })
  it('holds the dash afterimage in world space, decoupled from subsequent movement and hit stop', () => {
    const p = new Preview(builtin('ember_dash')).seek(8)
    const snapshot = p.world.effects.find((e) => e.step === 'trace_a')!
    expect(snapshot.afterimage).toMatchObject({ team: 'player', pose: 'sword_drive', progress: 8 / 11 })
    const x = snapshot.x
    p.seek(18)
    expect(p.world.hero.x).toBeGreaterThan(x)
    expect(snapshot.x).toBe(x)
    expect(p.world.hero.cast?.frame).toBe(17)
    expect(p.world.effects.find((e) => e.step === 'trace_a')).toEqual(snapshot)
    expect(p.seek(7).world.effects.some((e) => e.afterimage)).toBe(false)
  })

  it('does not advertise an unentered combo stage or a failed parry', () => {
    const triple = builtin('triple_slash')
    const opening = new Preview(triple, { autoInput: false }).seek(85)
    const middle = new Preview(triple, { autoInput: false, keys: { 16: ['attack'] } }).seek(85)
    expect(rows(opening, 'blade_b')).toEqual([])
    expect(rows(middle, 'blade_b')).toEqual([30])
    expect(rows(middle, 'final_dim')).toEqual([])
    expect(rows(new Preview(triple).seek(85), 'finish_view')).toEqual([62])
    const counter = builtin('counter')
    expect(rows(new Preview(counter, { incomingAt: 29 }).seek(45), 'ghost')).toEqual([29])
    expect(rows(new Preview(counter, { incomingAt: 30 }).seek(45), 'counter_view')).toEqual([])
    const block = new Preview(counter).seek(18).world.effects
    expect(block.find((e) => e.step === 'trail')).toMatchObject({ cue: 'dash', sound: false })
    expect(block.filter((e) => e.t === 18 && e.step && e.sound).map((e) => e.step)).toEqual([
      'deflect',
      'riposte',
    ])
  })

  it('keeps repeated local effects while limiting screen and sound cues', () => {
    const wind = new Preview(builtin('whirlwind')).seek(88)
    expect(rows(wind, 'wakes')).toEqual([12, 24, 36, 48, 60, 72])
    const storm = new Preview(builtin('lightning_storm')).seek(140)
    expect(rows(storm, 'rumble')).toEqual([32, 50, 68, 86, 104, 122])
    expect(rows(storm, 'storm_view')).toEqual([32, 122])
    const chain = new Preview(builtin('chain_lightning')).seek(40)
    expect(rows(chain, 'jolt')).toEqual([22])
    expect(rows(chain, 'spark')).toHaveLength(5)
    const ignition = new Preview(builtin('ignition'), { interruptAt: 50 }).seek(103)
    expect(rows(ignition, 'explode_view')).toEqual([])
    expect(rows(new Preview(builtin('ignition')).seek(103), 'explode_view')).toEqual([52])
  })

  it('reserves the second detonation accent for consuming a previous cast’s burn', () => {
    expect(rows(new Preview(builtin('detonate')).seek(31), 'burst_view')).toEqual([])
    const w = new World({ distance: 4.1, targets: 1, trace: true })
    for (const name of ['fireball', 'ember_dash', 'detonate']) {
      expect(w.cast(compile(builtin(name)))).toBeDefined()
      while (w.hero.cast?.active && w.time < 150) w.step()
    }
    expect(w.stats.damage).toBe(645)
    expect(w.traces.filter((t) => t.step === 'burst_view').map((t) => t.t)).toEqual([86])
  })

  it('keeps detached payloads and their effects on their own clocks', () => {
    const meteor = new Preview(builtin('meteor_rain'), { interruptAt: 20 }).seek(65)
    expect(rows(meteor, 'crater')).toEqual([58])
    expect(rows(meteor, 'crash')).toEqual([58])
    const mist = new Preview(builtin('poison_mist')).seek(116)
    expect(rows(mist, 'breath')).toEqual([42, 57, 72, 87, 102])
    const ring = new Preview(builtin('pulse_ring')).seek(112)
    expect(rows(ring, 'outer')).toEqual([59])
    expect(rows(ring, 'fold')).toEqual([107])
    const nova = new Preview(builtin('frost_nova')).seek(100)
    expect(rows(nova, 'crack')).toEqual([77])
    const marks = new Preview(builtin('marked_blades'), { targets: 1, distance: 11 }).seek(60)
    expect(rows(marks, 'fall')).toEqual([])
    expect(rows(marks, 'rain_view')).toEqual([])
    expect(rows(new Preview(builtin('blade_fan')).seek(76), 'recoil')).toEqual([21])
  })

  it('only announces the meteor when a landing point was captured', () => {
    const p = new Preview(builtin('meteor_rain'), { targets: 1 })
    p.world.enemies[0].hp = 0
    p.seek(19)
    expect(p.world.activeProjectiles).toBe(0)
    expect(rows(p, 'launch')).toEqual([])
    expect(rows(p, 'eclipse')).toEqual([])

    const locked = new Preview(builtin('meteor_rain'), { targets: 1 }).seek(0)
    locked.world.enemies[0].hp = 0
    locked.seek(58)
    expect(rows(locked, 'launch')).toEqual([19])
    expect(rows(locked, 'eclipse')).toEqual([19])
    expect(rows(locked, 'crater')).toEqual([58])
  })

  it.each(['interrupt', 'hit', 'move', 'skill'] as const)(
    'keeps sword warnings exactly where live swords will land after %s',
    (reason) => {
      const p = new Preview(builtin('marked_blades'), { incomingAt: reason === 'hit' ? 17 : -1 }).seek(16)
      const w = p.world
      const warnings = () => w.effects.filter((e) => e.step === 'warn').map(({ x, z }) => ({ x, z }))
      const landings = w.bullets.map((b) => b.path!.to)
      expect(landings).toHaveLength(3)
      expect(warnings()).toEqual(landings)
      const cast = w.hero.cast!
      if (reason === 'interrupt') w.interrupt()
      if (reason === 'move') w.walk(1, 0)
      if (reason === 'skill') w.cast(compile(builtin('heavy_strike')))
      p.seek(17)
      expect(cast.endReason).toBe(reason)
      const keep = reason === 'move' || reason === 'skill'
      expect(w.activeProjectiles).toBe(keep ? 3 : 0)
      expect(warnings()).toEqual(keep ? landings : [])
      p.seek(39)
      expect(w.stats.damage).toBe(keep ? 360 : 0)
      expect(rows(p, 'flash')).toHaveLength(keep ? 3 : 0)
      p.seek(40)
      expect(warnings()).toEqual([])
    },
  )

  it('only marks the actual landing of each successfully spawned sword', () => {
    const p = new Preview(builtin('marked_blades'), { spawnLimit: 1, face: -1 }).seek(16)
    expect(p.world.bullets).toHaveLength(1)
    const { x, z } = p.world.bullets[0].path!.to
    expect(p.world.effects.filter((e) => e.step === 'warn')).toMatchObject([{ x, z }])
  })

  it('round trips through host plans and scopes concurrent casts to their owners', () => {
    const program = loadPlan(JSON.parse(JSON.stringify(makePlan(compile(stripEditorData(fixture))))), OPS)
    const w = new World({ players: 2, targets: 1, distance: 1 })
    for (const actor of w.players) w.cast(program, actor)
    for (let f = 0; f <= 7; f++) w.step()
    expect(w.effects.filter((e) => e.presentation?.op === 'CameraShake')).toHaveLength(2)
    expect(w.effects.filter((e) => e.presentation?.op === 'PlaySound')).toHaveLength(2)
    w.interrupt()
    expect(w.effects.filter((e) => e.presentation?.op === 'SceneDim')).toHaveLength(1)
  })

  it('separates charge, swing, contact, real damage and whiffs at the hold threshold', () => {
    const skill = builtin('heavy_strike')
    const hold = (n: number) => ({
      autoInput: false,
      keys: Object.fromEntries(Array.from({ length: n }, (_, f) => [f, ['attack' as const]])),
    })
    const tap = new Preview(skill, hold(23)).seek(59)
    expect(rows(tap, 'ready_glint')).toEqual([])
    expect(rows(tap, 'fault')).toEqual([])
    expect(rows(tap, 'flick')).toEqual([45])
    const full = new Preview(skill, hold(24)).seek(59)
    expect(rows(full, 'ready_glint')).toEqual([23])
    expect(rows(full, 'fault')).toEqual([46])
    expect(rows(full, 'impact_view')).toEqual([46])
    expect(rows(full, 'impact_mark')).toEqual([46, 46, 46])
    const empty = new Preview(skill, { distance: 10, targets: 1 }).seek(59)
    expect(rows(empty, 'fault')).toEqual([46])
    expect(rows(empty, 'contact')).toEqual([])
    expect(rows(empty, 'impact_view')).toEqual([])
    const zero = new Preview(skill, { attack: 0, targets: 1 }).seek(59)
    expect(rows(zero, 'contact')).toEqual([46])
    expect(rows(zero, 'impact_mark')).toEqual([])
    expect(rows(zero, 'impact_view')).toEqual([])
    expect(new Preview(skill, { interruptAt: 27 }).seek(30).world.effects).toHaveLength(0)
  })

  it.each(skills.map((s) => [s.id, s] as const))(
    '%s keeps identical combat when presentation is off',
    (_, s) => {
      // Cover the entire electric status, including the eighth discharge at W382.
      const on = new Preview(s).seek(480)
      const off = new Preview(s, { visuals: false }).seek(480)
      expect(on.world.pending).toBe(false)
      expect(off.world.pending).toBe(false)
      const combat = (p: Preview) =>
        p.world.traces.filter((t) => t.kind !== 'cue').map(({ seq: _seq, ...t }) => t)
      expect(combat(on)).toEqual(combat(off))
      expect(on.summary()).toEqual(off.summary())
      expect(off.world.effects).toHaveLength(0)
      expect(on.world.stats.warnings).toBe(0)
    },
  )
})
