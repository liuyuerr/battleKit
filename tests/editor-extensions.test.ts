import { describe, expect, it } from 'vitest'
import { skills } from '../content'
import { compile, Preview, registerCommand, validate, type Skill } from '../packages/runtime'
import { references } from '../apps/editor/buffs'
import { describeCommand, editorCommands, resourceRefs } from '../apps/editor/commands'
import { comboIds, trialCombo } from '../apps/editor/combo'
import { makeStep, summary, timeline, validateJson } from '../apps/editor/doc'
import { rehearse, trialBuff } from '../apps/editor/rehearse'
import { runtimeDrill, trainingLabel } from '../apps/editor/training'

function copy(id: string) {
  return structuredClone(skills.find((s) => s.id === id)!)
}

function blank(): Skill {
  return {
    version: 1,
    id: 'test',
    name: '编辑器测试',
    icon: 'ember_dash',
    element: 'fire',
    duration: 12,
    steps: {},
  }
}

describe('editor command registry', () => {
  it('creates HitEvent and still opens and simulates legacy Damage', () => {
    expect(editorCommands()).toContain('HitEvent')
    expect(editorCommands('cut.hit')).not.toContain('Damage')
    const s = blank()
    const id = makeStep(s, 'HitEvent', 3)
    expect(s.steps[id]).toEqual({ op: 'HitEvent', start: 3, target: 'nearest' })
    const original = new Preview(s).seek(3).summary().damage
    expect(original).toBeGreaterThan(0)
    s.steps[id].op = 'Damage'
    expect(validateJson(JSON.stringify(s)).errors).toEqual([])
    expect(summary(s.steps[id])).toBe('1×')
    expect(new Preview(s).seek(3).summary().damage).toBe(original)
  })

  it('uses newly registered fields, signals, colors and resource types across editor surfaces', () => {
    const op = 'EDITORPROBEXXXXXXXXXXXXXXXXXXXXX'
    const remove = registerCommand({
      op,
      name: '脉冲测试',
      track: '逻辑',
      color: '#36a8c3',
      hint: '测试命令发出 detect 信号。',
      signals: ['detect'],
      fields: [
        { key: 'kind', title: '方案', type: 'text', default: 'west', required: true },
        { key: 'value', title: '强度', type: 'number', min: 0, max: 5, default: 2.5, step: 0.5 },
        {
          key: 'shape',
          title: '模式',
          type: 'choice',
          options: [
            ['a', '甲'],
            ['b', '乙'],
          ],
          default: 'b',
        },
        { key: 'flag', title: '可生效', type: 'boolean', default: false },
        { key: 'buff', title: '描述', type: 'text', default: 'caption' },
        { key: 'payload', title: '附带状态', type: 'buff', default: '', required: true },
        { key: 'model', title: '投射物', type: 'projectile', default: '', required: true },
        { key: 'extra', title: '备注', type: 'text', default: '' },
      ],
      handler: ({ emit }) => emit('detect'),
    })
    try {
      expect(editorCommands('cut.hit')).toContain(op)
      const s = blank()
      const first = makeStep(s, op, 4),
        second = makeStep(s, op, 8)
      expect(first.length).toBeLessThanOrEqual(48)
      expect(second.length).toBeLessThanOrEqual(48)
      expect(first).not.toBe(second)
      expect(s.steps[first]).toEqual({
        op,
        start: 4,
        kind: 'west',
        value: 2.5,
        shape: 'b',
        flag: false,
        buff: 'caption',
        payload: 'mark',
        model: 'shot',
      })
      expect(references(s, 'caption')).toHaveLength(0)
      expect(references(s, 'mark')).toHaveLength(2)
      expect(resourceRefs(s.steps[first], 'projectile')).toEqual([
        { key: 'model', type: 'projectiles', id: 'shot' },
      ])
      const command = describeCommand(op)
      for (const part of [
        '脉冲测试',
        '测试命令发出 detect 信号。',
        'value=0..5',
        '强度',
        '默认 2.5',
        'shape=a|b',
        'start|detect',
      ])
        expect(command).toContain(part)
      expect(timeline(s)[0]).toMatchObject({ label: '脉冲测试', track: '逻辑', color: '#36a8c3' })
      const listener = makeStep(s, 'HitEvent', 0, first + '.detect')
      s.steps[listener].target = 'nearest'
      validate(s)
      const run = rehearse(s, {}, compile(s))
      expect(run.results.find((m) => m.owner === first)).toMatchObject({
        track: '命令信号',
        label: '脉冲测试 · detect',
        locked: true,
        start: 4,
        worldFrame: 4,
      })
      expect(run.results.some((m) => m.owner === listener && m.track === '生命变化')).toBe(true)
    } finally {
      remove()
    }
    expect(editorCommands()).not.toContain(op)
  })

  it('keeps delayed signals and linked reactions after a cast finishes', () => {
    const s = blank()
    const owner = makeStep(s, 'Summon', 1)
    const id = makeStep(s, 'HitEvent', 0, owner + '.pulse')
    expect(s.steps[owner]).toMatchObject({ ticks: 90, interval: 15, target: 'nearest' })
    expect(s.steps[id].on).toBe(owner + '.pulse')
    const run = rehearse(s, {}, compile(s))
    expect(run.incomplete).toBe(false)
    expect(run.tail).toBeDefined()
    const marker = run.results.find((m) => m.owner === owner && m.label.endsWith('pulse'))
    expect(marker?.worldFrame).toBeGreaterThan(s.duration)
    expect(run.results.find((m) => m.owner === id)?.worldFrame).toBe(marker?.worldFrame)
  })
})

describe('local battle training', () => {
  it('keeps defaults untouched and excludes simulation options from skills', () => {
    expect(runtimeDrill({ targets: 1, armor: false, multiplier: 1, tail: 300 })).toEqual({ targets: 1 })
    expect(trainingLabel({})).toBe('')
    const skill = copy('ember_dash'),
      snapshot = JSON.stringify(skill)
    const original = new Preview(skill, { targets: 1 }).seek(100)
    expect(original.summary().damage).toBe(240)
    expect(original.world.traces.some((t) => t.kind === 'knockback')).toBe(true)
    const zero = new Preview(skill, runtimeDrill({ targets: 1, multiplier: 0 })).seek(100)
    expect(zero.summary().damage).toBe(0)
    const drill = { targets: 1, armor: true, multiplier: 2 }
    const run = new Preview(skill, runtimeDrill(drill)).seek(100)
    expect(run.summary().damage).toBe(480)
    expect(run.world.traces.some((t) => t.reason === 'control_immune' && t.kind === 'blocked')).toBe(true)
    expect(
      run.world.traces.filter((t) => t.kind === 'damage' && t.reason === 'tick').map((t) => t.amount),
    ).toEqual([36, 36, 36])
    const timeline = rehearse(skill, drill, compile(skill))
    expect(timeline.results.find((m) => m.owner === 'push')).toMatchObject({
      track: '控制结果',
      worldFrame: 17,
    })
    expect(timeline.results.find((m) => m.owner === 'strike')).toMatchObject({
      track: '生命变化',
      label: '-372',
    })
    const stack = trialBuff(skill, drill, compile(skill), 'burn')
    expect(stack.targets.get(100)?.find((t) => t.kind === 'tick')?.damage).toBe(36)
    expect(JSON.stringify(skill)).toBe(snapshot)
  })

  it('uses armor for crowd controls and the same multiplier for combo runs', () => {
    const frost = copy('frost_nova')
    const immune = rehearse(frost, { armor: true }, compile(frost))
    expect(immune.results.some((m) => m.track === '状态结果')).toBe(false)
    expect(immune.results.filter((m) => m.track === '控制结果')).toHaveLength(1)
    expect(immune.results.find((m) => m.track === '控制结果')?.label).toContain('霸体免控')
    const blocked = trialBuff(frost, { armor: true }, compile(frost), 'frozen')
    expect(blocked.targets.get(100)?.[0]).toMatchObject({ kind: 'blocked', reason: 'control_immune' })
    const sequence = comboIds.map(copy)
    const options = { distance: 4.1, defense: 0, targetHp: 5000 }
    expect(trialCombo(sequence, options).damage).toBe(645)
    const result = trialCombo(sequence, options, { armor: true, multiplier: 2 })
    expect(result.damage).toBe(1290)
    expect(result.events.some((t) => t.reason === 'control_immune')).toBe(true)
  })
})
