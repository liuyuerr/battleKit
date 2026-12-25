import { describe, expect, it } from 'vitest'
import { Ajv } from 'ajv'
import { skills } from '../content'
import { Training } from '../apps/playground/training'
import { bindProjectile, renameProjectile, renamePoint } from '../apps/editor/commands'
import { dependencies, pasteSteps, restoreLibrary, storeLibrary, fresh, rename } from '../apps/editor/doc'
import { rehearse } from '../apps/editor/rehearse'
import { changes, patchSkill } from '../packages/ai-tools/patch'
import { skillSchema } from '../packages/schema/json'
import {
  compile,
  LIMITS,
  linkProjectiles,
  stripEditorData,
  Preview,
  validate,
  World,
  type Skill,
  type Step,
  type Projectile,
  type Point,
} from '../packages/runtime'
const base = (id = 'meteor_rain') => structuredClone(skills.find((s) => s.id === id)!)
function make(p: Partial<Projectile> = {}, shot: Partial<Step> = {}): Skill {
  return {
    version: 1,
    id: 'stones',
    icon: 'meteor',
    element: 'fire',
    name: '测试',
    duration: 27,
    cooldown: 30,
    projectiles: { stone: { name: '石', motion: 'fall', height: 3, lifetime: 11, ...p } },
    steps: {
      fire: { op: 'SpawnProjectile', start: 0, projectile: 'stone', ...shot },
      area: { op: 'AreaQuery', on: 'fire.expire', anchor: 'hit', shape: 'circle', radius: 1 },
      hit: { op: 'HitEvent', on: 'area.hit', power: 1 },
    },
  }
}
const near = (p: Point, q: Point) => {
  expect(p.x).toBeCloseTo(q.x, 9)
  expect(p.z).toBeCloseTo(q.z, 9)
}
describe('spawn origin, placement and airborne travel', () => {
  it('distinguishes an impact cue from a self cue after the cast ends without changing the logged actor', () => {
    const skill = make({ contact: false }, { anchor: 'nearest', endAnchor: 'origin' })
    skill.duration = 2
    skill.steps.flash = { op: 'PlayCue', on: 'fire.expire', cue: 'frost', anchor: 'hit' }
    const drill = {
      targets: 1,
      positions: [{ id: 100, x: 1.5, z: -0.75 }],
    }
    for (const anchor of ['hit', 'self'] as const) {
      skill.steps.flash.anchor = anchor
      const w = new Preview(skill, drill).seek(10).world
      const fx = w.effects.find((e) => e.cue === 'frost')!
      near(fx, anchor === 'hit' ? w.enemies[0] : w.hero)
      expect(w.traces.find((t) => t.kind === 'cue')).toMatchObject({
        t: 10,
        step: 'flash',
        target: w.hero.id,
        x: w.hero.x,
        z: w.hero.z,
        cueX: fx.x,
        cueZ: fx.z,
      })
      expect(w.traces.find((t) => t.kind === 'projectileEnd')).not.toHaveProperty('cueX')
      expect(w.stats.damage).toBe(100)
    }
  })
  it('captures offsets once and records the owner for a following vortex', () => {
    const skill = make()
    skill.steps = {
      flash: { op: 'PlayCue', start: 0, cue: 'spark', forward: 1.25, offsetZ: -0.5 },
      spin: { op: 'PlayCue', start: 0, cue: 'vortex', anchor: 'nearest' },
    }
    const p = new Preview(skill, { face: -1, positions: [{ id: 1, x: 2, z: 0.5 }] })
    const w = p.seek(0).world
    w.hero.x = 4
    expect(w.effectOrigin(w.effects.find((e) => e.cue === 'vortex')!).x).toBe(4)
    expect(w.traces.find((t) => t.step === 'flash')).toMatchObject({ cueX: 0.75, cueZ: 0 })
    expect(w.traces.find((t) => t.step === 'spin')).toMatchObject({ cueX: 2, cueZ: 0.5 })
    expect(new Preview(skill, { visuals: false }).seek(0).world.traces.some((t) => t.kind === 'cue')).toBe(
      false,
    )
  })
  it('keeps cue events without inventing a position when the effect limit is reached', () => {
    const skill = make()
    skill.duration = 50
    skill.steps = {
      flash: { op: 'PlayCue', start: 0, repeat: 50, every: 1, cue: 'frost', ticks: 60 },
    }
    const w = new Preview(skill, { players: 10 }).seek(49).world
    const cues = w.traces.filter((t) => t.kind === 'cue')
    expect(cues).toHaveLength(500)
    expect(w.effects).toHaveLength(LIMITS.activeEffects)
    expect(cues.filter((t) => t.cueX !== undefined)).toHaveLength(w.effects.length)
    expect(cues.filter((t) => t.cueZ !== undefined)).toHaveLength(w.effects.length)
  })
  it('uses the same recorded point for telegraph and impact, with a separate adjustable launch', () => {
    const s = base()
    for (const [forward, offsetZ, offsetY] of [
      [-2.8, -1.25, 4.2],
      [4, 1, 2],
      [0, 0, 9],
    ]) {
      Object.assign(s.steps.rock, { forward, offsetY, offsetZ })
      const p = new Preview(s, { inspectCollisions: true }),
        w = p.world
      p.seek(0)
      const lock = { x: w.enemies[0].x, z: w.enemies[0].z }
      near(
        w.effects.find((e) => e.cue === 'warning')!,
        lock,
      )
      p.seek(19)
      const b = w.bullets[0],
        from = { x: lock.x + forward, z: lock.z + offsetZ }
      near(b, from)
      expect(b.y).toBe(offsetY)
      near(b.path!.to, lock)
      for (let frame = 20; frame <= 57; frame++) {
        const height = b.y!
        p.step()
        expect(b.y).toBeLessThan(height)
        expect(b.y).toBeGreaterThan(0)
        const remain = b.y! / offsetY
        near(b, { x: lock.x + forward * remain, z: lock.z + offsetZ * remain })
        expect(w.stats.hits).toBe(0)
        expect(w.areas).toHaveLength(0)
      }
      p.step()
      expect(w.time).toBe(58)
      expect(w.bullets).toHaveLength(0)
      near(w.areas[0], lock)
      near(w.inspection!.travelled[0], lock)
      expect(w.inspection!.travelled[0].y).toBe(0)
      expect(w.stats.damage).toBe(684)
      const log = w.traces.find((t) => t.kind === 'spawn')!
      near(log, from)
      expect(log).toMatchObject({ y: offsetY, endX: lock.x, endZ: lock.z })
      const sample = rehearse(s, {}, compile(s)).ranges.get('rock')!
      expect(sample.tick).toBe(58)
      expect(sample.shots[0].path?.landingStep).toBe('aim')
    }
  })
  it('keeps a shared capture when renaming either a location or an event', () => {
    const s = base()
    renamePoint(s, 'aim', 'ground')
    expect([s.steps.rock.point, s.steps.rock.endPoint]).toEqual(['ground', 'ground'])
    expect(s.steps.warn.on).toBe('aim.captured')
    rename(s, 'aim', 'lock')
    expect(s.steps.warn.on).toBe('lock.captured')
    expect(new Preview(s).seek(58).world.stats.damage).toBe(684)
    s.steps.extra = { op: 'CapturePoint', slot: 'another', start: 10 }
    expect(() => renamePoint(s, 'lock', 'another')).toThrow()
  })
  it('locks at warning time and permits dodging the marked ground', () => {
    const p = new Preview(base(), { targets: 1 }).seek(0),
      w = p.world
    const x = w.enemies[0].x
    w.enemies[0].x = -4
    p.seek(19)
    expect(w.bullets[0].path!.to.x).toBe(x)
    w.enemies[0].x = -5
    p.seek(58)
    expect(w.stats.damage).toBe(0)
    expect(w.areas[0].x).toBe(x)
  })
  it('resolves independent actor IDs, world coordinates, and facing without reflecting Z', () => {
    const s = make(
      { speed: 77 },
      {
        anchor: 'object',
        object: '101',
        forward: -2,
        offsetY: 5,
        offsetZ: 1,
        endAnchor: 'object',
        endObject: '100',
        endForward: 0.5,
        endOffsetZ: -0.4,
      },
    )
    const p = new Preview(s, { face: -1, targets: 2 }).seek(0),
      w = p.world
    const [a, b] = w.enemies
    near(w.bullets[0], { x: b.x + 2, z: b.z + 1 })
    const goal = { x: a.x - 0.5, z: a.z - 0.4 }
    near(w.bullets[0].path!.to, goal)
    p.seek(10)
    near(w.areas[0], goal)
    Object.assign(s.steps.fire, { anchor: 'world', endAnchor: 'world' })
    const u = new Preview(s, { face: -1 }).seek(0).world.bullets[0]
    near(u, { x: -2, z: 1 })
    near(u.path!.to, { x: 0.5, z: -0.4 })
  })
  it('spawns from bones, respects host sockets and skips unresolvable object or mount', () => {
    const s = make({}, { anchor: 'nearest', socket: 'head', offsetY: 2, forward: -1, endAnchor: 'origin' })
    const p = new Preview(s, { targets: 1 }).seek(0),
      b = p.world.bullets[0]
    near(b.path!.to, p.world.enemies[0])
    expect(b.y).toBeCloseTo(3.82)
    const g = new Preview(s, {
      rules: { socket: (_actor, key) => (key === 'head' ? { x: 2, y: 4, z: 1 } : undefined) },
    }).seek(0)
    expect(g.world.bullets[0]).toMatchObject({ x: 1, z: 1, y: 6 })
    s.steps.fire.socket = 'missing'
    const skipped = new Preview(s).seek(0).world
    expect(skipped.stats.warnings).toBe(1)
    expect(skipped.bullets).toHaveLength(0)
    Object.assign(s.steps.fire, { anchor: 'object', object: 'boss' })
    delete s.steps.fire.socket
    expect(new Preview(s).seek(0).world.bullets).toHaveLength(0)
    const w = new Preview(s, {
      rules: { object: (key) => (key === 'boss' ? { x: -2, y: 1, z: 1 } : undefined) },
    }).seek(0).world
    expect(w.bullets[0]).toMatchObject({ x: -3, y: 3, z: 1 })
  })
  it('supports per-target launch from a hit event and fixed last-tick ground contact', () => {
    const s = make(
      { lifetime: 1 },
      { anchor: 'hit', forward: 2, offsetZ: -2, endAnchor: 'origin', on: 'find.hit' },
    )
    delete s.steps.fire.start
    s.steps.find = { op: 'AreaQuery', shape: 'circle', radius: 13, start: 0 }
    const w = new Preview(s, { targets: 3, inspectCollisions: true }).seek(0).world
    expect(w.stats.projectiles).toBe(3)
    expect(w.bullets).toHaveLength(0)
    w.inspection!.travelled.forEach((b, i) => {
      near(b, w.enemies[i])
      expect(b.y).toBe(0)
    })
  })
  it('keeps legacy vertical falls and original speed-based arcs', () => {
    const s = make({ speed: 80 }, { forward: 2, offsetZ: -0.5 })
    const p = new Preview(s).seek(0)
    const b = p.world.bullets[0]
    expect(b.y).toBe(3)
    const point = { x: p.world.hero.x + 2, z: -0.5 }
    p.seek(7)
    near(b, point)
    expect(b.y).toBeLessThan(3)
    p.seek(10)
    near(p.world.areas[0], point)
    const a = make({ motion: 'arc', speed: 6, lifetime: 10 })
    const w = new Preview(a).seek(9).world
    near(w.areas[0], { x: w.hero.x + 1, z: 0 })
  })
  it('keeps trajectory deterministic through a seek, interruption and a detached cast', () => {
    const s = base()
    s.duration = 21
    s.steps.cast.endExclusive = 21
    s.demo!.frame = 19
    const p = new Preview(s, { interruptAt: 20 }).seek(58)
    expect(p.world.stats.damage).toBe(684)
    const before = structuredClone(p.world.traces)
    p.seek(3).seek(58)
    expect(p.world.traces).toEqual(before)
    expect(new Preview(s, { visuals: false }).seek(58).world.stats.damage).toBe(684)
    s.projectiles!.Meteor_Fire_01.onInterrupt = 'destroy'
    expect(new Preview(s, { interruptAt: 20 }).seek(58).world.stats.damage).toBe(0)
  })
  it('keeps the orbit centre on its chosen object, including offsets after tick one', () => {
    const s = make(
      { motion: 'orbit', degreesPerSecond: 0, orbitRadius: 1, pierce: 30 },
      { anchor: 'object', object: '101', forward: -1.5, offsetZ: 1 },
    )
    const p = new Preview(s, { targets: 2 }).seek(0)
    const e = p.world.enemies[1],
      b = p.world.bullets[0]
    near(b, { x: e.x - 0.5, z: e.z + 1 })
    e.x -= 1
    p.world.hero.z = 2
    p.step()
    near(b, { x: e.x - 0.5, z: e.z + 1 })
  })
  it('lets another projectile be the source and snapshots it before that tick moves', () => {
    const s = make({ motion: 'line', speed: 6, pierce: 3 }, { offsetY: 1.5 })
    s.steps.child = {
      op: 'SpawnProjectile',
      projectile: 'stone',
      anchor: 'object',
      object: 'shot:fire',
      start: 2,
      offsetZ: 1,
    }
    rename(s, 'fire', 'bolt')
    expect(s.steps.child.object).toBe('shot:bolt')
    const w = new Preview(s).seek(2).world
    expect(w.bullets[1].x0).toBeCloseTo(w.hero.x + 0.2)
    expect(w.bullets[1]).toMatchObject({ z: 1, y: 1.5 })
  })
  it('anchors a landing cue to a specific shot, even after renaming or ending the cast', () => {
    const s = make({ motion: 'arc', contact: false }, { endAnchor: 'origin', endForward: 2, endOffsetZ: 1 })
    s.duration = 3
    s.steps.warn = {
      op: 'PlayCue',
      start: 0,
      order: 1,
      anchor: 'object',
      object: 'shot:fire',
      cue: 'warning',
      bindLanding: true,
      ticks: 60,
    }
    rename(s, 'fire', 'drop')
    const p = new Preview(s, { face: -1 }).seek(0)
    const w = p.world
    const { id, path } = w.bullets[0]
    expect(w.effects.find((e) => e.step === 'warn')).toMatchObject({ ...path!.to, boundProjectile: id })
    expect(w.traces.find((t) => t.step === 'warn')).toMatchObject({ launcher: 'drop', shot: id })
    p.seek(10)
    expect(w.hero.cast?.active).toBe(false)
    expect(w.effects.some((e) => e.step === 'warn')).toBe(true)
    p.seek(11)
    expect(w.effects.some((e) => e.step === 'warn')).toBe(false)
    s.steps.warn.object = '100'
    expect(() => validate(s)).toThrow(/bindLanding/)
  })
  it('keeps landing references valid when copying, removing or stripping a launcher', () => {
    const s = base('marked_blades')
    const ids = dependencies(s, ['drop'])
    expect(ids).toContain('warn')
    const copy = structuredClone(s)
    const pasted = pasteSteps(copy, Object.fromEntries(ids.map((id) => [id, s.steps[id]])), 16)
    const launcher = pasted.find((id) => copy.steps[id].op === 'SpawnProjectile')!
    expect(copy.steps[pasted.find((id) => copy.steps[id].bindLanding)!].object).toBe('shot:' + launcher)
    for (const id of ids) delete copy.steps[id]
    validate(copy)

    // Only the landing cue references this disabled launcher, without a .hit or .expire listener.
    for (const id of ids) if (id !== 'drop' && id !== 'warn') delete s.steps[id]
    s.steps.drop.disabled = true
    const compact = stripEditorData(s)
    expect(compact.steps.drop.disabled).toBe(true)
    expect(new Preview(compact).seek(16).world.effects.some((e) => e.step === 'warn')).toBe(false)
  })
})
describe('editable string asset keys', () => {
  it('copies a unique cross-skill asset once, ignores property order and rejects conflicting donor data', () => {
    const s = base(),
      a = make(),
      b = make()
    b.id = 'extra'
    b.projectiles!.stone = Object.fromEntries(Object.entries(a.projectiles!.stone).reverse()) as Projectile
    bindProjectile(s, 'rock', 'projectile', 'stone', [a, b])
    expect(s.projectiles!.stone).toEqual(a.projectiles!.stone)
    b.projectiles!.stone.lifetime = 50
    expect(s.projectiles!.stone.lifetime).toBe(11)
    expect(() => bindProjectile(base(), 'rock', 'projectile', 'stone', [a, b])).toThrow(/同名/)
  })
  it('clones on new ID, reuses local definitions, links only used external entries and preserves the author source', () => {
    const s = base()
    const id = 'Particle/Fire.流星-A:002'
    bindProjectile(s, 'rock', 'projectile', id)
    const item = s.projectiles![id]
    expect(item).not.toBe(s.projectiles!.Meteor_Fire_01)
    item.lifetime = 30
    expect(s.projectiles!.Meteor_Fire_01.lifetime).toBe(40)
    bindProjectile(s, 'rock', 'projectile', 'Meteor_Fire_01')
    expect(s.steps.rock.projectile).toBe('Meteor_Fire_01')
    bindProjectile(s, 'rock', 'projectile', id)
    const linked = stripEditorData(s)
    expect(Object.keys(linked.projectiles!)).toEqual([id])
    const doc = structuredClone(s)
    delete doc.projectiles
    const external = linkProjectiles(doc, s.projectiles!)
    expect(doc.projectiles).toBeUndefined()
    expect(external.projectiles).toEqual(linked.projectiles)
    expect(new Preview(external).seek(48).world.stats.damage).toBe(684)
    expect(() => linkProjectiles(doc, {})).toThrow(/缺少投射物/)
    expect(new Ajv({ strict: false }).compile(skillSchema)(s)).toBe(true)
    expect(patchSkill(base(), changes(base(), s))).toEqual(s)
    const book = fresh()
    s.id = 'new_meteor'
    book.list.push(s)
    expect(restoreLibrary(storeLibrary(book)).list.find((item) => item.id === s.id)).toEqual(s)
  })
  it('preserves spaces, separators and case in an asset name', () => {
    const id = 'FX/Fire Spell@Meteor-01 '
    const skill = make()
    bindProjectile(skill, 'fire', 'projectile', id)
    const program = compile(stripEditorData(skill))
    expect(program.ops[0]).toMatchObject({ op: 'SpawnProjectile', projectile: id })
    expect(Object.keys(program.projectiles)).toEqual([id])
    expect(patchSkill(make(), changes(make(), skill))).toEqual(skill)
  })
  it('rejects invalid keys or collisions and updates every usage on rename', () => {
    const s = make()
    s.steps.more = { ...s.steps.fire, start: 12 }
    for (const bad of ['__proto__', 'constructor', 'prototype', 'a'.repeat(97), 'not\nvalid', '  ', '']) {
      expect(() => bindProjectile(s, 'fire', 'projectile', bad)).toThrow()
      const doc = structuredClone(s)
      doc.projectiles = { ...doc.projectiles, [bad]: s.projectiles!.stone }
      expect(() => validate(doc)).toThrow()
    }
    renameProjectile(s, 'stone', 'IceSword-7')
    expect(s.steps.fire.projectile).toBe('IceSword-7')
    expect(s.steps.more.projectile).toBe('IceSword-7')
    const other = base()
    bindProjectile(s, 'fire', 'projectile', 'Meteor_Fire_01', [other])
    expect(s.projectiles!.Meteor_Fire_01).toEqual(other.projectiles!.Meteor_Fire_01)
    expect(s.projectiles!.Meteor_Fire_01).not.toBe(other.projectiles!.Meteor_Fire_01)
    expect(() => renameProjectile(s, 'IceSword-7', 'Meteor_Fire_01')).toThrow()
  })
})
describe('separate cancellation policy, input and lifetime', () => {
  const setup = () => {
    const g = new Training('#id=orbit_blades', () => {})
    const press = () => g.tick({ x: 0, z: 0 }, ['attack'], new Set(['attack']))
    const step = (x = 0) => g.tick({ x, z: 0 }, [], new Set())
    press()
    const hero = g.world.hero
    const x = hero.x
    for (let i = 1; i <= 14; i++) step(1)
    expect(g.world.bullets).toHaveLength(4)
    expect(hero.x).toBe(x)
    return { g, press, step, hero, x }
  }
  it('permits a fresh movement or valid next cast after launch, but not a cooldown cancel', () => {
    const { g, press, step, hero } = setup()
    press()
    expect(hero.cast!.active).toBe(false)
    expect(hero.cast!.endReason).not.toBe('skill')
    expect(g.world.stats.casts).toBe(1)
    g.pick(g.book.entries.findIndex((e) => e.skill.id === 'ember_dash'))
    step()
    press()
    expect(g.world.hero.cast!.program.id).toBe('ember_dash')
    expect(g.world.bullets).toHaveLength(4)
    const u = setup()
    u.step(1)
    expect(u.hero.x).toBeGreaterThan(u.x)
    expect(u.g.world.bullets).toHaveLength(4)
    u.g.world.interrupt()
    expect(u.g.world.bullets).toHaveLength(4)
    const z = setup()
    z.g.world.interrupt()
    z.step()
    expect(z.g.world.bullets).toHaveLength(4)
    const fragile = base('orbit_blades')
    fragile.projectiles!.ice_sword.onInterrupt = 'destroy'
    const p = new Preview(fragile).seek(14)
    p.world.interrupt()
    p.step()
    expect(p.world.bullets).toHaveLength(0)
  })
  it('does not interrupt when stationary or a host vetoes the input', () => {
    const w = new World({ rules: { cancel: (_c, _kind, _next, _ok) => false } })
    const channel = base('orbit_blades')
    channel.duration = 90
    channel.steps.guard = { op: 'Pose', start: 15, endExclusive: 89, pose: 'guard' }
    w.cast(compile(channel))
    for (let i = 0; i <= 46; i++) {
      w.walk(0, 0)
      w.step()
    }
    expect(w.hero.pose).toBe('guard')
    w.walk(1, 0)
    expect(w.hero.cast!.active).toBe(true)
    expect(w.cast(compile(base('ember_dash')))).toBeUndefined()
    expect(w.hero.cast!.active).toBe(true)
  })
  it('supports distinct, reversible move and skill gates on successive frames', () => {
    const w = new World()
    const doc = base('orbit_blades')
    doc.duration = 30
    doc.steps.cancel.allowSkill = false
    doc.steps.close = { op: 'AddCancelPoint', start: 15, allowMove: false, allowSkill: true }
    w.cast(compile(doc))
    for (let i = 0; i <= 14; i++) w.step()
    expect(w.canCancel(w.hero, 'move')).toBe(true)
    expect(w.cast(compile(base('ember_dash')))).toBeUndefined()
    w.step()
    w.walk(1, 0)
    expect(w.hero.cast!.active).toBe(true)
    expect(w.cast(compile(base('ember_dash')))).toBeDefined()
  })
})
