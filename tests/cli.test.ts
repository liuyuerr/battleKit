import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterAll, describe, expect, it } from 'vitest'
import { buffLibrary, skills } from '../content'
import { describeCommand } from '../apps/editor/commands'
import { readSource } from '../packages/ai-tools/files'
import { validateJson, prepareSkillImport } from '../apps/editor/doc'
import { runCLI } from '../packages/ai-tools/run'
import { compile, linkProjectiles, diagnose, loadPlan, makePlan, stripEditorData } from '../packages/runtime'
import { skillSchema } from '../packages/schema/json'
import { OPS, type Skill } from '../packages/schema/model'

const folder = mkdtempSync(join(tmpdir(), 'battlekit-cli-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))

function fixture(file: string, data: unknown): string {
  const path = join(folder, file)
  writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data))
  return path
}

function json(args: string[], code = 0) {
  const result = runCLI([...args, '--json'])
  expect(result.code, result.output.slice(0, 300)).toBe(code)
  return JSON.parse(result.output)
}

const sample: Skill = {
  version: 1,
  id: 'pulse_test',
  name: '测试波',
  icon: 'frost_nova',
  element: 'ice',
  description: '本地单元测试',
  duration: 8,
  demo: { targets: 1, distance: 1.7 },
  steps: {
    pulse: { op: 'HitWindow', start: 3, endExclusive: 5, shape: 'circle', radius: 2, label: '圆形范围' },
    strike: { op: 'Damage', on: 'pulse.hit', power: 1.5, flat: 10 },
    hidden: { op: 'PlayCue', start: 7, disabled: true },
  },
}
const input = fixture('示例 技能.json', '\ufeff' + JSON.stringify(sample))
const guide = Array.from(readFileSync('docs/cli.md', 'utf8').matchAll(/```json\s*([\s\S]+?)```/g), (m) =>
  JSON.parse(m[1]),
)

describe('BattleKit author CLI', () => {
  it('shows cue coordinates in plain traces and verifies them without retaining a trace buffer', () => {
    const args = ['simulate', 'meteor_rain', '--distance', '2.4', '--trace']
    const cue = { kind: 'cue', t: 58, step: 'boom', target: 1, x: -2.9, z: 0, cueX: -0.5, cueZ: 0 }
    expect(json(args).trace).toContainEqual(expect.objectContaining(cue))
    expect(runCLI(args).output).toMatch(/cue +boom .*cueX=-0\.5 cueZ=0/)
    const cases = fixture('cue.cases.json', [
      {
        skill: 'meteor_rain',
        frames: 59,
        options: { distance: 2.4 },
        expect: { warnings: 0 },
        events: [cue],
      },
    ])
    expect(json(['verify', cases])).toMatchObject({ checked: 1, failures: 0 })
  })
  it('runs the actual entry point and writes only JSON to stdout', () => {
    const result = execFileSync(
      process.execPath,
      ['--import', 'tsx', 'packages/ai-tools/cli.ts', 'commands', 'Damage', '--json'],
      { encoding: 'utf8' },
    )
    expect(JSON.parse(result)).toMatchObject({ op: 'Damage', signals: expect.arrayContaining(['applied']) })
    expect(runCLI(['help']).output).toContain('simulate')
  })

  it('lists registered skills, command fields and diagnostics from live contracts', () => {
    expect(
      json(['list'])
        .map((s: Skill) => s.id)
        .sort(),
    ).toEqual(skills.map((s) => s.id).sort())
    expect(json(['commands']).map((c: { op: string }) => c.op)).toEqual([...OPS, 'Buff', 'Projectile'])
    expect(json(['commands', 'Buff']).signals).toContain('tick')
    expect(json(['commands', 'addbuff']).op).toBe('AddBuff')
    expect(json(['commands', 'Damage']).fields).toContainEqual(
      expect.objectContaining({ key: 'element', inherit: 'skill.element' }),
    )
    expect(json(['commands', 'Damage']).aliasOf).toBe('HitEvent')
    expect(json(['commands', 'HitEvent'])).toMatchObject({
      name: '命中事件',
      fields: json(['commands', 'Damage']).fields,
    })
    expect(json(['commands', 'Summon'])).toMatchObject({ name: '召唤伙伴', extension: true })
    const checked = json(['validate'])
    expect(checked).toEqual(json(['validate', 'all']))
    expect(checked).toMatchObject({ ok: true, checked: skills.length, errors: 0 })
    expect(checked.files.every((s: { schemaValid: boolean }) => s.schemaValid)).toBe(true)
  })

  it('advertises the timing accepted by the schema in both authoring tools', () => {
    for (const op of OPS) {
      const { properties, required } = skillSchema.definitions[op]
      const timing = properties.endExclusive ? '[start,endExclusive)' : properties.on ? 'start | on' : 'start'
      expect(json(['commands', op]).timing, op).toBe(timing)
      expect(describeCommand(op), op).toContain(' ' + timing + ' ')
      if (!properties.on) {
        expect(describeCommand(op)).not.toContain('start | on')
        expect(required).toContain('start')
      }
    }
    const actions = skillSchema.definitions.Projectile.properties.actions.additionalProperties
    const local = json(['commands', 'Projectile']).actions
    for (const { properties } of actions.properties.steps.additionalProperties.oneOf) {
      const op = properties.op.const
      const timing = properties.endExclusive
        ? '[start,endExclusive)'
        : [properties.start && 'start', properties.on && 'on=' + properties.on.enum.join(',')]
            .filter(Boolean)
            .join(' | ')
      expect(local).toContainEqual(expect.objectContaining({ op, timing }))
    }
    const stage = { op: 'BeginStage', when: 'pulse.hit' }
    const draft = (timing: object) => ({
      ...sample,
      steps: { ...sample.steps, next: { ...stage, ...timing } },
    })
    expect(json(['validate', fixture('stage.json', draft({ start: 6 }))]).ok).toBe(true)
    const bad = json(['validate', fixture('stage-event.json', draft({ on: 'pulse.hit' }))], 1)
    expect(bad.files[0].issues.map((issue: { path: string }) => issue.path)).toContain('/steps/next/on')
  })

  it('publishes the same draft as the runtime schema and supports nested output paths', () => {
    const path = join(folder, 'generated', 'skill.schema.json')
    json(['schema', '--out', path])
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(json(['schema']))
    expect(JSON.parse(readFileSync('docs/skill.schema.json', 'utf8'))).toEqual(skillSchema)
  })

  it('builds a portable timeline plan after linking, strips handlers, and protects the input', () => {
    const file = join(folder, 'plans', 'ember.plan.json')
    const result = json(['plan', 'ember_dash', '--out', file])
    const data = readFileSync(file)
    const plan = JSON.parse(data.toString('utf8'))
    expect(result).toMatchObject({
      id: 'ember_dash',
      format: 1,
      bytes: data.length,
      commands: plan.ops.length,
    })
    expect(plan).toEqual(JSON.parse(JSON.stringify(makePlan(compile(stripEditorData(skills[0]))))))
    expect(plan.buffs.burn.scope).toBe('caster')
    expect(plan).not.toHaveProperty('buffRefs')
    const old = json(['plan', input, '--out', file])
    const legacy = JSON.parse(readFileSync(file, 'utf8'))
    expect(old.commands).toBe(2)
    expect(legacy.ops[1].op).toBe('HitEvent')
    expect(loadPlan(legacy, ['HitWindow', 'HitEvent']).listeners.get('pulse.hit')?.[0]).toMatchObject({
      op: 'HitEvent',
      power: 1.5,
    })
    expect(json(['plan', input, '--out', input], 1).error).toContain('覆盖')
    expect(json(['inspect', input])).toEqual(sample)
  })

  it('keeps a summon alive past the cast until its last pulse and expiry', () => {
    const path = fixture('summon.json', {
      ...sample,
      duration: 2,
      steps: {
        wisp: { op: 'Summon', start: 0, ticks: 10, interval: 3 },
        hit: { op: 'HitEvent', on: 'wisp.pulse', power: 0.25 },
      },
    })
    const out = join(folder, 'summon.plan.json')
    json(['plan', path, '--out', out])
    const plan = JSON.parse(readFileSync(out, 'utf8'))
    expect(plan.ops[0].signals).toContain('pulse')
    expect(plan.ops[0]).not.toHaveProperty('handler')
    expect(json(['simulate', path, '--frames', '4'])).toMatchObject({
      remainingEntities: 1,
      damage: 25,
      finished: false,
    })
    expect(json(['simulate', path])).toMatchObject({
      remainingEntities: 0,
      damage: 75,
      finished: true,
      frames: 11,
    })
  })

  it('collects syntax, duplicate, schema and reference diagnostics in a single batch', () => {
    mkdirSync(join(folder, 'batch', 'sub'), { recursive: true })
    fixture('batch/a.json', sample)
    fixture('batch/sub/copy.json', sample)
    fixture('batch/b.json', '{')
    fixture('batch/c.json', { ...sample, unknown: 5 })
    fixture('batch/d.json', { ...sample, steps: { strike: { op: 'Damage', on: 'missing.hit' } } })
    const report = json(['validate', join(folder, 'batch')], 1)
    expect(report).toMatchObject({ ok: false, checked: 5, errors: 4 })
    expect(report.files[2]).toMatchObject({ schemaValid: false, issues: [{ path: '/unknown' }] })
    expect(report.files[3]).toMatchObject({ schemaValid: true, issues: [{ path: '/steps/strike/on' }] })
    expect(report.files[4].issues[0].path).toBe('/id')
    expect(json(['validate', fixture('warning.json', { ...sample, steps: {} })])).toMatchObject({
      ok: true,
      warnings: 1,
    })
  })

  it('accepts UTF-8 BOM, keeps authoring fields, and renders timeline and trigger text', () => {
    expect(json(['inspect', input])).toEqual(sample)
    expect(json(['inspect', skills[0].id])).toEqual(
      JSON.parse(readFileSync('content/skills/ember_dash.json', 'utf8')),
    )
    expect(json(['inspect', skills[0].id, '--linked'])).toEqual(skills[0])
    const text = runCLI(['inspect', input]).output
    expect(text).toContain('[3,5)')
    expect(text).toContain('@pulse.hit')
  })

  it('lists public definitions, checks the same files as the editor and shows exact consumers', () => {
    const burn = json(['buffs', 'burn'])
    expect(burn).toEqual({
      id: 'burn',
      file: 'content/buffs/burn.json',
      definition: buffLibrary.burn,
      skills: ['detonate', 'ember_dash', 'fireball', 'sun_arrow'],
    })
    expect(json(['buffs'])[0]).toEqual(burn)
    expect(Object.keys(buffLibrary)[0]).toBe('burn')
    expect(json(['validate', 'buffs'])).toMatchObject({ ok: true, checked: Object.keys(buffLibrary).length })
    expect(json(['validate', burn.file]).files[0]).toMatchObject({ id: 'burn', schemaValid: true })
    expect(json(['validate', 'all']).definitions).toContainEqual(expect.objectContaining({ id: 'burn' }))
    expect(json(['buffs', 'missing'], 1).error).toContain('missing')
  })

  it('resolves poison and bleed presets and their actual sample consumers', () => {
    const test = (buff: string) => {
      const path = fixture(buff + '.json', {
        ...sample,
        buffRefs: [buff],
        steps: {
          first: { op: 'AddBuff', start: 0, target: 'nearest', buff },
          next: { op: 'AddBuff', start: 7, target: 'nearest', buff },
        },
      })
      return json(['simulate', path, '--trace'])
        .trace.filter((e: { kind: string }) => e.kind === 'damage')
        .map((e: { t: number; amount: number }) => [e.t, e.amount])
    }
    expect(json(['buffs', 'poison'])).toMatchObject({
      definition: {
        scope: 'caster',
        maxStacks: 5,
        timing: 'perLayer',
        refresh: 'independent',
        element: 'poison',
      },
      skills: ['poison_mist', 'venom_burst', 'venom_edge'],
    })
    expect(json(['buffs', 'bleed'])).toMatchObject({
      definition: { scope: 'target', maxStacks: 8, element: 'physical', refresh: 'refresh' },
      skills: ['heavy_strike', 'night_rush', 'twin_fang', 'venom_edge'],
    })
    expect(test('poison')).toEqual([15, 22, 30, 37, 45, 52, 60, 67, 75, 82].map((t) => [t, 10]))
    expect(test('bleed')).toEqual([30, 60, 90, 120].map((t) => [t, 24]))
  })

  it('keeps references in edits and diffs, and produces self-contained exports', () => {
    const patch = 'content/patches/ember_dash.patch.json'
    const path = join(folder, 'raw-ember.json')
    json(['patch', 'ember_dash', '--patch', patch, '--out', path])
    const raw = json(['inspect', path])
    expect(raw.buffRefs).toEqual(['burn'])
    expect(raw.buffs).toBeUndefined()
    expect(json(['diff', 'ember_dash', '--to', path])).toEqual([
      { op: 'replace', path: '/steps/cut/radius', value: 4.1 },
      { op: 'replace', path: '/steps/strike/power', value: 2.1 },
    ])
    const linked = json(['patch', 'ember_dash', '--patch', patch, '--linked'])
    expect(linked).toEqual(json(['inspect', path, '--linked']))
    expect(linked.buffRefs).toBeUndefined()
    expect(linked.buffs.burn).toEqual(buffLibrary.burn)
    const packed = join(folder, 'wide.bytes')
    json(['export', path, '--out', packed])
    const compact = JSON.parse(gunzipSync(readFileSync(packed)).toString('utf8'))
    expect(compact.buffRefs).toBeUndefined()
    expect(compact.buffs.burn).toEqual(buffLibrary.burn)
    expect(compact.steps.dot).toBeUndefined()
    expect(json(['simulate', packed, '--targets', '3', '--distance', '4.1'])).toMatchObject({
      hits: 2,
      damage: 528,
    })
  })

  it('rejects missing dependencies, duplicate IDs and conflicts with private definitions', () => {
    for (const fields of [
      { buffRefs: ['absent'] },
      { buffRefs: ['burn', 'burn'] },
      { buffRefs: ['burn'], buffs: { burn: { name: '私有状态', kind: 'mark', duration: 8 } } },
    ]) {
      const source = fixture('bad-ref.json', { ...sample, ...fields })
      expect(json(['validate', source], 1).files[0].issues[0].path).toBe('/buffRefs')
      expect(json(['simulate', source], 1).ok).toBe(false)
    }
    const patch = fixture('missing-ref.patch.json', [{ op: 'replace', path: '/buffRefs/0', value: 'absent' }])
    expect(json(['patch', 'fireball', '--patch', patch], 1).error).toContain('absent')
  })

  it('preserves fireball flight, stacks and remaining damage across natural cast boundaries', () => {
    const cmd = [
      'simulate',
      'fireball',
      '--then',
      'ember_dash',
      '--then',
      'detonate',
      '--distance',
      '4.1',
      '--targets',
      '1',
    ]
    const before = json([...cmd, '--frames', '55'])
    expect(before).toMatchObject({ casts: 2, damage: 361, finished: false, uncast: ['detonate'] })
    expect(before.units[1].buffs).toMatchObject([{ id: 'burn', stacks: 2 }])
    const result = json([...cmd, '--trace'])
    expect(result).toMatchObject({
      casts: 3,
      hits: 4,
      damage: 645,
      warnings: 0,
      finished: true,
      uncast: [],
      sequence: [
        { skill: 'fireball', t: 0 },
        { skill: 'ember_dash', t: 37 },
        { skill: 'detonate', t: 78 },
      ],
    })
    expect(result.units[1]).toMatchObject({ hp: 355, buffs: [] })
    expect(result.trace).toContainEqual(
      expect.objectContaining({ t: 86, step: 'strike', kind: 'damage', amount: 140 }),
    )
    expect(result.trace).toContainEqual(
      expect.objectContaining({ t: 86, step: 'settle', kind: 'damage', amount: 72 }),
    )
    expect(json([...cmd, '--frames', '180'])).toMatchObject({ damage: 645, finished: true })
  })

  it('changes only the newly added layer when an author edits AddBuff.factor', () => {
    const patch = fixture('hotter.patch.json', [
      { op: 'test', path: '/steps/scorch/buff', value: 'burn' },
      { op: 'add', path: '/steps/scorch/factor', value: 1.5 },
    ])
    const hotter = join(folder, 'hotter.json')
    json(['patch', 'ember_dash', '--patch', patch, '--out', hotter])
    expect(json(['simulate', hotter]).damage).toBe(267)
    const combo = json([
      'simulate',
      'fireball',
      '--then',
      hotter,
      '--then',
      'detonate',
      '--targets',
      '1',
      '--trace',
    ])
    expect(combo.damage).toBe(681)
    expect(combo.trace).toContainEqual(expect.objectContaining({ t: 53, step: 'dot', amount: 18 }))
    expect(combo.trace).toContainEqual(expect.objectContaining({ t: 68, step: 'dot', amount: 45 }))
    expect(combo.trace).toContainEqual(
      expect.objectContaining({ t: 86, kind: 'damage', step: 'settle', amount: 90 }),
    )
  })

  it('rejects conflicting snapshots before mixing casts, allowing equivalent explicit defaults', () => {
    const snapshot = json(['inspect', 'fireball', '--linked'])
    snapshot.buffs.burn.timing = 'shared'
    const cmd = ['simulate', fixture('same.json', snapshot), '--then', 'ember_dash']
    expect(json(cmd).casts).toBe(2)
    snapshot.buffs.burn.dotPower = 0.3
    const conflict = fixture('drift.json', snapshot)
    expect(json(['simulate', conflict, '--then', 'ember_dash'], 1).error).toContain('burn')
  })

  it('runs exactly N world frames and reports local hit, damage and miss paths', () => {
    const args = ['simulate', input, '--attack', '120', '--defense', '100']
    expect(json([...args, '--frames', '3'])).toMatchObject({ frames: 3, finished: false, hits: 0, damage: 0 })
    const hit = json([...args, '--frames', '4', '--trace'])
    expect(hit).toMatchObject({
      frames: 4,
      hits: 1,
      damage: 95,
      traceDropped: 0,
      options: { targets: 1, distance: 1.7 },
    })
    expect(hit.trace).toContainEqual(
      expect.objectContaining({ t: 3, step: 'strike', target: 100, amount: 95, hp: 905 }),
    )
    const miss = json([...args, '--targets', '2', '--distance', '8'])
    expect(miss).toMatchObject({ finished: true, hits: 0, damage: 0, options: { targets: 2, distance: 8 } })
    expect(miss).not.toHaveProperty('trace')
  })

  it('drains post-cast status ticks by default and preserves the incoming hit without auto-input', () => {
    const dot = fixture('after.json', {
      ...sample,
      duration: 2,
      buffs: { burn: { name: '持续伤害', kind: 'mark', duration: 7, interval: 3 } },
      steps: {
        start: { op: 'AddBuff', buff: 'burn', target: 'nearest', start: 0 },
        tick: { op: 'Damage', power: 0.2, on: 'buff.burn.tick' },
      },
    })
    expect(json(['simulate', dot])).toMatchObject({ damage: 40, finished: true, frames: 8 })
    expect(json(['simulate', 'counter']).blocked).toBeGreaterThan(0)
    expect(json(['simulate', 'counter', '--no-input'])).toMatchObject({
      blocked: 1,
      damage: 248,
      options: { autoInput: false },
    })
    expect(json(['simulate', 'counter', '--incoming', '0'])).toMatchObject({ damage: 248, blocked: 1 })
    const missed = json(['simulate', 'counter', '--incoming', '30'])
    expect(missed.units[0].hp).toBeLessThan(1000)
    expect(missed).toMatchObject({ damage: 0, blocked: 0, options: { incomingAt: 30 } })
    const quiet = json(['simulate', 'counter', '--incoming=-1'])
    expect(quiet).toMatchObject({ damage: 0, blocked: 0 })
    expect(quiet.units[0].hp).toBe(1000)
    expect(json(['simulate', 'counter', '--incoming', '-1'])).toEqual(quiet)
  })

  it('checks the documented JSON example, including cue timing and all drill outcomes', () => {
    const example = guide.find((doc) => doc.id === 'frost_echo')
    const cmd = ['simulate', fixture('guide.json', example)]
    const full = json([...cmd, '--trace'])
    expect(full).toMatchObject({ hits: 1, damage: 170, finished: true })
    expect(full.trace).toContainEqual(expect.objectContaining({ t: 12, kind: 'cue', step: 'ring' }))
    expect(
      full.trace
        .filter((e: { kind: string }) => e.kind === 'damage')
        .map((e: { t: number; amount: number }) => [e.t, e.amount]),
    ).toEqual([
      [12, 120],
      [27, 25],
      [42, 25],
    ])
    expect(json([...cmd, '--frames', '13'])).toMatchObject({ damage: 120, finished: false })
    expect(json([...cmd, '--distance', '8'])).toMatchObject({ hits: 0, damage: 0 })
    expect(json([...cmd, '--targets', '3'])).toMatchObject({ hits: 2, damage: 340 })
    expect(json([...cmd, '--attack', '100', '--defense', '100']).damage).toBe(86)
  })

  it('replays both guide patches against their documented source and checks the verification cases', () => {
    const storm = guide.find((doc) => doc[0]?.value === 'lightning_storm')
    const patch = fixture('storm.patch.json', storm)
    const out = join(folder, 'storm.json')
    const args = ['patch', 'lightning_storm', '--patch', patch, '--out', out]
    expect(json(args, 1).error).toContain('父级不存在')
    expect(json([...args, '--linked']).changes).toEqual(
      storm.filter((edit: { op: string }) => edit.op !== 'test'),
    )
    expect(json(['simulate', out])).toMatchObject({ hits: 6, damage: 276, finished: true, warnings: 0 })
    expect(json(['simulate', 'lightning_storm'])).toMatchObject({ hits: 12, damage: 552 })
    const ember = guide.find((doc) => doc[0]?.value === 'ember_dash')
    expect(ember).toEqual(JSON.parse(readFileSync('content/patches/ember_dash.patch.json', 'utf8')))
    const cases = guide.find((doc) => doc[0]?.id === 'two_stages')
    expect(json(['verify', fixture('authoring.cases.json', cases)])).toMatchObject({
      checked: 6,
      failures: 0,
    })
  })

  it('distinguishes the end of active effects from a later scripted incoming attack', () => {
    const args = ['simulate', 'counter', '--incoming', '120']
    const automatic = json(args)
    expect(automatic).toMatchObject({ finished: true, frames: 51 })
    expect(automatic.units[0].hp).toBe(1000)
    const extended = json([...args, '--frames', '121'])
    expect(extended.damage).toBe(0)
    expect(extended.units[0].hp).toBe(915)
  })

  it('marks trace eviction without losing totals during sustained multi-target hits', () => {
    const path = fixture('many.json', {
      ...sample,
      duration: 64,
      steps: {
        area: {
          op: 'AreaQuery',
          shape: 'circle',
          radius: 30,
          maxTargets: 50,
          start: 0,
          repeat: 64,
          every: 1,
        },
        hit: { op: 'Damage', power: 0, flat: 1, on: 'area.hit' },
      },
    })
    const result = json(['simulate', path, '--trace', '--targets', '50'])
    expect(result).toMatchObject({ hits: 3200, damage: 3200, finished: true })
    expect(result.traceDropped).toBeGreaterThan(0)
    expect(result.trace[0].seq).toBe(result.traceDropped + 1)
  })

  it('exports compact JSON or gzip of the same bytes, leaving the source untouched', () => {
    const original = readFileSync(input)
    const path = join(folder, 'exports', 'test.json')
    const raw = json(['export', input, '--out', path])
    const text = readFileSync(path, 'utf8')
    const skill = JSON.parse(text)
    expect(text).toBe(JSON.stringify(skill))
    expect(raw).toMatchObject({ format: 'json', bytes: Buffer.byteLength(text) })
    expect(skill).not.toHaveProperty('demo')
    expect(skill).not.toHaveProperty('description')
    expect(skill.steps).not.toHaveProperty('hidden')
    expect(skill.steps.pulse).not.toHaveProperty('label')
    expect(json(['simulate', path, '--distance', '1.7', '--targets', '1']).damage).toBe(160)
    for (const ext of ['.bytes', '.gz', '.bin']) {
      const file = path + ext
      const summary = json(['export', input, '--out', file, ...(ext === '.bin' ? ['--bytes'] : [])])
      expect(summary.format).toEqual('gzip+json')
      expect(gunzipSync(readFileSync(file)).toString('utf8')).toEqual(text)
      expect(json(['inspect', file])).toEqual(skill)
      expect(json(['simulate', file, '--distance', '1.7', '--targets', '1']).damage).toBe(160)
    }
    expect(json(['export', input, '--out', input], 1).error).toContain('覆盖')
    expect(readFileSync(input)).toEqual(original)
  })

  it.each([
    ['export', 'counter'],
    ['plan', 'counter'],
    ['plan', '--out', 'ignored.json'],
    ['simulate'],
    ['simulate', input, '--frames', '0'],
    ['simulate', input, '--targets', '1.2'],
    ['simulate', input, '--attack', 'NaN'],
    ['simulate', input, '--distance', '13'],
    ['inspect', input, '--trace'],
    ['validate', 'all', '--unknown'],
    ['commands', 'NotAnOp'],
    ['unknown-command'],
  ])('rejects misuse of %s without silently changing parameters', (...args) => {
    expect(json(args, 2)).toMatchObject({ ok: false, error: expect.any(String) })
  })
})

describe('author schema and linked runtime contract', () => {
  const actions = { out: { name: 'out', duration: 2, steps: {} } }
  const p = (props: object) => ({
    projectiles: { bolt: { name: 'bolt', motion: 'actions', lifetime: 3, radius: 1, ...props } },
  })
  it.each([
    ['valid public reference', { buffRefs: ['burn'] }, true, true],
    ['uniqueItems', { buffRefs: ['burn', 'burn'] }, false, false],
    ['valid action', p({ actions, startAction: 'out' }), true, true],
    ['minProperties', p({ actions: {}, startAction: 'out' }), false, false],
    ['then.actions', p({ startAction: 'out' }), false, false],
    ['then.startAction', p({ actions }), false, false],
    ['else.actions', p({ motion: 'line', actions }), false, false],
    ['else.startAction', p({ motion: 'line', startAction: 'out' }), false, false],
    ['missing initial action id', p({ actions, startAction: 'gone' }), true, false],
    ['semantic frame overflow', { demo: { frame: sample.duration } }, true, false],
  ] as const)('%s', (_title, patch, schemaValid, ok) => {
    const raw = { ...sample, ...patch }
    const text = JSON.stringify(raw)
    const cli = readSource(fixture('schema-parity.json', text))
    expect(cli.schemaValid).toBe(schemaValid)
    expect(!!cli.skill).toBe(ok)
    expect(validateJson(text).errors.length === 0).toBe(ok)
    const importOne = () => prepareSkillImport(text, { list: [], buffLibrary })
    const runtime = () => compile(linkProjectiles(raw, {}, buffLibrary))
    if (ok) {
      expect(importOne().skill.id).toBe(sample.id)
      expect(runtime().id).toBe(sample.id)
    } else {
      expect(importOne).toThrow()
      expect(runtime).toThrow()
    }
    if (!('buffRefs' in raw)) expect(!diagnose(raw).some((i) => i.level === 'error')).toBe(ok)
  })
})

it('diagnoses structural errors before resolving business references', () => {
  const bolt = { name: 'bolt', motion: 'actions', lifetime: 3, radius: 1, startAction: 'out' }
  expect(diagnose({ ...sample, buffRefs: ['burn', 'burn'] })[0].message).toContain('重复')
  for (const [fields, key] of [
    [{ actions: {} }, 'actions'],
    [{}, 'actions'],
    [{ motion: 'line' }, 'startAction'],
  ] as const) {
    const issues = diagnose({ ...sample, projectiles: { p: { ...bolt, ...fields } } })
    expect(issues[0].path).toBe('/projectiles/p/' + key)
  }
})

it('uses the same condition plan and per-level options in CLI verification', () => {
  const source = fixture('gates.json', {
    ...sample,
    steps: {
      cast: { op: 'EmitSignal', signal: 'go', start: 0 },
      hit: { op: 'HitEvent', start: 1, target: 'nearest', when: 'cast.start && !combat.blocked' },
    },
  })
  const plan = join(folder, 'gates.plan.json')
  expect(json(['plan', source, '--out', plan]).format).toBe(2)
  const file = fixture('arena.cases.json', [
    {
      id: 'custom_world',
      skill: 'gates.json',
      frames: 3,
      options: {
        walkSpeed: 0.1,
        knockbackDecay: 0.5,
        respawnTicks: 3,
        respawn: true,
        enemyAttack: 77,
        incomingAt: 2,
        playerRadius: 0.25,
        targetRadius: 0.45,
        bounds: { x: 8, z: 4 },
      },
      expect: { damage: 100, firstHp: 900, heroHp: 923 },
    },
  ])
  expect(json(['verify', file])).toMatchObject({ checked: 1, failures: 0 })
})
