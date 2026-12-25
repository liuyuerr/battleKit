import { describe, expect, it } from 'vitest'
import { gzipSync } from 'node:zlib'
import { skills } from '../content'
import testCases from '../content/cases/local.json'
import patch from '../content/patches/ember_dash.patch.json'
import burnPatch from '../content/patches/ember_dash-burn.patch.json'
import publicPatch from '../content/patches/ember_dash-public.patch.json'
import {
  World,
  Preview,
  compile,
  validate,
  diagnose,
  stripEditorData,
  loadProgram,
  decodeSkill,
  type Skill,
  type Drill,
  type Step,
} from '../packages/runtime'
import { decodePayload } from '../packages/runtime/codec'
import { runCLI } from '../packages/ai-tools/run'
import { patchSkill, changes } from '../packages/ai-tools/patch'
import { rehearse, trialBuff } from '../apps/editor/rehearse'
import {
  cloneDocument,
  makeStep,
  pasteSteps,
  dependencies,
  rename,
  validateJson,
  restoreLibrary,
} from '../apps/editor/doc'
import { OPS } from '../packages/schema/model'
import { skillSchema } from '../packages/schema/json'
import Ajv from 'ajv'

const check = new Ajv({ strict: true, strictRequired: false }).compile(skillSchema)
const sample = skills[0]
const source = (id: string) => skills.find((s) => s.id === id)!
function fixture(steps: Record<string, Step>, extra: Partial<Skill> = {}): Skill {
  return {
    id: 'fixture',
    name: '演练',
    icon: 'counter',
    element: 'ice',
    steps,
    version: 1,
    duration: 32,
    ...extra,
  }
}
describe('portable v1 skill documents', () => {
  it.each(skills)('$id • cold load, seek, and visual opt-out agree with the authoring source', async (s) => {
    const compact = stripEditorData(s)
    expect(check(s)).toBe(true)
    expect(check(compact)).toBe(true)
    expect(diagnose(s)).toEqual([])
    expect(compact.demo).toBeUndefined()
    const bytes = gzipSync(JSON.stringify(compact))
    expect(await decodeSkill(bytes)).toEqual(compact)
    const normal = new Preview(s).seek(240)
    const game = new Preview(s, { trace: false, visuals: false }, await loadProgram(bytes)).seek(240)
    expect(game.summary()).toEqual(normal.summary())
    expect(game.world.effects).toHaveLength(0)
    expect(game.world.traces).toHaveLength(0)
    if (s.id === 'sanctuary') {
      expect(normal.world.stats).toMatchObject({ damage: 0, healed: 25 })
      expect(normal.world.hero.hp).toBe(normal.world.hero.maxHp)
    } else expect(normal.world.stats.damage).toBeGreaterThan(0)
    expect(normal.world.stats.warnings).toBe(0)
    const expected = structuredClone(normal.world.traces)
    normal.seek(4).seek(240)
    expect(normal.world.traces).toEqual(expected)
    const alternate = new Preview(s)
    for (let i = 0; i < 240; i += 2) alternate.seek(i + 1)
    alternate.seek(240)
    expect(alternate.world.traces).toEqual(expected)
  })
  it('checks byte limits after decompression, handles UTF-8 BOM and rejects invalid data', async () => {
    const json = JSON.stringify(sample)
    expect(await decodeSkill('\ufeff' + json)).toEqual(sample)
    expect(await decodeSkill(new TextEncoder().encode(json).buffer)).toEqual(sample)
    await expect(decodePayload(gzipSync(' '.repeat(4096)), 220)).rejects.toThrow(/解压/)
    await expect(decodePayload(json, 220)).rejects.toThrow(/大小/)
    await expect(decodeSkill(new Uint8Array([0xff, 0xff]))).rejects.toThrow()
    await expect(decodeSkill('{}')).rejects.toThrow(/缺少/)
  })
  it('preserves live conditions and only removes unreferenced definitions and labels', () => {
    const s = fixture(
      {
        disable: { op: 'SetVariable', start: 0, variable: 'count', disabled: true },
        keep: { op: 'PlayCue', start: 2, when: '!var:count' },
        skip: { op: 'Pose', start: 0, endExclusive: 3, disabled: true },
        boost: { op: 'AddBuff', start: 0, buff: 'boost', target: 'self' },
      },
      {
        buffs: {
          boost: { kind: 'power', name: '强化', duration: 4 },
          old: { kind: 'mark', name: '旧标记', duration: 4 },
        },
        projectiles: { old: { motion: 'line', name: '未使用', lifetime: 8 } },
      },
    )
    const stripped = stripEditorData(s)
    expect(stripped.buffs).toEqual({ boost: s.buffs!.boost })
    expect(stripped.projectiles).toBeUndefined()
    expect(stripped.steps.skip).toBeUndefined()
    expect(new Preview(stripped).seek(5).summary()).toEqual(new Preview(s).seek(5).summary())
  })
  it('rejects cycles through event listeners, buff application, and dangling IDs', () => {
    for (const bad of [
      fixture({ a: { op: 'Damage', on: 'a.applied' } }),
      fixture({ a: { op: 'PlayCue', on: 'b.start' }, b: { op: 'PlayCue', on: 'a.start' } }),
      fixture(
        { loop: { op: 'AddBuff', on: 'buff.dot.full', buff: 'dot' } },
        { buffs: { dot: { name: '标记', kind: 'mark', duration: 10 } } },
      ),
    ])
      expect(() => compile(bad)).toThrow(/循环/)
    expect(() => validate(fixture({ dangling: { op: 'Damage', on: 'deleted.hit' } }))).toThrow(/不存在/)
    expect(() => compile(fixture({ bad: { op: 'PlayCue', start: 5, on: 'combat.incoming' } }))).toThrow(
      /执行时机/,
    )
    expect(() => compile(fixture({ old: { op: 'ActionCommand_Qte' as never, start: 1 } }))).toThrow(
      /未知命令/,
    )
  })
  it('does not let a long warning list obscure a missing projectile', () => {
    const warnings: Record<string, Step> = Object.fromEntries(
      Array.from({ length: 70 }, (_, i) => ['damage_' + i, { op: 'Damage', start: 0 }]),
    )
    expect(() =>
      compile(fixture({ ...warnings, broken: { op: 'SpawnProjectile', start: 1, projectile: 'missing' } })),
    ).toThrow(/缺少投射物/)
  })
  it('builds all authorable operations with catalog defaults', () => {
    const doc = fixture({})
    for (const op of OPS) {
      makeStep(doc, op, 0)
      expect(check(doc)).toBe(true)
      validate(doc)
    }
    expect(compile(doc).ops).toHaveLength(OPS.length)
  })
  it('guards frame execution for combinatorial chains', () => {
    const s = fixture({
      query: { op: 'AreaQuery', start: 1, shape: 'circle', radius: 12 },
      hits: { op: 'Damage', on: 'query.hit' },
    })
    const p = new Preview(s, { targets: 20, budget: 3 }).seek(5)
    expect(p.world.stats.warnings).toBe(1)
    expect(p.world.traces.find((t) => t.kind === 'warn')?.note).toMatch(/预算/)
    expect(p.world.stats.damage).toBe(200)
  })
})
describe('stable editing and AI regression workflow', () => {
  it('migrates an edited private 0.2.1 ember dash to the current library without losing its range', () => {
    const old = structuredClone(sample)
    old.steps.cut.radius = 3.4
    old.buffs!.burn = {
      name: '灼烧',
      kind: 'mark',
      duration: 60,
      interval: 15,
      maxStacks: 3,
      refresh: 'refresh',
    }
    old.steps.dot = { op: 'Damage', label: '灼烧伤害', on: 'buff.burn.tick', power: 0.18 }
    old.steps.spark = {
      op: 'PlayCue',
      label: '命中火花',
      on: 'buff.burn.tick',
      cue: 'spark',
      ticks: 13,
      scale: 0.4,
      anchor: 'hit',
      sound: false,
    }
    const defs = { burn: { ...sample.buffs!.burn, dotPower: 0.3 } }
    const migrated = validateJson(JSON.stringify(publicPatch), old, defs)
    expect(migrated.errors).toEqual([])
    expect(migrated.data?.buffs).toEqual(defs)
    expect(migrated.data?.steps.cut.radius).toBe(3.4)
    expect(migrated.data?.steps.dot).toBeUndefined()
    expect(new Preview(migrated.data!, { targets: 1 }).seek(90).world.stats.damage).toBe(276)
    old.steps.dot.power = 0.35
    expect(validateJson(JSON.stringify(publicPatch), old, defs).errors.join()).toContain('原值')
    expect(old.steps.dot.power).toBe(0.35)
  })
  it('upgrades only old burn timings and leaves user-authored damage and range intact', () => {
    const old = structuredClone(sample)
    old.duration = 78
    old.cooldown = 90
    old.steps.back.endExclusive = 50
    old.steps.push.force = 0.32
    old.buffs!.burn = { name: '灼烧', kind: 'mark', duration: 46, interval: 15, maxStacks: 1 }
    old.steps.dot = { op: 'Damage', on: 'buff.burn.tick', power: 0.18 }
    const edit = patchSkill(old, patch)
    const result = patchSkill(edit, burnPatch)
    const legacy = structuredClone(sample)
    legacy.steps.dot = old.steps.dot
    legacy.buffs!.burn = {
      name: '灼烧',
      kind: 'mark',
      duration: 60,
      interval: 15,
      maxStacks: 3,
      refresh: 'refresh',
    }
    expect(result).toEqual(patchSkill(legacy, patch))
    expect(new Preview(result).seek(100).world.stats.damage).toBe(528)
    expect(() => patchSkill(result, burnPatch)).toThrow(/原值/)
    edit.buffs!.burn.interval = 12
    expect(() => patchSkill(edit, burnPatch)).toThrow(/原值/)
    expect(edit.duration).toBe(78)
  })
  it('loads fresh bundled examples and separates legacy user edits', () => {
    const original = skills.slice(0, 3)
    const list = structuredClone(original.slice(0, 2))
    list[1].name = '用户已修改'
    const saved = JSON.stringify({
      list,
      id: list[1].id,
      inherited: [list[0].id],
      builtinIds: original.map((s) => s.id),
    })
    const next = skills.slice(0, 4).map((k) => ({ ...k, name: k.name + ' 新版本' }))
    const book = restoreLibrary(saved, next)
    expect(book.id).toBe(list[1].id + '_copy')
    expect(book.list.map((k) => k.name)).toEqual([...next.map((k) => k.name), '用户已修改'])
  })
  it('applies test/replace as an atomic operation, replaying the final diff independently', () => {
    const before = structuredClone(sample)
    const result = patchSkill(sample, patch)
    const edits = changes(sample, result)
    expect(edits).toHaveLength(2)
    expect(patchSkill(sample, edits)).toEqual(result)
    expect(new Preview(result).seek(100).world.stats).toMatchObject({ hits: 2, damage: 528 })
    expect(patchSkill(result, changes(result, sample))).toEqual(sample)
    expect(() => patchSkill(result, patch)).toThrow(/原值/)
    const resized = structuredClone(sample)
    resized.steps.cut.radius = 3.4
    expect(() => patchSkill(resized, patch)).toThrow(/原值/)
    expect(sample).toEqual(before)
    expect(validateJson(JSON.stringify(patch), before).data).toEqual(result)
    expect(validateJson(JSON.stringify(patch), result).errors.length).toBeGreaterThan(0)
  })
  it('adds a new field, removes a value, updates nested input lists and rejects invalid pointers', () => {
    const s = structuredClone(source('counter'))
    s.demo!.inputs = [{ key: 'dodge', start: 10, endExclusive: 12 }]
    const result = patchSkill(s, [
      { op: 'add', path: '/demo/inputs/-', value: { key: 'attack', start: 0, endExclusive: 1 } },
      { op: 'remove', path: '/demo/inputs/0' },
      { op: 'remove', path: '/description' },
      { op: 'add', path: '/steps/hit/flat', value: 58 },
    ])
    expect(result.demo?.inputs?.map((a) => a.key)).toEqual(['attack'])
    expect(result.steps.hit.flat).toBe(58)
    for (const path of [
      '/steps/constructor/bad',
      '/__proto__/a',
      '/demo/inputs/3',
      '/steps/missing/on',
      '/steps/not_a_step/on',
    ]) {
      expect(() => patchSkill(s, [{ op: 'add', path, value: 1 }])).toThrow()
    }
    expect(() => patchSkill(s, [{ op: 'remove', path: '/steps/missing' }])).toThrow(/不存在/)
  })
  it('renames and duplicates linked chains without modifying the original', () => {
    const named = cloneDocument(sample, (s) => rename(s, 'cut', 'arc_test'))
    expect(named.steps.strike.on).toBe('arc_test.hit')
    expect(sample.steps.strike.on).toBe('cut.hit')
    const group = dependencies(sample, ['cut'])
    const draft = cloneDocument(sample, (s) =>
      pasteSteps(s, Object.fromEntries(group.map((k) => [k, s.steps[k]])), 76),
    )
    expect(draft.duration).toBe(84)
    expect(draft.steps.strike_2.on).toBe('cut_2.hit')
    expect(draft.steps.scorch_2.on).toBe('strike_2.applied')
  })
  it('runs all JSON conformance cases and checks their data independently', () => {
    const result = runCLI(['verify', '--json'])
    expect(result.code).toBe(0)
    expect(JSON.parse(result.output)).toMatchObject({ checked: testCases.length, ok: true, failures: 0 })
    for (const row of testCases) {
      const p = new Preview(source(row.skill), row.options as Drill | undefined).seek(row.frames - 1)
      const w = p.world
      expect({
        ...p.summary(),
        heroHp: w.hero.hp,
        firstHp: w.enemies[0].hp,
        remainingProjectiles: w.activeProjectiles,
        remainingEntities: w.entities.length,
      }).toMatchObject(row.expect)
    }
  })
  it('supports patch and diff in the CLI with no need to overwrite a source', () => {
    const result = runCLI([
      'patch',
      'ember_dash',
      '--patch',
      'content/patches/ember_dash.patch.json',
      '--linked',
      '--json',
    ])
    expect(JSON.parse(result.output)).toEqual(patchSkill(sample, patch))
    const edits = runCLI(['diff', 'counter', '--to', 'ember_dash', '--json', '--linked'])
    expect(patchSkill(source('counter'), JSON.parse(edits.output))).toEqual(sample)
  })
})
describe('local action mechanics', () => {
  it('a training interruption records the requested world tick before contact', () => {
    const world = new Preview(sample, { interruptAt: 17 }).seek(24).world
    expect(world.traces.find((t) => t.kind === 'interrupt')).toMatchObject({ t: 17, frame: 16 })
    expect(world.stats.hits).toBe(0)
  })
  it('preserves the debug volume through hit-stop without rechecking targets', () => {
    const w = new Preview(sample).seek(19).world
    expect(w.areas.map((a) => a.id)).toEqual(['cut'])
    expect(w.stats.hits).toBe(1)
  })
  it('a callback from a projectile transitions on the next tick, never runs a stale frame', () => {
    const s = fixture(
      {
        bolt: { op: 'SpawnProjectile', start: 0, projectile: 'bolt' },
        jump: { op: 'Transition', on: 'bolt.expire', to: 7 },
        stale: { op: 'Damage', start: 1, target: 'nearest' },
        next: { op: 'Damage', start: 7, target: 'nearest', power: 2 },
      },
      { projectiles: { bolt: { name: '测试弹', motion: 'line', lifetime: 1 } } },
    )
    const p = new Preview(s).seek(1)
    expect(p.world.hero.cast?.frame).toBe(7)
    expect(p.world.stats.damage).toBe(200)
  })
  it('buffers an input press through hit-stop and never spends it twice', () => {
    const s = fixture({
      pause: { op: 'HitStop', start: 2, ticks: 3 },
      win: { op: 'InputWindow', start: 3, endExclusive: 7, mode: 'press', bufferTicks: 3 },
      duplicate: { op: 'InputWindow', start: 3, endExclusive: 7, mode: 'press', bufferTicks: 3, order: 2 },
    })
    const p = new Preview(s, { keys: { 3: ['attack'] } }).seek(12)
    const inputs = p.world.traces.filter((t) => t.kind === 'input')
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toMatchObject({ t: 6, frame: 3, step: 'win' })
  })
  it('recognizes a release only after an actual press in this cast', () => {
    const s = fixture({ win: { op: 'InputWindow', start: 1, endExclusive: 8, mode: 'release' } })
    const release = new Preview(s, { keys: { 0: ['attack'], 1: ['attack'] } }).seek(9)
    expect(release.world.traces.find((t) => t.kind === 'input')?.frame).toBe(2)
    expect(new Preview(s).seek(9).world.traces.some((t) => t.kind === 'input')).toBe(false)
  })
  it('does not treat a continuous initial press as two additional taps', () => {
    const s = source('triple_slash')
    const keys: Drill['keys'] = Object.fromEntries(
      Array.from({ length: 80 }, (_, i) => [i, ['attack' as const]]),
    )
    expect(new Preview(s, { autoInput: false, keys }).seek(100).world.stats.damage).toBe(72)
  })
  it('prevents status removal and stack lookups from leaking across skill IDs', () => {
    const buffs = { mark: { name: '印记', kind: 'mark' as const, duration: 120 } }
    const program = compile(
      fixture({ mark: { op: 'AddBuff', buff: 'mark', target: 'self', start: 0 } }, { buffs }),
    )
    const other = compile(
      fixture(
        {
          test: { op: 'EmitSignal', signal: 'bad', start: 0, when: 'self:mark' },
          clean: { op: 'RemoveBuff', buff: 'mark', target: 'self', start: 1 },
        },
        { id: 'other', buffs },
      ),
    )
    const w = new World()
    w.cast(program)
    w.step()
    w.cast(other, w.hero, true)
    w.step()
    w.step()
    expect(w.hero.statuses.length).toBe(1)
    expect(w.traces.some((t) => t.kind === 'signal')).toBe(false)
  })
  it('merges simultaneous visual numbers but preserves damage events', () => {
    const s = fixture({
      a: { op: 'Damage', start: 1, target: 'nearest' },
      b: { op: 'Damage', start: 1, target: 'nearest' },
    })
    const p = new Preview(s).seek(2)
    expect(p.world.effects.filter((e) => e.cue === 'damage')).toHaveLength(1)
    expect(p.world.effects[0].value).toBe(200)
    expect(p.world.traces.filter((e) => e.kind === 'damage')).toHaveLength(2)
    expect(p.world.enemies[0].hp).toBe(800)
  })
  it('keeps damage after the animation reachable and shows the entire active status interval', () => {
    const s = fixture(
      {
        apply: { op: 'AddBuff', start: 1, target: 'nearest', buff: 'ice' },
        pulse: { op: 'Damage', on: 'buff.ice.tick', power: 0.25 },
        shatter: { op: 'Damage', on: 'buff.ice.expire', power: 0.4 },
      },
      {
        duration: 4,
        buffs: { ice: { name: '霜', kind: 'mark', duration: 12, interval: 5, refresh: 'independent' } },
      },
    )
    const study = rehearse(s, {}, compile(s))
    expect(study.length).toBe(14)
    expect(study.tail).toEqual({ worldStart: 4, length: 10 })
    expect(
      study.results.filter((t) => t.track === '生命变化').map((t) => [t.worldFrame, t.start, t.label]),
    ).toEqual([
      [6, 6, '-25'],
      [11, 11, '-25'],
      [13, 13, '-40'],
    ])
    expect(study.results.find((t) => t.track === '状态结果')).toMatchObject({ start: 1, endExclusive: 13 })
    const p = new Preview(s).seek(12)
    expect(p.world.pending).toBe(true)
    p.step()
    expect(p.world.pending).toBe(false)
    expect(p.world.stats.damage).toBe(90)
    expect(p.world.traces.filter((t) => t.kind === 'damage').map((t) => [t.t, t.amount])).toEqual([
      [6, 25],
      [11, 25],
      [13, 40],
    ])
  })
  it('keeps an issued projectile after interruption in the preview world range', () => {
    const s = structuredClone(source('fireball'))
    s.duration = 30
    s.demo!.frame = 20
    s.steps.cast.endExclusive = 30
    const study = rehearse(s, { interruptAt: 21, distance: 5 }, compile(s))
    expect(study.results.find((t) => t.track === '生命变化')?.worldFrame).toBe(44)
    expect(study.length).toBe(105)
  })
  it('handles changed owners and delayed transitions without silently losing the command', () => {
    const skill = fixture({ invalid: { op: 'Transition', start: 0, to: 3, repeat: 2, every: 3 } })
    expect(diagnose(skill).some((v) => v.path === '/steps/invalid/to' && v.level === 'error')).toBe(true)
    const w = new World()
    const pr = compile(sample)
    expect(w.cast(pr, w.enemies[0])).toBeUndefined()
    expect(w.cast(pr, new World().hero)).toBeUndefined()
    expect(w.pending).toBe(false)
  })
  it('indexes exact action frames and computed results, including a miss', () => {
    const study = rehearse(sample, {}, compile(sample))
    expect(study.length).toBe(78)
    expect(study.finishedAt).toBe(40)
    expect(study.tail).toEqual({ worldStart: 40, length: 38 })
    expect(study.results.filter((t) => t.track === '生命变化').map((t) => t.start)).toEqual([17, 30, 45, 60])
    expect(study.results.find((t) => t.track === '状态结果')).toMatchObject({ start: 17, endExclusive: 75 })
    expect(study.frames[18]).toBe(20)
    expect(study.results.filter((t) => t.track === '生命变化').map((t) => t.worldFrame)).toEqual([
      17, 32, 47, 62,
    ])
    const miss = rehearse(sample, { distance: 8 }, compile(sample))
    expect(miss.results).toHaveLength(0)
    expect(miss.tail).toBeUndefined()
    expect(miss.length).toBe(sample.duration)
  })
  it('isolates each target and the editor preview during three legal casts', () => {
    const program = compile(sample)
    const preview = new Preview(sample, {}, program).seek(47)
    const before = preview.summary()
    const trial = trialBuff(sample, {}, program, 'burn')
    expect(trial.truncated).toBe(false)
    expect(trial.casts).toEqual([0, 42, 84])
    const layers = (n: number) =>
      trial.targets
        .get(n)
        ?.filter((t) => t.kind === 'add')
        .map((t) => t.stacks)
    expect(layers(100)).toEqual([1, 2, 3])
    expect(layers(101)).toEqual([1])
    expect(layers(102)).toEqual([1, 2])
    expect(trial.targets.get(100)?.find((e) => e.tick === 107)).toMatchObject({
      kind: 'tick',
      stacks: 3,
      damage: 54,
    })
    expect(preview.summary()).toEqual(before)
    expect(trialBuff(sample, { interruptAt: 3 }, program, 'burn').targets.size).toBe(0)
    const slow = structuredClone(sample)
    slow.cooldown = 60
    const sameTick = trialBuff(slow, {}, compile(slow), 'burn')
    expect(
      sameTick.targets
        .get(100)
        ?.filter((t) => t.tick === 77)
        .map((t) => t.kind),
    ).toEqual(['expire', 'add'])
    expect(
      sameTick.targets
        .get(100)
        ?.filter((t) => t.kind === 'add')
        .map((t) => t.stacks),
    ).toEqual([1, 1, 1])
  })
  it('replays per-cast input windows and records a full stack consumption for every pulse group', () => {
    const heavy = source('heavy_strike')
    const key = Object.keys(heavy.buffs!)[0]
    const trial = trialBuff(heavy, {}, compile(heavy), key)
    expect(
      trial.targets
        .get(1)
        ?.filter((e) => e.kind === 'add')
        .map((t) => t.tick),
    ).toEqual([23, 125, 227])
    expect(trialBuff(heavy, { autoInput: false }, compile(heavy), key).targets.size).toBe(0)
    const mark = source('ignition')
    const repeats = trialBuff(mark, {}, compile(mark), 'ember')
    const events = repeats.targets.get(100)!
    expect(events.filter((e) => e.kind === 'add').map((e) => e.stacks)).toEqual([1, 2, 3, 1, 2, 3, 1, 2, 3])
    expect(events.filter((e) => e.kind === 'remove').map((e) => e.tick)).toEqual([52, 172, 292])
  })
})
