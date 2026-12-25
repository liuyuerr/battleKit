export const LIMITS = {
  x: 7.2,
  z: 3.4,
  projectiles: 2048,
  entities: 128,
  activeEffects: 480,
  trace: 2500,
  maxTargets: 100,
  maxPlayers: 10,
}

export function prune<T>(list: T[], keep: (i: T) => boolean) {
  let count = 0
  for (const item of list) if (keep(item)) list[count++] = item
  list.length = count
}
