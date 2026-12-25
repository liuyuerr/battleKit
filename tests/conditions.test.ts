import { describe, it, expect } from 'vitest'
import {
  compile,
  diagnose,
  makePlan,
  loadPlan,
  stripEditorData,
  World,
  type Skill,
} from '../packages/runtime'
import { dependencies, rename, pasteSteps, validateJson } from '../apps/editor/doc'
import { moveMarker } from '../apps/editor/projectileTimeline'
import { references, renameBuff } from '../apps/editor/buffs'
import { buffLibrary, skills } from '../content'
import { extractStage } from '../packages/compiler/stages'

function skill(when: string): Skill {
  return {
    version: 1,
    id: 'combine',
    name: '复合',
    icon: 'fireball',
    duration: 12,
    element: 'fire',
    buffs: { burn: buffLibrary.burn, slow: buffLibrary.slow },
    steps: {
      counter: { op: 'SetVariable', variable: 'n', start: 0, change: 'set', value: 2 },
      mark: { op: 'AddBuff', start: 0, buff: 'burn', target: 'nearest' },
      hit: { op: 'HitEvent', start: 1, target: 'nearest', when },
    },
  }
}
describe('when grammar and portable plans', () => {
  it.each([
    ['var:n==2 || var:n<0 && self:slow', true],
    ['(var:n==2 || var:n<0) && self:slow', false],
    ['target:burn && !target:slow', true],
    ['!(target:burn || !self:slow)', false],
    ['!(!mark.applied || var:n<=-1) && (target:burn>=1 || self:slow)', true],
    ['target:burn && !mark.applied', false],
    ['!target:slow', true],
  ] as const)('%s', (when, pass) => {
    const s = skill(when)
    expect(validateJson(JSON.stringify(s)).errors).toEqual([])
    const p = compile(s)
    const plan = JSON.parse(JSON.stringify(makePlan(p)))
    expect(plan.format).toBe(when === '!target:slow' ? 1 : 2)
    for (const program of [p, loadPlan(plan, ['HitEvent', 'AddBuff'])]) {
      const w = new World({ targets: 1 })
      w.cast(program)
      w.step().step()
      expect(w.stats.damage > 0).toBe(pass)
    }
  })
  it.each([
    '()',
    'var:n&&',
    'mark.applied | target:burn',
    'target:burn self:slow',
    'var:n==2 || !',
    'var:n>=x',
    '(var:n',
    'var:n)',
    'var:n||var:missing',
    'var:n || self:gone',
    'target:burn && fake.hit',
    '('.repeat(20) + 'var:n' + ')'.repeat(20),
  ])('rejects %s at the field', (when) => {
    expect(diagnose(skill(when))).toContainEqual(
      expect.objectContaining({ level: 'error', path: '/steps/hit/when' }),
    )
  })
  it('supports long expressions and rejects excess length', () => {
    const value = Array(24).fill('var:n>=1').join(' && ')
    expect(value.length).toBeGreaterThan(100)
    expect(compile(skill(value)).ops[2].condition).toMatchObject({ kind: 'all' })
    expect(() => compile(skill(value + ' || ' + value + ' || var:n'))).toThrow(/when/)
  })
  it('short circuits an unused target query', () => {
    const s = skill('var:n==2 || target:burn')
    delete s.steps.mark
    let calls = 0
    const w: World = new World({
      targets: 1,
      rules: {
        candidates: () => {
          calls++
          return w.enemies
        },
      },
    })
    w.cast(compile(s))
    w.step().step()
    expect(calls).toBe(1)
  })
  it('keeps referenced disabled signals, counters and condition-only buffs on export', () => {
    const s = skill('!mark.applied && (var:n<1 || target:slow)')
    s.steps.counter.disabled = true
    s.steps.mark.disabled = true
    const out = stripEditorData(s)
    expect(Object.keys(out.steps)).toEqual(['counter', 'mark', 'hit'])
    expect(out.buffs?.slow).toBeDefined()
  })
  it('renames, copies and cascades dependencies inside groups', () => {
    const s = skill('var:n && (!mark.applied || mark.start)')
    rename(s, 'mark', 'coat')
    expect(s.steps.hit.when).toBe('var:n && (!coat.applied || coat.start)')
    const [copy, hit] = pasteSteps(s, { coat: s.steps.coat, hit: s.steps.hit }, 3)
    expect(s.steps[hit].when).toBe('var:n && (!' + copy + '.applied || ' + copy + '.start)')
    expect(dependencies(s, ['coat'])).toEqual(['coat', 'hit'])
  })
  it('rewrites owned buff atoms and signals without touching other names', () => {
    const s = skill('var:n && (!target:slow>=2 || buff.slow.applied) && !self:slow')
    expect(references(s, 'slow').map(([id]) => id)).toEqual(['hit'])
    const out = renameBuff({ list: [s], id: s.id, buffLibrary }, 'slow', 'chill')
    expect(out.list[0].steps.hit.when).toBe(
      'var:n && (!target:chill>=2 || buff.chill.applied) && !self:chill',
    )
  })
  it('protects referenced markers and rewrites every occurrence', () => {
    const s = skill('var:n && (!bolt.ping || bolt.ping)')
    s.projectiles = {
      p: { name: 'p', lifetime: 3, radius: 1, motion: 'line', timeline: { ping: { start: 1 } } },
    }
    s.steps.bolt = { op: 'SpawnProjectile', start: 0, projectile: 'p' }
    expect(() => moveMarker(s, 'p', 'ping')).toThrow(/引用/)
    moveMarker(s, 'p', 'ping', 'beat')
    expect(s.steps.hit.when).toBe('var:n && (!bolt.beat || bolt.beat)')
  })
  it('warns about a dependent condition only when the last counter writer is deleted', () => {
    const s = skill('mark.applied && var:n>=1')
    s.steps.extra = { op: 'SetVariable', variable: 'n', start: 0 }
    s.steps.echo = { op: 'EmitSignal', signal: 'done', on: 'hit.applied' }
    expect(dependencies(s, ['counter'])).toEqual(['counter'])
    expect(dependencies(s, ['counter', 'extra'])).toEqual(['counter', 'extra', 'hit', 'echo'])
  })
  it('rejects comparison values that would become null in a JSON plan', () => {
    const bad = skill('target:burn || var:n>=' + '9'.repeat(350))
    expect(() => compile(bad)).toThrow(/when/)
  })
  it.each(['(follow.accept)', 'one.applied && follow.accept'])(
    'removes continuation-only locks when the next stage checks %s',
    (when) => {
      const s = structuredClone(skills.find((x) => x.id === 'triple_slash')!)
      const standalone = extractStage(s, 'horizontal')
      s.steps.thrust.when = when
      s.steps.cancel_walk.when = '! (follow.accept)'
      expect(extractStage(s, 'horizontal')).toEqual(standalone)
      s.steps.cancel_walk.when = '!follow.accept && one.applied'
      const mixed = extractStage(s, 'horizontal').steps
      expect(mixed.follow).toBeDefined()
      expect(mixed.cancel_walk.when).toBe(s.steps.cancel_walk.when)
    },
  )
  it('retains windows with gameplay use inside a stage', () => {
    const s = skill('var:n && !follow.accept')
    s.steps.begin = { op: 'BeginStage', start: 0 }
    s.steps.follow = { op: 'InputWindow', start: 0, endExclusive: 2 }
    expect(extractStage(s, 'begin').steps.follow).toBeDefined()
  })
})
