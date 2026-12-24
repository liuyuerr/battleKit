import { skills } from '../content'
import { World, compile, type Skill, type Step } from '../packages/runtime'
const demos = skills.map(compile)
const rotationTicks = 156
const cycle = rotationTicks * demos.length
export type Scenario = { name: string; players: number; targets: number; shots: number; spread?: boolean }
export const scenarios: Scenario[] = [
  { name: '1 × 1', players: 1, targets: 1, shots: 0 },
  { name: '1 × 20', players: 1, targets: 20, shots: 0 },
  { name: '10 × 50', players: 10, targets: 50, shots: 0 },
  ...[100, 500, 1000].map((shots) => ({ name: shots + ' shots × 20', players: 1, targets: 20, shots })),
  { name: '1000 spread × 20', players: 1, targets: 20, shots: 1000, spread: true },
]
function barrage(shots: number, spread = false) {
  const steps: Record<string, Step> = {}
  const projectiles: NonNullable<Skill['projectiles']> = {}
  for (let i = 0; i < shots; i += 64) {
    const id = 'wave_' + i
    const prototype = spread ? 'orb_' + i : 'orb'
    projectiles[prototype] = {
      name: '环绕弹',
      motion: 'orbit',
      lifetime: 1800,
      pierce: 9999,
      orbitRadius: spread ? 1.15 + (i / 64) * 0.32 : 2.8,
      rehit: 18,
      degreesPerSecond: spread ? 123 + (i / 64) * 11 : 180,
      radius: spread ? 0.12 : 0.26,
      appearance: 'orb',
    }
    steps[id] = {
      op: 'SpawnProjectile',
      start: 0,
      projectile: prototype,
      count: Math.min(64, shots - i),
      spread: 360,
    }
    steps['hit_' + i] = { op: 'Damage', on: id + '.hit', power: 0.15 }
  }
  return compile({
    id: 'test_wave',
    name: '环绕测试',
    version: 1,
    duration: 1800,
    icon: 'fireball',
    element: 'fire',
    steps,
    projectiles,
  } satisfies Skill)
}
export function createLoad(caseInfo: Scenario, visuals = false) {
  const { players, targets, shots } = caseInfo
  const opts = { players, targets, distance: shots ? 2.6 : 2.2, visuals, trace: false, targetHp: 1e8 }
  let rotation = 0
  const world = new World(opts)
  const program = shots ? barrage(shots, caseInfo.spread) : undefined
  const keys = ['attack', 'charge', 'dodge'] as const
  function tick() {
    if (program) {
      if (world.time === -1) world.cast(program)
    } else if ((world.time + 1) % rotationTicks === 0) {
      for (let i = 0; i < world.players.length; i++) {
        const player = world.players[i]
        player.x = player.origin.x
        player.z = player.origin.z
        world.cast(demos[(rotation + i) % demos.length], player, true)
      }
      for (const enemy of world.enemies) {
        enemy.x = enemy.origin.x
        enemy.z = enemy.origin.z
        enemy.vx = 0
        enemy.vz = 0
      }
      rotation++
    }
    world.step(keys, (world.time + 1) % rotationTicks === 18)
  }
  return { world, tick }
}
export const fixed = (n: number) => Number(n.toFixed(4))
export function stats(sample: number[]) {
  const times = sample.slice().sort((a, b) => a - b)
  return {
    mean: fixed(times.reduce((a, b) => a + b, 0) / times.length),
    p50: fixed(times[Math.ceil(0.5 * times.length) - 1]),
    p95: fixed(times[Math.ceil(0.95 * times.length) - 1]),
    p99: fixed(times[Math.ceil(0.99 * times.length) - 1]),
    max: fixed(times.at(-1)!),
  }
}
export function runCase(info: Scenario, clock: () => number = () => performance.now()) {
  const warm = createLoad(info),
    { world, tick } = createLoad(info)
  for (let i = 0; i < (info.shots ? 220 : cycle); i++) warm.tick()
  const counts = info.shots ? 1320 : cycle * 2
  const ms = []
  for (let i = 0; i < counts; i++) {
    const begin = clock()
    tick()
    ms.push(clock() - begin)
  }
  if (!world.stats.hits || world.stats.warnings || (info.shots && world.bullets.length !== info.shots))
    throw new Error('压力样本失效 ' + info.name + ' ' + JSON.stringify(world.stats))
  return {
    name: info.name,
    ticks: counts,
    ...stats(ms),
    hits: world.stats.hits,
    damage: world.stats.damage,
    peak: world.stats.peakProjectiles,
    warnings: world.stats.warnings,
  }
}
