import { describe, it, expect } from 'vitest'
import { World, compile, Preview, type Skill, LIMITS } from '../packages/runtime'

const skill = (steps: Skill['steps']): Skill => ({
  version: 1,
  id: 'test',
  name: 'test',
  icon: 'fireball',
  element: 'fire',
  duration: 12,
  steps,
})
describe('per-world arena rules', () => {
  it('preserves the training defaults and isolates a small arena', () => {
    const bounds = { x: 2, z: 0.5 }
    const tiny = new World({
      players: 3,
      targets: 6,
      bounds,
      playerRadius: 0.5,
      targetRadius: 0.2,
      walkSpeed: 1,
      enemyAttack: 12,
    })
    bounds.x = 12
    expect(tiny.actors.every((a) => Math.abs(a.x) <= 2 && Math.abs(a.z) <= 0.5)).toBe(true)
    expect(tiny.hero.radius).toBe(0.5)
    expect(tiny.enemies[0]).toMatchObject({ radius: 0.2, attack: 12 })
    tiny.hero.x = 0
    tiny.walk(1, 0)
    expect(tiny.hero.x).toBe(1)
    tiny.walk(0, 1)
    tiny.walk(0, 1)
    expect(tiny.hero.z).toBe(0.5)
    expect(new World({ distance: 40 }).options.distance).toBe(12)
    const normal = new World()
    expect(normal.options.bounds).toEqual({ x: LIMITS.x, z: LIMITS.z })
    expect(normal.walkSpeed(normal.hero)).toBe(0.069)
    expect(normal.hero.radius).toBe(0.32)
    expect(normal.enemies[0]).toMatchObject({ radius: 0.38, attack: 85 })
  })
  it('applies bounds on teleport, summons and replay', () => {
    const p = new Preview(
      skill({
        a: { op: 'Teleport', distance: 16, depth: 6, start: 0 },
        z: { op: 'Summon', offset: 5, start: 0 },
      }),
      { bounds: { x: 8, z: 4 } },
    )
    for (let i = 0; i < 2; i++) {
      const w = p.reset().step().world
      expect(w.hero).toMatchObject({ x: 8, z: 4 })
      expect(w.entities[0].x).toBe(8)
    }
  })
  it('uses decay for the impulse as well as later ticks', () => {
    const w = new World({ knockbackDecay: 0.5, targets: 1 })
    w.cast(compile(skill({ push: { op: 'Knockback', start: 0, target: 'nearest', force: 2 } })))
    const a = w.enemies[0],
      x = a.x
    w.step()
    expect(a.vx).toBeCloseTo(1)
    w.step().step()
    expect(a.x - x).toBeCloseTo(1.5)
    expect(a.vx).toBeCloseTo(0.25)
  })
  it('respects enemy damage and respawn ticks', () => {
    const p = new Preview(skill({ s: { op: 'EmitSignal', signal: 'go', start: 0 } }), {
      playerHp: 100,
      enemyAttack: 101,
      respawn: true,
      respawnTicks: 2,
      incomingAt: 0,
    })
    expect(p.seek(0).world.hero.hp).toBe(0)
    expect(p.seek(1).world.hero.hp).toBe(0)
    expect(p.seek(2).world.hero.hp).toBe(100)
  })
  it('retains projectiles travelling inside a large arena', () => {
    const s = skill({ launch: { op: 'SpawnProjectile', start: 0, projectile: 'p' } })
    s.projectiles = {
      p: { name: 'p', motion: 'line', lifetime: 60, speed: 120, radius: 0.1, contact: false },
    }
    const p = new Preview(s, { bounds: { x: 50, z: 3 } })
    expect(p.seek(18).world.activeProjectiles).toBe(1)
  })
  it('mirrors input across drill actors and applies the optional interrupt to hero', () => {
    const p = new Preview(
      skill({ go: { op: 'InputWindow', start: 0, endExclusive: 5, input: 'attack', mode: 'press' } }),
      { players: 2, keys: { 0: ['attack'] }, interruptAt: 1 },
    )
    const w = p.seek(0).world
    expect(w.players.every((a) => a.cast?.flagged.has('go.accept'))).toBe(true)
    p.seek(1)
    expect(w.players.map((a) => a.cast?.active)).toEqual([false, true])
  })
})
