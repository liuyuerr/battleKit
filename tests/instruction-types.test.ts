import { it, expect, expectTypeOf } from 'vitest'
import { compile, type Instruction, type ProjectileCommand } from '../packages/compiler'

function magnitude(step: Instruction): number {
  if (step.signals) return 0
  if (step.op === 'HitStop') {
    // @ts-expect-error HitStop must never be able to read a damage coefficient
    void step.power
    return step.ticks
  }
  if (step.op === 'HitEvent') {
    // @ts-expect-error Movement fields must not leak into HitEvent
    void step.distance
    return step.power
  }
  return 0
}

it('narrows compiled fields by opcode, including normalized legacy damage', () => {
  const program = compile({
    version: 1,
    id: 'checks',
    icon: 'fireball',
    name: '检查',
    duration: 10,
    element: 'fire',
    steps: {
      stop: { op: 'HitStop', start: 0, ticks: 2 },
      hit: { op: 'Damage', start: 1, power: 3 },
    },
  })
  expect(program.ops.map(magnitude)).toEqual([2, 3])
})

it('keeps projectile commands scoped to the projectile catalog', () => {
  expectTypeOf<ProjectileCommand<'MoveProjectile'>>().not.toHaveProperty('power')
  expectTypeOf<ProjectileCommand<'FindTarget'>>().not.toHaveProperty('shape')
  expectTypeOf<ProjectileCommand<'HitEvent'>>().not.toHaveProperty('edgePower')
  expectTypeOf<ProjectileCommand<'PlayCue'>>().not.toHaveProperty('bindCast')
})
