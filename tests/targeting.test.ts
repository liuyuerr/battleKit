import { describe, expect, it } from 'vitest'
import {
  World,
  compile,
  makePlan,
  loadPlan,
  diagnose,
  registerCommand,
  type Actor,
  type Skill,
  type Step,
  type BattleRules,
} from '../packages/runtime'
import { skills } from '../content'
import { makeStep } from '../apps/editor/doc'
import { renameTargetList } from '../apps/editor/commands'
import { rangeOwner, overlayFor, DEFAULT_DISPLAY } from '../apps/editor/collision'

const skill = (steps: Record<string, Step>): Skill => ({
  version: 1,
  id: 'targets',
  name: '选取',
  icon: 'meteor',
  element: 'ice',
  duration: 120,
  steps,
})
const find: Step = { op: 'FindTarget', start: 0, list: 'marks', shape: 'circle', radius: 12, maxTargets: 2 }
const use: Step = { op: 'TargetOperation', start: 2, list: 'marks' }
const ids = (actors: readonly Actor[]) => actors.map((a) => a.id)
const targets = (w: World, step: string) => w.traces.filter((t) => t.step === step).map((t) => t.target)

describe('battle-owned target selection', () => {
  it('filters, sorts, resolves ties by ID and limits without mutating a borrowed list', () => {
    const source: Actor[] = []
    const w = new World({
      targets: 5,
      players: 2,
      rules: {
        candidates: (q) => (q.side === 'enemy' ? source : undefined),
        target: (a) => a.id !== 102,
      },
    })
    const [a, b, c, d, e] = w.enemies
    source.push(e, c, d, b, b, a)
    Object.freeze(source)
    e.hp = 0
    c.hp = 1
    a.hp = 100
    b.hp = d.hp = 20
    d.maxHp = 500
    expect(ids(w.selectTargets({ sort: 'source' }))).toEqual([103, 101, 100])
    expect(ids(w.selectTargets({ sort: 'lowestHp', maxTargets: 1 }))).toEqual([101])
    expect(ids(w.selectTargets({ sort: 'lowestHpRatio' }))).toEqual([101, 103, 100])
    expect(ids(w.selectTargets({ sort: 'highestHpRatio', maxTargets: 2 }))).toEqual([100, 103])
    expect(ids(w.selectTargets({ sort: 'farthest', maxTargets: 2 }))).toEqual([103, 101])
    // The first player is 2.5m off-axis in a two-player drill.
    expect(ids(w.selectTargets({ range: 4 }))).toEqual([])
    expect(ids(w.selectTargets({ range: 4.5 }))).toEqual([100])
    expect(ids(w.selectTargets({ side: 'ally', excludeSelf: true }))).toEqual([2])
    expect(ids(w.selectTargets({ side: 'ally', caster: w.players[1] }))).toEqual([2, 1])
    expect(ids(source)).toEqual([104, 102, 103, 101, 101, 100])
    expect(w.selectTargets({ maxTargets: 0 })).toEqual([])
    expect(w.selectTargets({ range: -1 })).toEqual([])
  })
  it('supports a custom ranking policy for the same authored query, and accepts an empty source', () => {
    const p = compile(skill({ find }))
    const run = (rules: BattleRules) => {
      const w = new World({ rules })
      const cast = w.cast(p)!
      w.step()
      return ids(w.getTargetList(cast, 'marks'))
    }
    expect(run({})).toEqual([100, 101])
    expect(run({ compareTargets: (a, b, q) => (q.step?.id === 'find' ? b.id - a.id : undefined) })).toEqual([
      102, 101,
    ])
    expect(run({ candidates: () => [] })).toEqual([])
  })
  it('uses the shared selector for ranges, re-hit and chains without filtering after the cap', () => {
    const w = new World({ targets: 4, rules: { target: (a) => a.id !== 102 } })
    w.cast(
      compile(
        skill({
          circle: { op: 'AreaQuery', shape: 'circle', radius: 10, start: 0, sort: 'farthest', maxTargets: 1 },
          window: {
            op: 'HitWindow',
            shape: 'circle',
            radius: 10,
            start: 0,
            endExclusive: 3,
            sort: 'farthest',
            maxTargets: 1,
          },
          chain: { op: 'Chain', range: 10, count: 3, start: 1, sort: 'farthest' },
        }),
      ),
    )
    w.step().step().step()
    expect(targets(w, 'circle')).toEqual([103])
    expect(targets(w, 'window')).toEqual([103, 101, 100])
    expect(targets(w, 'chain')).toEqual([103, 100, 101])
  })
  it('uses a project list in nearest, seeking and swept contact but never ranks through the front blocker', () => {
    const seen = new Set<string>()
    const w = new World({
      distance: 1,
      rules: {
        candidates(q, pool) {
          seen.add(q.purpose)
          return [...pool, ...pool]
        },
        compareTargets: (a, b) => b.id - a.id,
        sweep: (_x, _z, _dx, _dz, e) => e.x / 10 + 0.5,
      },
    })
    const s = skill({
      one: { op: 'HitEvent', start: 0, target: 'nearest' },
      shot: { op: 'SpawnProjectile', start: 0, projectile: 'arrow' },
    })
    s.projectiles = { arrow: { name: '箭', motion: 'homing', lifetime: 5, pierce: 1 } }
    w.cast(compile(s))
    w.step()
    expect(targets(w, 'one')).toEqual([102])
    expect(w.traces.filter((t) => t.kind === 'hit').map((t) => t.target)).toEqual([100, 101])
    expect(seen).toEqual(new Set(['nearest', 'homing', 'projectile']))
  })
  it('lets registered handlers use the same selector and read the current cast list', () => {
    const result: number[][] = []
    const unregister = registerCommand({
      op: 'ReadTargets',
      name: '读取',
      track: '逻辑',
      color: '#fff',
      hint: '读取',
      fields: [],
      signals: [],
      handler: (ctx) =>
        result.push(ids(ctx.selectTargets({ maxTargets: 1 })), ids(ctx.getTargetList('marks'))),
    })
    try {
      const w = new World({ rules: { target: (a) => a.id !== 100 } })
      w.cast(compile(skill({ find, read: { op: 'ReadTargets', start: 1 } })))
      w.step().step()
      expect(result).toEqual([[101], [101, 102]])
    } finally {
      unregister()
    }
  })
})

describe('target lists are local to a cast', () => {
  it('captures actors without contacts, then uses current positions in the original order', () => {
    const w = new World({ inspectCollisions: true })
    const c = w.cast(
      compile(
        skill({
          find,
          use: { ...use, maxTargets: 1 },
          mark: { op: 'PlayCue', on: 'find.each', anchor: 'hit', cue: 'warning' },
          first: { op: 'PlayCue', on: 'use.each', anchor: 'hit', cue: 'spark' },
          rest: { op: 'EmitSignal', on: 'use.rest', signal: 'extra' },
        }),
      ),
    )!
    w.step()
    expect(ids(w.getTargetList(c, 'marks'))).toEqual([100, 101])
    expect(w.traces.find((t) => t.kind === 'targets')).toMatchObject({
      step: 'find',
      note: 'marks',
      targets: [100, 101],
    })
    expect(targets(w, 'mark')).toEqual([100, 101])
    expect(w.inspection?.hitTargets.size).toBe(0)
    expect(w.areas).toHaveLength(1)
    w.enemies[0].x = 6.4
    w.enemies[2].x = w.hero.x
    w.step().step()
    expect(w.effects.find((e) => e.cue === 'spark')?.x).toBe(6.4)
    expect(targets(w, 'first')).toEqual([100])
    expect(targets(w, 'rest')).toEqual([101])
    expect(w.stats).toMatchObject({ hits: 0, damage: 0 })
    expect(c.flagged.has('find.found')).toBe(true)
    expect(c.flagged.has('use.each')).toBe(true)
  })
  it('skips dead, respawned and disallowed entries without acquiring replacements', () => {
    let invalid = false
    const w = new World({ targets: 4, respawn: true, rules: { target: (a) => !invalid || a.id !== 101 } })
    const c = w.cast(
      compile(
        skill({
          find,
          use: { ...use, start: 90 },
          miss: { op: 'EmitSignal', on: 'use.empty', signal: 'gone' },
          hit: { op: 'HitEvent', on: 'use.each' },
        }),
      ),
    )!
    w.step()
    w.enemies[0].hp = 0
    w.enemies[0].deadAt = w.time
    invalid = true
    expect(w.getTargetList(c, 'marks')).toEqual([])
    while (w.time < 90) w.step()
    expect(w.enemies[0].alive).toBe(true)
    expect(w.stats.damage).toBe(0)
    expect(targets(w, 'miss')).toEqual([1])
    expect(w.getTargetList(c, 'marks')).toEqual([])
  })
  it('isolates simultaneous casts and overwrites on a miss, including an absent origin', () => {
    const w = new World({
      players: 2,
      targets: 3,
      rules: { candidates: (q, all) => all.filter((a) => a.id === 99 + q.caster.id) },
    })
    const p = compile(skill({ find, empty: { ...find, start: 1, anchor: 'object', object: 'absent' }, use }))
    const a = w.cast(p)!
    const b = w.cast(p, w.players[1])!
    w.step()
    expect(ids(w.getTargetList(a, 'marks'))).toEqual([100])
    expect(ids(w.getTargetList(b, 'marks'))).toEqual([101])
    w.step().step()
    for (const cast of [a, b]) {
      expect(w.getTargetList(cast, 'marks')).toEqual([])
      expect(cast.flagged.has('empty.empty')).toBe(true)
      expect(cast.flagged.has('use.empty')).toBe(true)
    }
  })
  it('validates signal names, list references and host capabilities, including old plan defaults', () => {
    expect(diagnose(skill({ use }))).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: '/steps/use/list' })]),
    )
    expect(() => compile(skill({ find, wrong: { op: 'HitEvent', on: 'find.hit' } }))).toThrow()
    const plan = makePlan(compile(skill({ find, use })))
    expect(() => loadPlan(plan, ['FindTarget'])).toThrow(/TargetOperation/)
    const w = new World()
    w.cast(loadPlan(plan, ['FindTarget', 'TargetOperation']))
    w.step().step().step()
    expect(w.traces.filter((t) => t.kind === 'targets').map((t) => t.targets)).toEqual([
      [100, 101],
      [100, 101],
    ])
    const legacy = JSON.parse(
      JSON.stringify(
        makePlan(compile(skill({ scan: { op: 'AreaQuery', start: 0, shape: 'circle', radius: 9 } }))),
      ),
    )
    delete legacy.ops[0].sort
    delete legacy.ops[0].side
    delete legacy.ops[0].excludeSelf
    const before = new World()
    before.cast(loadPlan(legacy, ['AreaQuery']))
    before.step()
    expect(targets(before, 'scan')).toEqual([100, 101, 102])
  })
})

describe('target list authoring', () => {
  it('creates a reusable named search, updates unambiguous references, and resolves range ownership', () => {
    const draft = skill({})
    const first = makeStep(draft, 'FindTarget', 0)
    renameTargetList(draft, first, 'back')
    const next = makeStep(draft, 'TargetOperation', 9)
    expect(draft.steps[next].list).toBe('back')
    const downstream = makeStep(draft, 'HitEvent', 10, next + '.each')
    expect(rangeOwner(draft, downstream)).toBe(first)
    renameTargetList(draft, first, 'vanguard')
    expect(draft.steps[next].list).toBe('vanguard')
    const last = makeStep(draft, 'FindTarget', 19)
    expect(draft.steps[last].list).not.toBe('vanguard')
    draft.steps[last].list = 'vanguard'
    renameTargetList(draft, last, 'other')
    expect(draft.steps[next].list).toBe('vanguard')
    expect(diagnose(draft)).toEqual([])
  })
  it('separates selection, release, evasion and real landing contacts in the playable example', () => {
    const demo = skills.find((s) => s.id === 'marked_blades')!
    expect(demo).toBeDefined()
    const w = new World({ ...demo.demo })
    const c = w.cast(compile(demo))!
    w.step()
    expect(ids(w.getTargetList(c, 'marks'))).toEqual([103, 102, 101])
    const map = (step: string) => overlayFor(w, demo, step, new Map(), { ...DEFAULT_DISPLAY, top: true })
    expect(map('find').targets).toEqual([103, 102, 101])
    expect(map('find').hits.size).toBe(0)
    expect(map('release').targets).toBeUndefined()
    w.enemies[3].x = -2
    while (w.time < 16) w.step()
    expect(map('release').targets).toEqual([103, 102, 101])
    expect(w.bullets.map((b) => b.path?.to.x)).toEqual([-2, w.enemies[2].x, w.enemies[1].x])
    expect(w.stats).toMatchObject({ hits: 0, damage: 0, projectiles: 3 })
    w.enemies[3].x = 6
    while (w.time < 39) w.step()
    expect(w.stats).toMatchObject({ hits: 2, damage: 240 })
  })
})

describe('host selection over time', () => {
  it('uses the same project context for target conditions and the command they guard', () => {
    const w = new World({
      rules: {
        candidates: (q, pool) => (q.step?.id === 'strike' || q.step?.id === 'apply' ? [pool[2]] : [pool[0]]),
      },
    })
    const s = skill({
      apply: { op: 'AddBuff', start: 0, buff: 'mark', target: 'nearest' },
      strike: { op: 'HitEvent', start: 1, when: 'target:mark>=1', target: 'nearest' },
    })
    s.buffs = { mark: { kind: 'mark', name: '追猎', duration: 30 } }
    w.cast(compile(s))
    w.step().step()
    expect(targets(w, 'strike')).toEqual([102])
  })
  it('revalidates a stored summon target when the project makes it untargetable', () => {
    let hidden = false
    const w = new World({ rules: { target: (a) => !hidden || a.id !== 100 } })
    w.cast(compile(skill({ ally: { op: 'Summon', start: 0, target: 'nearest', ticks: 6, interval: 2 } })))
    w.step()
    hidden = true
    w.step().step()
    expect(w.traces.find((e) => e.note === 'ally.pulse')?.target).toBe(101)
  })
  it('keeps the active traversal stable when an each callback overwrites the same list', () => {
    const w = new World()
    const c = w.cast(
      compile(
        skill({
          find,
          use,
          refresh: {
            op: 'FindTarget',
            list: 'marks',
            shape: 'circle',
            radius: 12,
            on: 'use.each',
            sort: 'farthest',
            maxTargets: 1,
          },
          record: { op: 'EmitSignal', on: 'use.each', signal: 'go' },
        }),
      ),
    )!
    w.step().step().step()
    expect(targets(w, 'record')).toEqual([100, 101])
    expect(ids(w.getTargetList(c, 'marks'))).toEqual([102])
    expect(w.stats.hits).toBe(0)
  })
  it('keeps saved actors on the originating cast for delayed projectile callbacks during another skill', () => {
    const w = new World()
    const s = skill({
      find,
      shot: { op: 'SpawnProjectile', start: 0, projectile: 'old' },
      use: { op: 'TargetOperation', on: 'shot.expire', list: 'marks' },
      ping: { op: 'EmitSignal', on: 'use.each', signal: 'late' },
    })
    s.projectiles = { old: { name: '霜剑', motion: 'fall', height: 3, lifetime: 8, onInterrupt: 'keep' } }
    s.duration = 2
    const old = w.cast(compile(s))!
    w.step().step().step()
    const other = w.cast(compile(skill({ find: { ...find, sort: 'farthest', maxTargets: 1 } })))!
    while (w.time < 9) w.step()
    expect(targets(w, 'ping')).toEqual([100, 101])
    expect(ids(w.getTargetList(old, 'marks'))).toEqual([100, 101])
    expect(ids(w.getTargetList(other, 'marks'))).toEqual([102])
  })
})
