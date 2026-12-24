import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import Ajv from 'ajv'
import { afterEach, describe, expect, it } from 'vitest'
import { makeStep } from '../apps/editor/doc'
import { runCLI } from '../packages/ai-tools/run'
import { CATALOG, isExtension } from '../packages/schema/catalog'
import { skillSchema } from '../packages/schema/json'
import { OPS, type Field, type Skill, type Step } from '../packages/schema/model'
import {
  compile,
  diagnose,
  makePlan,
  Preview,
  registerCommand,
  stripEditorData,
  validate,
  World,
  type CommandDefinition,
  type CommandContext,
} from '../packages/runtime'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()!()
})

function source(steps: Record<string, Step>): Skill {
  return { version: 1, id: 'ext', name: '扩展验证', icon: 'fireball', element: 'fire', duration: 4, steps }
}

function command(extra: Partial<CommandDefinition> = {}): CommandDefinition {
  return {
    op: 'Beacon',
    name: '信标',
    track: '逻辑',
    hint: '发送信号',
    color: '#ee8822',
    fields: [],
    signals: ['ready'],
    handler: (ctx) => ctx.emit('ready'),
    ...extra,
  }
}

function cli(...args: string[]) {
  return JSON.parse(runCLI([...args, '--json']).output)
}

describe('project commands', () => {
  it('binds Summon, keeps its pulses alive after recovery and expires it without rendering', () => {
    const skill = source({
      spirit: { op: 'Summon', start: 0, ticks: 10, interval: 3 },
      hit: { op: 'HitEvent', on: 'spirit.pulse', power: 0.2 },
      end: { op: 'EmitSignal', on: 'spirit.expire', signal: 'done' },
    })
    const p = new Preview(skill, { visuals: false })
    expect(p.program.ops[0]).toMatchObject({
      op: 'Summon',
      offset: 1,
      summonKind: 'wisp',
      target: 'nearest',
      handler: expect.any(Function),
      signals: ['start', 'spawned', 'blocked', 'pulse', 'expire'],
    })
    p.seek(5)
    expect(p.world.hero.cast?.active).toBe(false)
    expect(p.world.pending).toBe(true)
    expect(p.world.entities).toHaveLength(1)
    p.seek(10)
    expect(p.world.entities).toHaveLength(0)
    expect(p.world.pending).toBe(false)
    expect(p.world.stats.damage).toBe(60)
    expect(p.world.traces.filter((e) => e.kind === 'damage').map((e) => e.t)).toEqual([3, 6, 9])
    expect(p.world.traces).toContainEqual(expect.objectContaining({ t: 10, note: 'done' }))
    expect(makePlan(p.program).ops[0]).not.toHaveProperty('handler')
  })

  it('refreshes the editor, schema and already-initialized CLI validators on registration and cleanup', () => {
    const root = realpathSync(tmpdir())
    const dir = mkdtempSync(join(root, 'bk-extension-'))
    cleanups.push(() => {
      if (dirname(dir) === root && basename(dir).startsWith('bk-extension-'))
        rmSync(dir, { recursive: true, force: true })
    })
    const file = join(dir, 'beacon.json')
    const authored = source({
      beacon: { op: 'Beacon', start: 1 },
      reply: { op: 'EmitSignal', on: 'beacon.ready', signal: 'done' },
    })
    writeFileSync(file, JSON.stringify(authored))
    expect(cli('validate', file).ok).toBe(false)
    const calls: number[] = []
    const field: Field = {
      key: 'amplitude',
      title: '振幅',
      type: 'number',
      min: 1,
      max: 5,
      step: 1,
      default: 2,
    }
    const remove = registerCommand<{ amplitude: number }>({
      ...command(),
      fields: [
        field,
        {
          key: 'element',
          title: '属性',
          type: 'choice',
          default: 'ice',
          options: [
            ['ice', '寒冰'],
            ['wind', '风'],
          ],
        },
      ],
      handler({ step, time, cue, emit }) {
        calls.push(time * step.amplitude)
        cue('pulse', 8, step.amplitude)
        emit('ready')
      },
    })
    cleanups.push(remove)
    field.default = 5
    expect(isExtension('Beacon')).toBe(true)
    expect(OPS).toContain('Beacon')
    expect(JSON.stringify(CATALOG.Beacon)).not.toContain('handler')
    expect(cli('commands', 'beacon')).toMatchObject({ extension: true, signals: ['start', 'ready'] })
    expect(cli('schema').definitions.Beacon.properties.amplitude.default).toBe(2)
    expect(cli('schema').definitions.Beacon.properties.element.default).toBe('ice')
    expect(cli('commands', 'beacon').fields[1]).toMatchObject({ key: 'element', default: 'ice' })
    expect(cli('validate', file).ok).toBe(true)
    const draft = source({})
    const id = makeStep(draft, 'Beacon', 0)
    expect(draft.steps[id]).toMatchObject({ op: 'Beacon', start: 0, amplitude: 2, element: 'ice' })
    const program = compile(authored)
    expect(program.ops[0].element).toBe('ice')
    remove()
    expect(isExtension('Beacon')).toBe(false)
    expect(OPS).not.toContain('Beacon')
    expect(skillSchema.definitions.Beacon).toBeUndefined()
    expect(cli('validate', file).ok).toBe(false)
    expect(() => compile(authored)).toThrow(/未知命令/)
    // Already compiled programs retain the original callback after unregistration.
    const world = new World()
    world.cast(program)
    world.step().step()
    expect(calls).toEqual([2])
    expect(world.effects).toContainEqual(expect.objectContaining({ cue: 'pulse', scale: 2 }))
    expect(world.traces).toContainEqual(expect.objectContaining({ note: 'done', t: 1 }))
  })

  it('validates custom choices, booleans, text, bounds, references and export dependencies', () => {
    cleanups.push(
      registerCommand(
        command({
          fields: [
            {
              key: 'modeName',
              type: 'choice',
              title: '模式',
              options: [
                ['burst', '爆发'],
                ['orb', '球'],
              ],
              default: 'orb',
            },
            { key: 'canEcho', type: 'boolean', title: '回响', default: false },
            { key: 'socket', type: 'text', title: '挂点', default: 'A1', pattern: '^[A-Z][0-9]$' },
            { key: 'limit', type: 'number', title: '上限', default: 2, min: 1, max: 3, step: 1 },
            { key: 'markId', type: 'buff', title: '标记', default: '', required: true },
            { key: 'orbId', type: 'projectile', title: '能量球', default: 'orb' },
          ],
        }),
      ),
    )
    const s = source({ node: { op: 'Beacon', start: 0, markId: 'mark' } })
    s.buffs = { mark: { name: '印记', kind: 'mark', duration: 8 } }
    s.projectiles = { orb: { name: '能量球', motion: 'line', lifetime: 23 } }
    const check = new Ajv({ strict: true, strictRequired: false }).compile(skillSchema)
    expect(check(s)).toBe(true)
    expect(stripEditorData(s)).toEqual(s)
    expect(compile(s).ops[0]).toMatchObject({
      socket: 'A1',
      modeName: 'orb',
      limit: 2,
      canEcho: false,
      orbId: 'orb',
    })
    for (const bad of [
      { socket: 'sa' },
      { modeName: 'other' },
      { canEcho: 'yes' },
      { limit: 1.5 },
      { limit: 4 },
      { handler: 'script' },
      { endExclusive: 4 },
    ]) {
      const data = { ...s, steps: { node: { ...s.steps.node, ...bad } } }
      expect(check(data)).toBe(false)
      expect(() => validate(data)).toThrow()
    }
    delete s.steps.node.markId
    expect(() => validate(s)).toThrow(/markId/)
    s.steps.node.markId = 'missing'
    expect(() => validate(s)).toThrow(/缺少状态/)
    s.steps.node.markId = 'mark'
    delete s.projectiles.orb
    expect(() => validate(s)).toThrow(/缺少投射物/)
  })

  it('rejects collisions, invalid defaults, unknown signals and cyclic listeners', () => {
    const before = OPS.slice()
    for (const op of ['Damage', 'HitEvent', 'Summon', 'Buff', 'Projectile', 'constructor', 'a.b', '']) {
      expect(() => registerCommand(command({ op }))).toThrow()
    }
    const f: Field = { key: 'radius', type: 'number', title: '半径', min: 0, default: 1 }
    for (const fields of [
      [f, f],
      [{ ...f, default: -1 }],
      [{ ...f, key: 'handler' }],
      [{ ...f, key: '__proto__' }],
    ]) {
      expect(() => registerCommand(command({ fields }))).toThrow()
    }
    expect(() => registerCommand(command({ signals: ['bad.name'] }))).toThrow()
    expect(OPS).toEqual(before)
    cleanups.push(registerCommand(command()))
    expect(() => validate(source({ a: { op: 'Beacon', on: 'a.ready' } }))).toThrow(/循环/)
    expect(() => validate(source({ a: { op: 'Beacon', on: 'a.unknown' } }))).toThrow(/不存在/)
  })

  it('guards undeclared emissions and disallows reuse of a callback context', () => {
    let old: CommandContext | undefined
    cleanups.push(
      registerCommand(
        command({
          handler(ctx) {
            old = ctx
          },
        }),
      ),
    )
    const s = source({ a: { op: 'Beacon', start: 0 } })
    new Preview(s).step()
    expect(() => old!.emit('ready')).toThrow(/已结束/)
    cleanups.push(
      registerCommand(
        command({
          op: 'Other',
          handler(ctx) {
            ctx.emit('oops')
          },
        }),
      ),
    )
    expect(() => new Preview(source({ a: { op: 'Other', start: 0 } })).step()).toThrow(/未声明/)
  })
})

describe('host hit events', () => {
  it('keeps the legacy Damage document but compiles it to the same command as HitEvent', () => {
    expect(CATALOG.Damage.fields).toBe(CATALOG.HitEvent.fields)
    expect(CATALOG.Damage.signals).toBe(CATALOG.HitEvent.signals)
    expect(CATALOG.Knockback.signals).toEqual(['start', 'applied', 'blocked'])
    const legacy = source({ a: { op: 'Damage', start: 0, target: 'nearest', power: 1.1 } })
    const current = source({ a: { ...legacy.steps.a, op: 'HitEvent' } })
    expect(compile(legacy)).toEqual(compile(current))
    expect(legacy.steps.a.op).toBe('Damage')
    expect(new Preview(current).seek(6).summary()).toEqual(new Preview(legacy).seek(6).summary())
  })

  it.each(['Damage', 'HitEvent'])('applies the complete semantic checks for %s', (op) => {
    expect(diagnose(source({ a: { op, start: 0 } }))[0].level).toBe('warning')
    expect(() => compile(source({ a: { op, start: 0, perUnit: 1 } }))).toThrow(/计数/)
    expect(() => compile(source({ a: { op, start: 0, buff: 'lost' } }))).toThrow(/缺少状态/)
    expect(() => compile(source({ a: { op, on: 'a.applied' } }))).toThrow(/循环/)
    const s = source({ a: { op, start: 0, target: 'nearest', metric: 'stacks', tag: 'dot', perUnit: 0.2 } })
    s.buffs = { active: { name: '印记', kind: 'mark', tag: 'dot', duration: 8 } }
    expect(stripEditorData(s).buffs).toEqual(s.buffs)
  })
})
