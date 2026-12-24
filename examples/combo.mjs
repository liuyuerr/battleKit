// A standalone player needs only the three compressed skills. Each contains its own burn definition.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

const base = new URL(
  existsSync(new URL('../runtime/battlekit.mjs', import.meta.url)) ? '../' : '../dist/',
  import.meta.url,
)
const { World, loadProgram } = await import(new URL('runtime/battlekit.mjs', base))
const skills = await Promise.all(
  ['fireball', 'ember_dash', 'detonate'].map(async (id) =>
    loadProgram(await readFile(new URL('data/' + id + '.bytes', base))),
  ),
)

const w = new World({ targets: 1, distance: 4.1, visuals: false })
for (const skill of skills) {
  const cast = w.cast(skill)
  assert.ok(cast, '无法接续施放 ' + skill.id)
  // Wait for the action to finish, leaving projectiles and status effects in the same world.
  while (cast.active && w.time < 180) w.step()
  assert.equal(cast.active, false)
}
while (w.time < 180) w.step()
const hits = w.traces.filter((e) => e.kind === 'damage')
assert.deepEqual(
  hits.map((e) => [e.t, e.step, e.amount]),
  [
    [38, 'sear', 157],
    [53, 'dot', 18],
    [54, 'strike', 186],
    [68, 'dot', 36],
    [83, 'dot', 36],
    [86, 'strike', 140],
    [86, 'settle', 72],
  ],
)
assert.deepEqual(
  w.traces.filter((e) => e.kind === 'add').map((e) => e.amount),
  [1, 2],
)
assert.equal(w.traces.find((e) => e.kind === 'settle')?.amount, 72)
assert.equal(w.pending, false)
assert.equal(w.enemies[0].statuses.length, 0)
assert.equal(w.stats.damage, 645)
assert.equal(w.enemies[0].hp, 355)
assert.equal(w.stats.warnings, 0)
console.table(hits.map(({ t, step, amount, hp }) => ({ t, step, amount, hp })))
console.log('火球 → 突斩 → 引爆，共造成', w.stats.damage, '点伤害，灼烧已结清。')
