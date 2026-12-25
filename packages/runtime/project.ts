/** The trusted integration point for this distribution. Import other project registrations here
 * so the CLI, editor, offline player and full runtime see the same capabilities before compile().
 * Use direct imports, never import the runtime barrel from this file.
 */
import { registerCommand } from './commands'
import type { StepFields } from '../schema/model'
import type { BattleRules } from './rules'

/** Return independent rules if a project needs per-battle state. Caller overrides win. */
export function projectRules(): BattleRules {
  return {}
}

// Built-in example of the same API available to a host. Damage, buffs and other
// reactions are authored separately as listeners of <step>.pulse.
registerCommand<Required<Pick<StepFields, 'summonKind' | 'ticks' | 'interval' | 'offset'>>>({
  op: 'Summon',
  name: '召唤伙伴',
  track: '状态',
  color: '#59c6b3',
  hint: '召唤临时伙伴。按世界帧向目标发出 pulse，技能收招后仍可触发，到期发出 expire。',
  signals: ['spawned', 'blocked', 'pulse', 'expire'],
  fields: [
    {
      key: 'summonKind',
      title: '伙伴类型',
      type: 'choice',
      default: 'wisp',
      options: [
        ['wisp', '灵火'],
        ['totem', '图腾'],
        ['ballista', '连弩台'],
      ],
    },
    {
      key: 'target',
      title: '作用对象',
      type: 'choice',
      default: 'nearest',
      options: [
        ['nearest', '最近敌人'],
        ['hit', '事件目标'],
        ['self', '施法者'],
      ],
    },
    { key: 'ticks', title: '存续时间', type: 'number', default: 90, min: 1, max: 3600, step: 1, unit: '帧' },
    {
      key: 'interval',
      title: '脉冲间隔',
      type: 'number',
      default: 15,
      min: 1,
      max: 3600,
      step: 1,
      unit: '帧',
    },
    { key: 'offset', title: '前向偏移', type: 'number', default: 1, min: -12, max: 12, step: 0.1, unit: 'm' },
  ],
  handler({ step, spawn, emit }) {
    const ok = spawn({
      kind: step.summonKind,
      ticks: step.ticks,
      interval: step.interval,
      offset: step.offset,
    })
    emit(ok ? 'spawned' : 'blocked')
  },
})
