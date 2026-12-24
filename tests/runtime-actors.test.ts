import { describe, expect, it } from 'vitest'
import {
  LIMITS,
  Preview,
  TICKS,
  World,
  compile,
  sweep,
  touches,
  type Buff,
  type Drill,
  type Projectile,
  type Skill,
  type Step,
  type TraceKind,
  type Volume,
} from '../packages/runtime'

function skill(steps: Skill['steps'], extra: Partial<Skill> = {}): Skill {
  return {
    version: 1,
    id: 'trial',
    name: 'Trial',
    icon: 'counter',
    element: 'physical',
    duration: 20,
    steps,
    ...extra,
  }
}

function trial(steps: Skill['steps'], drill: Drill = {}, extra: Partial<Skill> = {}) {
  return new Preview(skill(steps, extra), { targets: 1, ...drill })
}

function events(w: World, kind: TraceKind) {
  return w.traces.filter((t) => t.kind === kind)
}

const origin = { id: 1, x: 0, z: 0 }
const volume: Volume = {
  id: 'area',
  shape: 'box',
  x: 0,
  z: 0,
  width: 4,
  depth: 2,
  radius: 3,
  angle: 90,
  facing: 1,
}

describe('ground-plane contacts', () => {
  it('includes tangent corners and edges, without treating a rounded corner as a square', () => {
    expect(touches(volume, { x: 2.5, z: 0 }, 0.5)).toBe(true)
    expect(touches(volume, { x: -2.3, z: -1.4 }, 0.5)).toBe(true)
    expect(touches(volume, { x: 2.3, z: 1.401 }, 0.5)).toBe(false)
    const circle: Volume = { ...volume, shape: 'circle', x: 3, z: 1 }
    expect(touches(circle, { x: 0.9, z: 3.8 }, 0.5)).toBe(true)
    expect(touches(circle, { x: 0.9, z: 3.801 }, 0.5)).toBe(false)
  })

  it.each([1, -1] as const)('tests sector arc, flank and vertex when facing %i', (facing) => {
    const v: Volume = { ...volume, shape: 'sector', facing }
    // The perpendicular distance from (1, 1 + d) to the 45° edge is d/sqrt(2).
    const d = 0.5 * Math.SQRT2
    expect(touches(v, { x: facing, z: -1 - d }, 0.5)).toBe(true)
    expect(touches(v, { x: facing, z: 1 + d + 0.001 }, 0.5)).toBe(false)
    expect(touches(v, { x: facing * 3.5, z: 0 }, 0.5)).toBe(true)
    expect(touches(v, { x: facing * 3.501, z: 0 }, 0.5)).toBe(false)
    expect(touches(v, { x: -facing * 0.5, z: 0 }, 0.5)).toBe(true)
    expect(touches(v, { x: -facing * 0.501, z: 0 }, 0.5)).toBe(false)
    expect(touches({ ...v, angle: 360 }, { x: -facing * 3, z: 0 }, 0)).toBe(true)
  })

  it('returns the first segment fraction for a swept circle including starting overlaps and the endpoint', () => {
    const center = { x: 3, z: 0 }
    expect(sweep(0, 0, 8, 0, center, 1)).toBe(0.25)
    expect(sweep(5, -1, -4, 0, center, 1)).toBe(0.5)
    expect(sweep(0, 0, 2, 0, center, 1)).toBe(1)
    expect(sweep(3, 0, 0, 0, center, 1)).toBe(0)
    expect(sweep(0, 0, 0, 0, center, 1)).toBe(Infinity)
    expect(sweep(0, 0, -8, 0, center, 1)).toBe(Infinity)
    expect(sweep(0, 0, 1, 0, center, 1)).toBe(Infinity)
    expect(sweep(0, 1.001, 8, 0, center, 1)).toBe(Infinity)
  })

  it('includes a decimal end-of-tick contact without reaching beyond the segment', () => {
    expect(sweep(0, 0, 0.3, 0, { x: 0.78, z: 0 }, 0.48)).toBeCloseTo(1)
    expect(sweep(0, 0, 0.3, 0, { x: 0.78001, z: 0 }, 0.48)).toBe(Infinity)
  })
})

describe('facing, movement and contact order', () => {
  it.each(['linear', 'out', 'in', 'smooth'] as const)(
    'finishes the full %s move while mirroring X only',
    (curve) => {
      const p = trial(
        {
          turn: { op: 'FaceTarget', start: 0, target: 'nearest' },
          walk: { op: 'Move', start: 0, endExclusive: 4, curve, distance: 4, depth: 2 },
          hop: { op: 'Teleport', start: 4, distance: 1, depth: -0.5 },
        },
        { positions: [origin, { id: 100, x: -3, z: 0 }] },
      )
      expect(p.seek(3).world.hero).toMatchObject({ facing: -1, x: -4, z: 2 })
      expect(p.seek(4).world.hero).toMatchObject({ x: -5, z: 1.5 })
    },
  )

  it('clamps to field limits and normalizes diagonal walking, without sliding during a cast', () => {
    const w = new World()
    const x = w.hero.x
    w.walk(-4, 3)
    expect(Math.hypot(w.hero.x - x, w.hero.z)).toBeCloseTo(0.069)
    expect(w.hero).toMatchObject({ facing: -1, pose: 'run' })
    w.cast(compile(skill({ push: { op: 'Teleport', start: 0, distance: 16, depth: 8 } })))
    w.step()
    w.walk(1, -1)
    expect(w.hero).toMatchObject({ x: -LIMITS.x, z: LIMITS.z, facing: -1 })
  })

  it('moves before evaluating hit windows even if the window was scheduled first', () => {
    const p = trial(
      {
        blade: {
          op: 'HitWindow',
          start: 0,
          endExclusive: 1,
          order: -1,
          shape: 'circle',
          radius: 0.2,
          forward: 0.5,
          offsetZ: 0.5,
        },
        dash: { op: 'Move', start: 0, endExclusive: 1, distance: 1, depth: 0.5 },
        cut: { op: 'Damage', on: 'blade.hit' },
      },
      { face: -1, positions: [origin, { id: 100, x: -1.5, z: 1 }] },
    )
    const w = p.seek(0).world
    expect(w.areas[0]).toMatchObject({ x: -1.5, z: 1, facing: -1 })
    expect(w.stats).toMatchObject({ hits: 1, damage: 100 })
    expect(p.seek(1).world.areas).toHaveLength(0)
  })

  it.each([
    { rehit: 0, ticks: [1] },
    { rehit: 2, ticks: [1, 3, 5] },
  ])('limits contacts per actor within [start, endExclusive) for rehit=$rehit', ({ rehit, ticks }) => {
    const w = trial(
      {
        cut: { op: 'HitWindow', start: 1, endExclusive: 6, shape: 'circle', radius: 4, rehit },
      },
      { targets: 2, distance: 1 },
    ).seek(7).world
    for (const e of w.enemies)
      expect(
        events(w, 'hit')
          .filter((t) => t.target === e.id)
          .map((t) => t.t),
      ).toEqual(ticks)
  })

  it('resolves ties by actor ID and limits a query to its nearest contacts', () => {
    const w = trial(
      {
        ring: { op: 'AreaQuery', start: 0, shape: 'circle', radius: 4, maxTargets: 2 },
      },
      {
        targets: 3,
        positions: [origin, { id: 100, x: 3, z: 0 }, { id: 101, x: -1, z: 0 }, { id: 102, x: 1, z: 0 }],
      },
    ).seek(0).world
    expect(events(w, 'hit').map((e) => e.target)).toEqual([101, 102])
  })
})

const shot: Step = { op: 'SpawnProjectile', projectile: 'bolt', start: 0 }
function fire(projectile: Partial<Projectile>, drill: Drill = {}, steps: Skill['steps'] = {}) {
  return trial(
    { shot, ...steps },
    { positions: [origin, { id: 100, x: 6, z: 0 }], ...drill },
    {
      projectiles: {
        bolt: { name: 'Bolt', motion: 'line', lifetime: 10, speed: TICKS, radius: 0.1, ...projectile },
      },
    },
  )
}

describe('projectile trajectories and contact lifetime', () => {
  it('sweeps in travel order, hits exactly pierce + 1, and expires at the impact point', () => {
    const p = fire(
      { speed: TICKS * 2, pierce: 1 },
      {
        targets: 3,
        positions: [origin, { id: 100, x: 1.9, z: 0 }, { id: 101, x: 1.3, z: 0 }, { id: 102, x: 0.7, z: 0 }],
      },
      {
        impact: { op: 'Damage', on: 'shot.hit', power: 0.5 },
        trail: { op: 'PlayCue', on: 'shot.expire', anchor: 'hit', cue: 'spark' },
      },
    )
    const w = p.seek(0).world
    expect(events(w, 'hit').map((t) => t.target)).toEqual([102, 101])
    expect(w.stats.damage).toBe(100)
    expect(w.effects.find((fx) => fx.cue === 'spark')?.x).toBeCloseTo(1.3 - 0.38 - 0.1)
    expect(w.bullets).toHaveLength(0)
  })

  it('rotates a homing projectile by at most the configured angle each tick', () => {
    const p = fire(
      { motion: 'homing', degreesPerSecond: 600 },
      { positions: [origin, { id: 100, x: 0, z: 3 }] },
    )
    const b = p.seek(0).world.bullets[0]
    expect(b.angle).toBeCloseTo(Math.PI / 18)
    expect(Math.hypot(b.x, b.z)).toBeCloseTo(1)
    expect(p.seek(1).world.bullets[0].angle).toBeCloseTo(Math.PI / 9)
  })

  it('rotates distinct orbit blades around a moving caster, with no duplicate 360° endpoint', () => {
    const p = fire(
      { motion: 'orbit', degreesPerSecond: -360, orbitRadius: 1.5 },
      {},
      {
        shot: { ...shot, count: 4, spread: 360 },
        move: { op: 'Move', start: 0, endExclusive: 4, curve: 'linear', distance: 2 },
      },
    )
    const { hero, bullets } = p.seek(2).world
    expect(bullets).toHaveLength(4)
    bullets.forEach((b, i) => {
      const angle = (Math.PI * i) / 2 - Math.PI / 10
      expect(b.x).toBeCloseTo(hero.x + Math.cos(angle) * 1.5)
      expect(b.z).toBeCloseTo(hero.z + Math.sin(angle) * 1.5)
    })
  })

  it('contacts only the landing point of an arc and removes it on the final tick', () => {
    const p = fire(
      { motion: 'arc', lifetime: 3 },
      {
        targets: 2,
        positions: [origin, { id: 100, x: 1, z: 0 }, { id: 101, x: 3, z: 0 }],
      },
    )
    expect(p.seek(1).world.stats.hits).toBe(0)
    const w = p.seek(2).world
    expect(events(w, 'hit').map((e) => e.target)).toEqual([101])
    expect(w.bullets).toHaveLength(0)
  })

  it('uses a per-projectile rehit clock when an enemy stays inside a stationary projectile', () => {
    const w = fire(
      { speed: 0, lifetime: 5, pierce: 10, rehit: 2 },
      { positions: [origin, { ...origin, id: 100 }] },
    ).seek(5).world
    expect(events(w, 'hit').map((t) => t.t)).toEqual([0, 2, 4])
    expect(events(w, 'projectileEnd')).toHaveLength(1)
  })

  it.each(['keep', 'destroy'] as const)(
    'handles onInterrupt=%s separately from cancelling the cast',
    (onInterrupt) => {
      const w = fire(
        { onInterrupt },
        { interruptAt: 1, positions: [origin, { id: 100, x: 3, z: 0 }] },
        {
          cut: { op: 'Damage', on: 'shot.hit' },
          future: { op: 'Damage', start: 5, target: 'nearest' },
        },
      ).seek(6).world
      expect(events(w, 'interrupt')).toHaveLength(1)
      expect(events(w, 'damage').map((t) => t.step)).toEqual(onInterrupt === 'keep' ? ['cut'] : [])
      expect(w.bullets).toHaveLength(0)
    },
  )
})

const ward: Step = { op: 'AddBuff', start: 0, target: 'self', buff: 'ward' }
function shield(value: number, duration = 5): Buff {
  return { name: 'Ward', kind: 'shield', duration, value }
}

describe('damage, shields and status clocks', () => {
  it.each([
    { value: 100, incomingAt: 1, hp: 1000, remaining: 15, blocked: 1 },
    { value: 50, incomingAt: 1, hp: 965, remaining: 0, blocked: 0 },
    { value: 100, incomingAt: 5, hp: 915, remaining: 0, blocked: 0 },
  ])(
    'absorbs an incoming hit with ward=$value at tick $incomingAt',
    ({ value, incomingAt, hp, remaining, blocked }) => {
      const w = trial({ ward }, { incomingAt }, { buffs: { ward: shield(value) } }).seek(incomingAt).world
      expect(w.hero.hp).toBe(hp)
      expect(w.hero.statuses[0]?.shield ?? 0).toBe(remaining)
      expect(w.stats.blocked).toBe(blocked)
      expect(events(w, 'shield').map((t) => t.amount)).toEqual(incomingAt === 5 ? [] : [Math.min(value, 85)])
      expect(events(w, 'expire')).toHaveLength(incomingAt === 5 ? 1 : 0)
    },
  )

  it('applies defense before the shield and caps lethal damage at available HP', () => {
    const w = trial(
      {
        ward: { ...ward, target: 'nearest' },
        cut: { op: 'Damage', start: 1, repeat: 3, every: 1, target: 'nearest', power: 1.5, flat: 10 },
      },
      { targetHp: 49, defense: 100 },
      { buffs: { ward: shield(100) } },
    ).seek(4).world
    expect(events(w, 'shield').map((e) => e.amount)).toEqual([80, 20])
    expect(events(w, 'damage').map((e) => e.amount)).toEqual([49])
    expect(w.stats).toMatchObject({ kills: 1, damage: 49, blocked: 1 })
    expect(w.enemies[0]).toMatchObject({ pose: 'fall', hp: 0, statuses: [] })
    expect(events(w, 'death')).toHaveLength(1)
  })

  it('expires independent layers before processing a tick, and keeps ticking after the cast ends', () => {
    const p = trial(
      {
        apply: { op: 'AddBuff', start: 0, repeat: 2, every: 2, target: 'nearest', buff: 'burn' },
        dot: { op: 'Damage', on: 'buff.burn.tick', power: 0.1 },
      },
      {},
      {
        duration: 3,
        buffs: {
          burn: {
            name: 'Burn',
            kind: 'mark',
            interval: 2,
            duration: 4,
            maxStacks: 2,
            refresh: 'independent',
          },
        },
      },
    )
    expect(p.seek(2).world.enemies[0].statuses[0]).toMatchObject({ stacks: 2, expires: 4 })
    expect(p.seek(4).world.enemies[0].statuses[0]).toMatchObject({ stacks: 1, expires: 6 })
    const w = p.seek(6).world
    expect(events(w, 'damage').map((t) => [t.t, t.amount])).toEqual([
      [2, 10],
      [4, 10],
    ])
    expect(events(w, 'expire').map((t) => t.t)).toEqual([6])
    expect(w.enemies[0].statuses).toHaveLength(0)
  })

  it('refreshes capped stacks without emitting another full event, and respects ignore', () => {
    const p = trial(
      {
        power: { op: 'AddBuff', start: 0, repeat: 3, every: 1, target: 'self', buff: 'boost' },
        full: { op: 'EmitSignal', on: 'buff.boost.full', signal: 'full' },
        shield: { ...ward, repeat: 2, every: 2 },
        strike: { op: 'Damage', start: 3, target: 'nearest' },
      },
      {},
      {
        buffs: {
          boost: { name: 'Boost', kind: 'power', duration: 3, maxStacks: 2, value: 0.25 },
          ward: { ...shield(85, 3), refresh: 'ignore' },
        },
      },
    )
    const w = p.seek(3).world
    expect(w.stats.damage).toBe(150)
    expect(events(w, 'signal').map((t) => t.t)).toEqual([1])
    expect(w.hero.statuses).toHaveLength(1)
    expect(w.hero.statuses[0]).toMatchObject({ id: 'boost', stacks: 2, expires: 5 })
    expect(p.seek(5).world.hero.statuses).toHaveLength(0)
  })

  it('pauses the cast clock for hit-stop, while world time and status expiry keep advancing', () => {
    const w = trial(
      {
        ward,
        wait: { op: 'HitStop', start: 0, ticks: 2 },
        strike: { op: 'Damage', start: 1, target: 'nearest' },
      },
      {},
      { buffs: { ward: shield(30, 2) } },
    ).seek(3).world
    expect(events(w, 'expire').map((t) => t.t)).toEqual([2])
    expect(events(w, 'damage')[0]).toMatchObject({ t: 3, frame: 1 })
  })
})

const hold: Step = { op: 'InputWindow', start: 1, endExclusive: 6, input: 'charge', holdTicks: 2 }
describe('input windows and cancellation', () => {
  it('requires consecutive held ticks in the window, accepts once, then branches on the next tick', () => {
    const w = trial(
      {
        hold,
        jump: { op: 'Transition', on: 'hold.accept', to: 9 },
        skip: { op: 'Damage', start: 5, target: 'nearest' },
        finish: { op: 'Damage', start: 9, target: 'nearest', when: 'hold.accept' },
      },
      { keys: { 0: ['charge'], 1: ['charge'], 2: ['attack'], 3: ['charge'], 4: ['charge'], 5: ['charge'] } },
    ).seek(10).world
    expect(events(w, 'input').map((t) => t.t)).toEqual([4])
    expect(events(w, 'damage').map((t) => [t.step, t.frame, t.t])).toEqual([['finish', 9, 5]])
    expect(events(w, 'miss')).toHaveLength(0)
  })

  it('does not accept a hold completed at the exclusive end, and emits one miss', () => {
    const w = trial(
      {
        hold,
        failed: { op: 'EmitSignal', on: 'hold.miss', signal: 'failed' },
      },
      { keys: { 5: ['charge'], 6: ['charge'] } },
    ).seek(8).world
    expect(events(w, 'input')).toHaveLength(0)
    expect(events(w, 'miss').map((t) => t.t)).toEqual([6])
    expect(events(w, 'signal').map((t) => t.note)).toEqual(['failed'])
  })

  it('cancels open windows without resolving miss, leaving a moving character idle', () => {
    const p = trial(
      {
        hold,
        glide: { op: 'Move', start: 0, endExclusive: 6, curve: 'linear', distance: 6 },
        pose: { op: 'Pose', start: 0, endExclusive: 6, pose: 'dash' },
      },
      { positions: [origin], interruptAt: 2, keys: { 1: ['charge'], 2: ['charge'] } },
    )
    expect(p.seek(1).world.hero).toMatchObject({ pose: 'dash', x: 2 })
    const w = p.seek(8).world
    expect(w.hero).toMatchObject({ pose: 'idle', x: 2 })
    expect(events(w, 'interrupt')).toHaveLength(1)
    expect(w.traces.filter((t) => ['input', 'miss', 'finish'].includes(t.kind))).toHaveLength(0)
  })

  it.each([
    { interruptAt: 1, incomingAt: 2, expected: 0 },
    { interruptAt: undefined, incomingAt: 7, expected: 0 },
    { interruptAt: undefined, incomingAt: 2, expected: 1 },
  ])(
    'only dispatches combat counters during an active cast at $incomingAt (interrupt $interruptAt)',
    ({ interruptAt, incomingAt, expected }) => {
      const w = trial(
        {
          counter: { op: 'Damage', on: 'combat.incoming' },
        },
        { incomingAt, interruptAt },
        { duration: 4 },
      ).seek(8).world
      expect(events(w, 'damage').filter((t) => t.step === 'counter')).toHaveLength(expected)
    },
  )

  it('replays the same events after a backward seek, independent of rendering or trace collection', () => {
    const steps: Skill['steps'] = {
      shot,
      hit: { op: 'Damage', on: 'shot.hit' },
      spark: { op: 'PlayCue', on: 'shot.hit', cue: 'spark', anchor: 'hit' },
    }
    const p = fire({}, {}, steps).seek(12)
    const summary = p.summary()
    const traces = p.world.traces
    expect(p.seek(1).seek(12).summary()).toEqual(summary)
    expect(p.world.traces).toEqual(traces)
    const headless = fire({}, { visuals: false, trace: false }, steps).seek(12)
    expect(headless.summary()).toEqual(summary)
    expect(headless.world.traces).toHaveLength(0)
    expect(headless.world.effects).toHaveLength(0)
  })
})
