// Same skill and placement, different project rules. Run with node examples/integration.mjs.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
const base = new URL(
  existsSync(new URL('../runtime/battlekit.mjs', import.meta.url)) ? '../' : '../dist/',
  import.meta.url,
)
const { World, compile, changeHealth, rulesForTraining } = await import(
  new URL('runtime/battlekit.mjs', base)
)
const skills = JSON.parse(readFileSync(new URL('data/skills.json', base), 'utf8'))
const dash = compile(skills.find((s) => s.id === 'ember_dash'))
function run(program, rules) {
  const world = new World({ targets: 1, distance: 4.1, rules, visuals: false })
  const target = world.enemies[0]
  const start = target.x
  assert.ok(world.cast(program))
  while (world.pending && world.time < 240) world.step()
  assert.equal(world.pending, false)
  return {
    hp: target.hp,
    hit: world.stats.hits,
    damage: world.stats.damage,
    moved: target.x !== start,
    lastReaction: target.hurtAt,
    damageFrames: world.traces.filter((t) => t.kind === 'damage').map((t) => t.t),
  }
}
const log = []
const normal = run(dash, {
  hit(e, local) {
    log.push([e.source, e.stepId, e.time])
    return local(e)
  },
})
const armor = run(dash, rulesForTraining({ armor: true }))
const double = run(dash, { damage: (_from, _to, raw) => raw * 2 })
const recordOnly = run(dash, {
  hit() {
    return { status: 'ignored' }
  },
})
// Custom host owns the actual mutation. Do not also invoke local(e).
const flat = run(dash, {
  hit(e) {
    const amount = -changeHealth(e.target, -10)
    return { status: 'applied', amount }
  },
})
assert.deepEqual(log, [
  ['direct', 'strike', 17],
  ['tick', 'dot', 32],
  ['tick', 'dot', 47],
  ['tick', 'dot', 62],
])
assert.equal(normal.lastReaction, 17)
assert.equal(normal.damage, 240)
assert.equal(normal.moved, true)
assert.equal(armor.damage, 240)
assert.equal(armor.moved, false)
assert.equal(armor.lastReaction, -100)
assert.equal(double.damage, 480)
assert.equal(recordOnly.hit, 1)
assert.equal(recordOnly.hp, 1000)
assert.equal(recordOnly.damage, 0)
assert.equal(flat.damage, 40)
const wisp = run(compile(JSON.parse(readFileSync(new URL('./wisp.json', import.meta.url), 'utf8'))))
assert.deepEqual(wisp.damageFrames, [29, 49, 69, 89])
assert.equal(wisp.damage, 180)
console.table({ normal, armor, double, recordOnly, flat, wisp })
