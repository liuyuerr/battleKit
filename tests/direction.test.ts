import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import { Preview } from '../packages/runtime'
import { Training } from '../apps/playground/training'
import { mountScale, stageFraming } from '../packages/renderer/presentation'

const skill = (id: string) => skills.find((s) => s.id === id)!
const rounded = (n: number) => Math.round(n * 1e5) || 0

describe('left and right are X reflections, not a half turn on the ground', () => {
  it.each(skills.map((s) => [s.id, s] as const))(
    'mirrors the complete %s cast, including detached shots',
    (_, s) => {
      const right = new Preview(s)
      const left = new Preview(
        s,
        { face: -1, positions: right.world.actors.map(({ id, x, z }) => ({ id, x: -x, z })) },
        right.program,
      )
      const run = (p: Preview, side: number) => {
        const w = p.world,
          shots: number[][] = [],
          effects: (string | number)[][] = []
        for (let t = 0; t <= 240; t++) {
          p.step()
          for (const b of w.bullets)
            shots.push([
              t,
              b.id,
              rounded(b.x * side),
              rounded(b.z),
              rounded(b.dx * side),
              rounded(b.dz),
              rounded(b.y ?? 0),
            ])
          for (const e of w.effects)
            if (e.t === t)
              effects.push([
                t,
                e.cue,
                e.facing * side,
                rounded(e.x * side),
                rounded(e.z),
                rounded(e.x2 * side),
                rounded(e.z2),
              ])
        }
        const events = w.traces.map((t) => [
          t.t,
          t.frame,
          t.kind,
          t.step,
          t.target,
          rounded(t.amount),
          rounded(t.x * side),
          rounded(t.z),
        ])
        return { shots, effects, events, stats: w.stats }
      }
      expect(run(left, -1)).toEqual(run(right, 1))
    },
  )
  it.each([
    'blade_fan',
    'marked_blades',
    'falling_knives',
    'shade_mark',
    'hawk_eye',
    'thorn_trap',
    'sun_arrow',
    'star_rain',
    'meteor_rain',
    'astral_gate',
    'chain_lightning',
    'ignition',
    'pinning_arrow',
    'echo_arrow',
    'staff_basic',
    'fireball',
  ])('%s turns to the locked side even when the caster starts facing away', (id) => {
    const s = skill(id)
    const rear = new Preview(s, { face: -1 }).seek(240).world
    const front = new Preview(s).seek(240).world
    expect(rear.hero.facing).toBe(1)
    expect(rear.stats.damage).toBeGreaterThan(0)
    expect(rear.stats.damage).toBe(front.stats.damage)
  })
  it.each(['bow_basic', 'star_familiar', 'split_shot', 'ember_dash'])(
    '%s respects manual aim when facing away from the enemies',
    (id) => {
      const w = new Preview(skill(id), { face: -1 }).seek(240).world
      expect(w.hero.facing).toBe(-1)
      expect(w.stats.damage).toBe(0)
    },
  )
  it('turns the bow toward the selected backliner even with a closer enemy ahead', () => {
    const p = new Preview(skill('hawk_eye'), { targets: 2 })
    const w = p.world
    const [near, far] = w.enemies
    near.x = w.hero.x + 1.8
    far.x = w.hero.x - 4.5
    p.seek(16)
    expect(w.hero.facing).toBe(-1)
    expect(w.bullets[0].x0).toBeLessThan(w.hero.x)
    expect(w.bullets[0].dx).toBeLessThan(0)
    p.seek(100)
    expect(w.traces.find((t) => t.kind === 'hit')?.target).toBe(far.id)
  })
  it('accepts an opposite direction at a cancel point, without turning a previously released arrow', () => {
    const g = new Training('#id=bow_basic', () => {})
    const shot = g.book.entries.find((e) => e.skill.id === 'gale_quiver')!
    for (let i = 0; i <= 13; i++)
      g.tick({ x: 0, z: 0 }, [], new Set(), { pressed: i === 0 ? g.basic.slot : undefined, held: new Set() })
    const first = g.world.bullets.find((b) => b.step.id === 'first')!
    expect(first.dx).toBeGreaterThan(0)
    g.tick({ x: -1, z: 0 }, [], new Set(), { pressed: shot.slot, held: new Set() })
    expect(g.world.hero.cast?.program.id).toBe('gale_quiver')
    expect(g.world.hero.cast?.facing).toBe(-1)
    expect(first.cast.facing).toBe(1)
    expect(first.dx).toBeGreaterThan(0)
  })
})

describe('detached ballista', () => {
  it.each([1, -1] as const)('aims from the rack and tracks across both sides (caster %i)', (face) => {
    const p = new Preview(skill('gale_quiver'), { face, targets: 2 })
    const w = p.seek(33).world,
      [a, b] = w.enemies,
      rack = w.entities[0]
    a.x = rack.x - 4 * face
    a.z = 0.72
    b.x = rack.x + 5 * face
    p.seek(35)
    const shot = w.bullets.find((s) => s.step.id === 'echo')!
    expect(rack.target).toBe(a)
    expect(shot.x0).toBeCloseTo(rack.x)
    expect(shot.dx * face).toBeLessThan(0)
    expect(shot.dz / shot.dx).toBeCloseTo((a.z - rack.z) / (a.x - rack.x))
    p.seek(39)
    a.x = rack.x + 4 * face
    const before = shot.x
    p.step()
    expect((shot.x - before) * face).toBeGreaterThan(0)
    expect(shot.z).toBeLessThan(a.z)
    a.hp = 0
    p.step()
    expect(shot.action?.target).toBe(b)
    p.seek(55)
    expect(rack.target).toBe(b)
    expect(w.bullets.find((s) => s.start === 55)!.dx * face).toBeGreaterThan(0)
    p.seek(155)
    expect(w.traces.filter((t) => t.kind === 'hit' && t.step === 'echo').map((t) => t.target)).toEqual([
      b.id,
      b.id,
      b.id,
      b.id,
    ])
  })
  it('does not fire an untargeted arrow when the last enemy is gone', () => {
    const p = new Preview(skill('gale_quiver'), { targets: 1 })
    p.seek(31).world.enemies[0].hp = 0
    expect(p.seek(110).world.traces.filter((t) => t.kind === 'spawn' && t.step === 'echo')).toHaveLength(0)
  })
})

describe('ranged release and contact', () => {
  it.each(['staff_basic', 'bow_basic'])(
    'captures the actual %s socket for both stages and every impact',
    (id) => {
      const p = new Preview(skill(id), { targets: 1, inspectCollisions: true })
      const w = p.world
      let releases = 0,
        hits = 0
      for (let i = 0; i < 70; i++) {
        p.step()
        for (const e of w.effects.filter((e) => e.t === i)) {
          if (e.cue === 'muzzle') {
            const b = w.bullets.find((b) => b.start === i)!
            expect(e.x).toBeCloseTo(b.x0)
            expect(e.z).toBeCloseTo(b.z0)
            expect(e.y).toBe(b.y)
            expect(e.mount).toEqual(b.mount)
            releases++
          }
          if (e.cue === 'spark') {
            const target = w.enemies[0]
            const contacts = w.inspection!.travelled.filter((b) => b.hits)
            // Piercing shots continue to the end of the step after crossing the contact circle.
            const contact = contacts.find(
              (b) =>
                b.y === e.y &&
                Math.abs(b.x - e.x) <= Math.abs(b.dx) + 1e-8 &&
                Math.abs(b.z - e.z) <= Math.abs(b.dz) + 1e-8,
            )!
            expect(Math.hypot(e.x - target.x, e.z - target.z)).toBeCloseTo(target.radius + contact.def.radius)
            hits++
          }
        }
        if (id === 'staff_basic' && i === 49) {
          const sparks = w.effects.filter((e) => e.t === i && e.cue === 'spark')
          expect(sparks).toHaveLength(2)
          expect(sparks[0].z).toBeCloseTo(-sparks[1].z)
          expect(Math.abs(sparks[0].z)).toBeGreaterThan(0.01)
        }
      }
      expect(releases).toBe(2)
      expect(hits).toBe(id === 'bow_basic' ? 2 : 3)
    },
  )
  it('keeps the two shots separate in close off-axis casts on either side', () => {
    const s = skill('staff_basic')
    for (const face of [1, -1] as const)
      for (const z of [-1.1, 0.3, 1.5]) {
        const p = new Preview(s, {
          face,
          targets: 1,
          positions: [
            { id: 1, x: 0, z: 0 },
            { id: 100, x: -face * 0.5, z },
          ],
        })
        expect(p.seek(60).world.stats.hits).toBe(3)
      }
  })
  it('keeps host-defined mounts in world coordinates', () => {
    const p = new Preview(skill('bow_basic'), { rules: { socket: () => ({ x: -1, y: 2.95, z: 0.3 }) } })
    const w = p.seek(9).world
    expect(w.bullets[0].mount).toBeUndefined()
    expect(w.effects.find((e) => e.cue === 'muzzle')).toMatchObject({ x: -1, y: 2.95, z: 0.3 })
  })
  it.each([
    [1536, 864],
    [930, 378],
    [875, 307],
  ])('retains the nock and crystal heights at %i x %i', (width, height) => {
    const { actorSize } = stageFraming(width, height, true, 1)
    for (const depth of [-2, 0, 2]) {
      const unit = mountScale(actorSize, depth),
        h = actorSize * 1.04 * (1 + depth * 0.03)
      expect((1.49 * unit) / h).toBeCloseTo(0.7, 1)
      expect((1.58 * unit) / h).toBeCloseTo(0.737, 2)
    }
  })
})

describe('solar beam', () => {
  it('shares both captured points and the burst centre even on a shortened, reversed cast', () => {
    const s = structuredClone(skill('star_familiar'))
    s.steps.mark.forward = 4.3
    const p = new Preview(s, {
      face: -1,
      targets: 1,
      positions: [
        { id: 1, x: 2, z: 0 },
        { id: 100, x: -1, z: 0 },
      ],
    })
    const w = p.seek(36).world
    const beam = w.effects.find((e) => e.cue === 'corona_ray')!
    const zone = w.areas.find((e) => e.id === 'sweep')!
    const path = w.bullets.find((b) => b.step.id === 'convert')!.path!
    expect([beam.x, beam.x2]).toEqual([zone.x, zone.end!.x])
    expect([beam.x, beam.x2]).toEqual([path.from.x, path.to.x])
    p.seek(61)
    expect(w.bullets.find((b) => b.step.id === 'blast')!.x0).toBeCloseTo(-2.3)
    p.seek(90)
    expect(w.traces.filter((t) => t.step === 'scorch' && t.kind === 'damage')).toHaveLength(6)
    expect(w.traces.find((t) => t.step === 'strike' && t.kind === 'damage')?.t).toBe(71)
  })
  it('still fires if the shield breaks and clears the lens and core on forced interruption', () => {
    const s = skill('star_familiar')
    const broken = new Preview(s, { incomingAt: 26, enemyAttack: 160 }).seek(100).world
    expect(broken.hero.hp).toBeLessThan(1000)
    expect(broken.stats.damage).toBe(new Preview(s).seek(100).world.stats.damage)
    const interrupted = new Preview(s, { interruptAt: 44 }).seek(44).world
    expect(interrupted.activeProjectiles).toBe(0)
    expect(interrupted.effects.some((e) => e.boundCast)).toBe(false)
  })
})
