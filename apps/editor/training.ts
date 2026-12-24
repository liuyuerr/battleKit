import { rulesForTraining, type Drill } from '../../packages/runtime'

export type TrainingRules = { armor?: boolean; multiplier?: number }
export type DrillSetup = Omit<Drill, 'rules'> & TrainingRules & { tail?: number }

/** UI state and exported traces contain plain values. Only the simulator gets function hooks. */
export function runtimeDrill({ armor = false, multiplier = 1, tail: _tail, ...rest }: DrillSetup): Drill {
  return armor || multiplier !== 1 ? { ...rest, rules: rulesForTraining({ armor, multiplier }) } : rest
}

export function trainingLabel({ armor, multiplier = 1 }: TrainingRules) {
  return [armor && '霸体免控', multiplier !== 1 && '伤害 ' + multiplier + '×'].filter(Boolean).join(' · ')
}
