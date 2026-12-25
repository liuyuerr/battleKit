import { describe, expect, it } from 'vitest'
import { Training } from '../apps/playground/training'
import { Preview } from '../packages/runtime'
import { skills } from '../content'
import {
  samplePresentation,
  sampleShake,
  shakeTravel,
  stageFraming,
  stagePan,
} from '../packages/renderer/presentation'

const dash = skills.find((s) => s.id === 'ember_dash')!
const heavy = skills.find((s) => s.id === 'heavy_strike')!
describe('hit stop in the built-in rehearsals', () => {
  it.each([
    ['ember_dash', 1, 17, 2],
    ['heavy_strike', 23, 46, 0],
    ['heavy_strike', 24, 46, 4],
  ] as const)(
    'checks the live %s training clock with the attack key held for %i ticks',
    (id, held, hit, stop) => {
      const game = new Training('#id=' + id, () => {})
      const w = game.world
      for (let t = 0; t <= hit + stop + 1; t++) {
        game.tick({ x: 0, z: 0 }, t < held ? ['attack'] : [], new Set(t === 0 ? ['attack'] : []))
        expect(w.time).toBe(t)
        expect(w.hero.cast?.frame).toBe(t - Math.min(stop, Math.max(0, t - hit)))
      }
      expect(w.stats.hits).toBeGreaterThan(0)
    },
  )
  it.each([
    [dash, 17, 2, 1],
    [heavy, 46, 4, 2],
  ] as const)(
    'holds $0.id on impact, advances the world and resumes through poseHold',
    (skill, hit, stop, pose) => {
      const off = structuredClone(skill)
      off.steps.stop.disabled = true
      const normal = new Preview(skill)
      const control = new Preview(off)
      const at = (p: Preview, t: number) => {
        const w = p.seek(t).world
        expect(w.time).toBe(t)
        return { frame: w.hero.cast!.frame, pose: w.hero.pose, progress: w.hero.progress }
      }
      const contact = at(normal, hit)
      expect(contact).toEqual(at(control, hit))
      for (let i = 1; i <= stop; i++) {
        expect(at(normal, hit + i)).toEqual(contact)
        expect(at(control, hit + i).frame).toBe(hit + i)
      }
      expect(normal.world.stats.damage).toBe(control.world.stats.damage)
      const resume = hit + stop + 1
      expect(at(normal, resume)).toEqual({ ...contact, frame: hit + 1 })
      expect(at(normal, resume + pose).progress).toBeGreaterThan(contact.progress)
      expect(at(normal, resume + pose)).toEqual(at(control, hit + pose + 1))
      expect(at(normal, hit + stop)).toEqual(contact)
      expect(at(new Preview(skill, { visuals: false }), hit + stop)).toEqual(contact)
    },
  )
  it('distinguishes contact from damage, skips a tap and a miss and never sums targets', () => {
    expect(new Preview(dash, { attack: 0 }).seek(19).world.hero.cast!.frame).toBe(19)
    expect(new Preview(heavy, { attack: 0 }).seek(50).world.hero.cast!.frame).toBe(46)
    expect(new Preview(heavy, { autoInput: false }).seek(50).world.hero.cast!.frame).toBe(50)
    for (const skill of [dash, heavy]) {
      const t = skill === dash ? 19 : 50
      const w = new Preview(skill, { targets: 1, distance: 11 }).seek(t).world
      expect(w.stats.hits).toBe(0)
      expect(w.hero.cast!.frame).toBe(t)
    }
    const group = new Preview(heavy, { targets: 3 }).seek(51).world
    expect(group.stats.hits).toBe(3)
    expect(group.hero.cast!.frame).toBe(47)
  })
})

describe('camera response and editor framing', () => {
  it.each([
    [480, 320, 104],
    [640, 360, 135],
    [852, 393, 189],
  ])('keeps the archer clear of the guide while retreating at %i px', (width, height, guide) => {
    const { actorSize, scale } = stageFraming(width, height, true, 1)
    const inset = guide + actorSize * 0.48
    for (let distance = 0; distance <= 9; distance += 0.25) {
      const x = -distance * scale
      expect(width / 2 + x - stagePan(x, width, inset)).toBeGreaterThanOrEqual(inset)
    }
  })

  it.each([390, 886, 1366])('pans symmetrically only at the edges of a %i px stage', (width) => {
    const edge = width * (width < 520 ? 0.3 : 0.35)
    expect(stagePan(-edge, width)).toBe(0)
    expect(stagePan(edge, width)).toBe(0)
    expect(stagePan(edge + 1, width)).toBeLessThan(0.1)
    expect(stagePan(width / 2, width)).toBeGreaterThan(0)
    let previous = 0
    for (let x = 1; x <= width; x++) {
      const pan = stagePan(x, width)
      expect(pan).toBeCloseTo(-stagePan(-x, width))
      expect(pan - previous).toBeGreaterThanOrEqual(0)
      expect(pan - previous).toBeLessThan(1)
      previous = pan
    }
  })
  it('starts new shakes at 20% without attenuating explicit custom strengths or zoom', () => {
    const skill = structuredClone(dash)
    skill.steps.lunge_hit = { op: 'CameraShake', on: 'strike.applied' }
    const atHit = () => samplePresentation(new Preview(skill).seek(17).world.effects, 17)
    expect(atHit()).toMatchObject({ x: 0, y: 0.2, punch: 0 })
    Object.assign(skill.steps.lunge_hit, { strength: 1, punch: 0.12 })
    expect(atHit()).toMatchObject({ x: 0, y: 1, punch: 0.12 })
    Object.assign(skill.steps.lunge_hit, { strength: 0, punch: 0 })
    expect(atHit()).toMatchObject({ x: 0, y: 0, punch: 0 })
  })
  it('keeps horizontal recoil stable across splitter drags and stays inside the background at full strength', () => {
    const normal = shakeTravel(886, 461)
    const { strength, punch, axis, ticks } = dash.steps.lunge_hit
    const spec = { axis: axis!, strength: strength!, punch: punch! }
    const kick = sampleShake(spec, ticks!, 0, 1)
    const back = sampleShake(spec, ticks!, 3, 1)
    const travel = (back.x - kick.x) * normal.x
    expect(travel).toBeGreaterThan(12)
    expect(travel).toBeLessThan(15)
    for (const height of [174, 280, 461, 830]) expect(shakeTravel(886, height).x).toBe(normal.x)
    for (const [width, height] of [
      [320, 174],
      [390, 844],
      [886, 174],
      [886, 461],
      [1920, 1080],
    ]) {
      const { x, y, pad } = shakeTravel(width, height)
      expect(x).toBeLessThan(pad)
      expect(y).toBeLessThan(pad)
      expect(x).toBeLessThanOrEqual(width * 0.036)
      expect(y).toBeLessThanOrEqual(height * 0.09)
    }
  })
  it('has a visible downstroke and rebound while the heavy strike is held, and returns to rest', () => {
    const preview = new Preview(heavy)
    const at = (t: number) => samplePresentation(preview.seek(t).world.effects, t)
    const start = at(46)
    const held = preview.world.hero.cast?.frame
    const recoil = at(49)
    expect(preview.world.hero.cast?.frame).toBe(held)
    expect(start.x).toBe(0)
    expect(start.y).toBeCloseTo(0.42)
    expect(start.punch).toBeCloseTo(0.03)
    expect(recoil.y).toBeLessThan(-0.32)
    const travel = (start.y - recoil.y) * shakeTravel(886, 461).y
    expect(travel).toBeGreaterThan(21)
    expect(travel).toBeLessThan(25)
    expect(at(62)).toMatchObject({ x: 0, y: 0, punch: 0 })
    expect(at(46)).toEqual(start)
  })
  it('keeps an impulse visible at either sampling phase of a 30 fps display', () => {
    const effects = new Preview(dash).seek(17).world.effects
    const xs = Array.from({ length: 10 }, (_, age) => samplePresentation(effects, 17 + age).x)
    for (const phase of [0, 1]) {
      const sampled = xs.filter((_, i) => i % 2 === phase)
      const pixels = sampled.map((x) => x * shakeTravel(886, 461).x)
      expect(Math.max(...pixels)).toBeGreaterThan(3)
      expect(Math.min(...pixels)).toBeLessThan(-3)
      expect(Math.max(...pixels) - Math.min(...pixels)).toBeGreaterThan(9)
    }
    expect(xs[9]).toBe(0)
    expect(samplePresentation(effects, 17, true)).toEqual({ x: 0, y: 0, punch: 0, opacity: 0 })
    expect(samplePresentation(effects, 17).punch).toBeCloseTo(0.01)
  })
  it('crops vertically on splitter drags and scales actors, ground and weapons together on tiny screens', () => {
    const base = stageFraming(886, 461, false, 1)
    const shorter = stageFraming(886, 280, false, 1)
    for (const h of [280, 390, 510, 850]) expect(stageFraming(886, h, false, 1)).toEqual(base)
    expect(shorter.scale).toBeCloseTo(886 / 13.3)
    expect(shorter.actorSize).toBeCloseTo(2.06 * base.scale)
    const small = stageFraming(886, 174, false, 1)
    expect(small.scale).toBeLessThan(base.scale)
    for (const scene of [small, stageFraming(886, 280, false, 1.4)]) {
      expect(scene.actorSize / scene.scale).toBeCloseTo(base.actorSize / base.scale)
      expect(scene.zScale / scene.scale).toBeCloseTo(base.zScale / base.scale)
    }
  })
})
