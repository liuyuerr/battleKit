import { describe, it, expect } from 'vitest'
import { skills, buffLibrary } from '../content'
import { projectilesIn, effectsIn, assignProjectile } from '../apps/editor/assetIndex'
import { APPEARANCES, CUES, type Projectile, type Skill } from '../packages/schema/model'
import { validate } from '../packages/compiler'
import { artTag } from '../packages/renderer/art'
const skill = (id: string) => structuredClone(skills.find((s) => s.id === id)!)
describe('asset indexes derived from the library', () => {
  it('lists unused builtins and unresolved references, with disabled references visible', () => {
    const s = skill('meteor_rain')
    s.steps.boom.cue = 'fx/火花'
    s.steps.boom.disabled = true
    s.projectiles!.Meteor_Fire_01.appearance = 'fx/火花'
    const known = effectsIn([s], [], buffLibrary)
    for (const k of [...APPEARANCES, ...CUES])
      expect(
        known.some((e) => e.id === k),
        k,
      ).toBe(true)
    expect(known.find((e) => e.id === 'fx/火花')).toMatchObject({
      origin: 'missing',
      links: [{ event: 'boom' }, { resource: { id: 'Meteor_Fire_01' } }],
    })
    expect(known.find((e) => e.id === 'lightning')?.links.some((link) => link.buff === 'shock')).toBe(true)
    expect(
      effectsIn([s], [{ id: 'fx/火花', src: 'img', cols: 1, rows: 1, scale: 1, fps: 1 }], {}).find(
        (e) => e.id === 'fx/火花',
      )?.origin,
    ).toBe('local')
  })
  it('finds cues on both the standalone sword and its linked copy, and packs only live art', () => {
    const s = skill('returning_sword')
    const def = s.projectiles!.Returning_Sword
    const actions = def.actions!
    const strike = 'fx/追击_01',
      focus = 'fx/悬停_01'
    actions.strike.steps.flash.cue = strike
    actions.wait.steps.focus.cue = focus
    actions.wait.steps.focus.disabled = true
    const sprites = [strike, focus, 'fx/其他'].map((id) => ({
      id,
      cols: 1,
      rows: 1,
      scale: 1,
      fps: 12,
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    }))
    const entries = effectsIn([s], sprites, {}, { Returning_Sword: def })
    expect(entries.find((e) => e.id === strike)?.links).toMatchObject([
      { resource: { id: 'Returning_Sword' }, label: expect.stringContaining('索敌追击') },
      { prototypeId: 'Returning_Sword' },
    ])
    expect(entries.find((e) => e.id === focus)?.links).toMatchObject([{ disabled: true }, { disabled: true }])
    const embed = () => artTag({ version: 1, sprites }, [s])
    expect(embed()).toContain(strike)
    expect(embed()).not.toContain(focus)
    expect(embed()).not.toContain('fx/其他')
    s.steps.release.disabled = true
    expect(embed()).toBe('')
  })
  it('groups identical definitions, keeps variants and unused definitions visible', () => {
    const a = skill('lightning_storm'),
      b = structuredClone(a),
      c = structuredClone(a)
    b.id = 'same'
    c.id = 'changed'
    b.projectiles!.Storm_Cloud = Object.fromEntries(
      Object.entries(b.projectiles!.Storm_Cloud).reverse(),
    ) as Projectile
    c.projectiles!.Storm_Cloud.speed = 3
    c.steps = {}
    const shots = projectilesIn([a, b, c])
    expect(shots).toHaveLength(2)
    expect(shots.map((r) => r.owners.length)).toEqual([2, 1])
    expect(shots.map((r) => r.uses)).toEqual([2, 0])
    expect(shots.every((r) => r.conflict)).toBe(true)
  })
  it('copies without overwriting, links the inserted launcher and keeps source timing isolated', () => {
    const from = skill('lightning_storm'),
      into = skill('ember_dash')
    const [row] = projectilesIn([from])
    const one = assignProjectile(into, row, 5)
    expect(into.steps[one.launch!].projectile).toBe('Storm_Cloud')
    expect(into.projectiles!.Storm_Cloud.timeline?.strike.repeat).toBe(6)
    into.projectiles!.Storm_Cloud.timeline!.strike.repeat = 2
    expect(from.projectiles!.Storm_Cloud.timeline!.strike.repeat).toBe(6)
    const two = assignProjectile(into, row, 7)
    expect(two.id).not.toBe(one.id)
    const three = assignProjectile(into, row)
    expect(three.id).toBe(two.id)
    expect(into.steps[two.launch!].start).toBe(7)
    validate(into)
  })
  it('keeps a new public definition bound to a skill and visible before a launcher exists', () => {
    const s: Skill = skill('heavy_strike')
    const [row] = projectilesIn([skill('meteor_rain')])
    assignProjectile(s, row)
    expect(projectilesIn([s])[0]).toMatchObject({ uses: 0, id: 'Meteor_Fire_01' })
    validate(s)
  })
})
