import type { Skill } from '../packages/schema/model'

// Multiple hits, repeated pulses and the optional dodge shortcut do not ask for
// a second press of this skill. Disabled windows must disappear in the editor too.
export function hasFollowPress(skill: Skill) {
  return Object.values(skill.steps).some(
    (step) =>
      step.op === 'InputWindow' &&
      !step.disabled &&
      step.mode === 'press' &&
      (step.input ?? 'attack') === 'attack',
  )
}
