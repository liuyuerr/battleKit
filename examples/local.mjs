import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'

const base = new URL(
  existsSync(new URL('../runtime/battlekit.mjs', import.meta.url)) ? '../' : '../dist/',
  import.meta.url,
)
const { World, loadProgram } = await import(new URL('runtime/battlekit.mjs', base))
const skill = await loadProgram(await readFile(new URL('data/ember_dash.bytes', base)))
const world = new World({ targets: 3, distance: 4.1, attack: 100, defense: 0, trace: false, visuals: false })
const changes = []
const detach = world.onTrace((e) => {
  if (e.kind === 'damage') changes.push([e.t, e.target, e.amount, e.hp])
})
assert.ok(world.cast(skill))
while (world.pending && world.time < 240) world.step()
detach()
assert.equal(world.pending, false)
assert.equal(world.stats.hits, 1)
assert.equal(world.stats.damage, 240)
assert.equal(world.stats.warnings, 0)
assert.deepEqual(changes, [
  [17, 100, 186, 814],
  [32, 100, 18, 796],
  [47, 100, 18, 778],
  [62, 100, 18, 760],
])
console.table(changes.map(([tick, target, damage, hp]) => ({ tick, target, damage, hp })))
console.log('命中', world.stats.hits, '伤害', world.stats.damage, '剩余生命', world.enemies[0].hp)
