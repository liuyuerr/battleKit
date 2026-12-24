import { enemyModes, type EnemyMode } from '../apps/playground/enemy-ai'
import { Training } from '../apps/playground/training'
import type { InputKey } from '../packages/runtime'
import { stats } from './load'

// Exercise the same input, targeting, action, trace listener and telegraph path as the HUD.
// Rebuild the arena after warm-up so all modes start with identical actors.
function run(mode: EnemyMode, targets: number) {
  const game = new Training('#id=meteor_rain', () => {})
  game.settings = { targets, distance: 3, targetHp: 1000, defense: 0 }
  game.setEnemyMode(mode)
  const sequence = [
    'meteor_rain',
    'pulse_ring',
    'whirlwind',
    'fireball',
    'poison_mist',
    'lightning_storm',
  ].map((id) => {
    const index = game.book.entries.findIndex((e) => e.skill.id === id)
    if (index < 0) throw new Error('Missing skill ' + id)
    return index
  })
  const movement = [
    { x: 1, z: 0 },
    { x: 0, z: 1 },
    { x: -1, z: 0 },
    { x: 0, z: -1 },
  ]
  const tap = new Set<InputKey>(['attack']),
    idle = new Set<InputKey>()
  const attack: InputKey[] = ['attack'],
    none: InputKey[] = []
  let warnings = 0
  function tick(i: number) {
    const fire = i % 120 === 0
    if (fire) game.pick(sequence[(i / 120) % sequence.length])
    game.tick(movement[Math.floor(i / 60) % 4], fire ? attack : none, fire ? tap : idle)
    warnings += game.warnings?.length ?? 0
  }
  game.reset()
  for (let i = 0; i < 720; i++) tick(i)
  game.reset()
  warnings = 0
  let attacks = 0,
    spells = 0,
    dodges = 0,
    taken = 0
  game.world.onTrace((t) => {
    if (t.kind === 'cast' && t.caster !== game.world.hero.id) {
      if (t.skill === 'sparring_step') dodges++
      else if (t.skill === 'sparring_bolt') spells++
      else attacks++
    }
    if (t.kind === 'damage' && t.target === game.world.hero.id) taken += t.amount
  })
  const times = []
  for (let i = 0; i < 3600; i++) {
    const start = performance.now()
    tick(i)
    times.push(performance.now() - start)
  }
  if (
    game.world.stats.warnings ||
    (mode === 'off' ? warnings || taken : !warnings || !attacks) ||
    (mode === 'hard' ? !spells || !dodges : spells || dodges)
  )
    throw Error(
      'Invalid AI sample ' + JSON.stringify({ mode, targets, warnings, attacks, spells, dodges, taken }),
    )
  return {
    mode,
    targets,
    ticks: times.length,
    ...stats(times),
    attacks,
    spells,
    dodges,
    taken,
    dealt: game.score.damage,
  }
}
export function measureOpponents() {
  return [1, 5, 50].flatMap((n) => enemyModes.map(({ id }) => run(id, n)))
}
