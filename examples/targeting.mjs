// One author document, two project policies. Run from the source tree or the runtime archive.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
const runtime = existsSync(new URL('../runtime/battlekit.mjs', import.meta.url))
  ? '../runtime/battlekit.mjs'
  : '../dist/runtime/battlekit.mjs'
const { World, compile,linkProjectiles } = await import(runtime)
const skill = JSON.parse(
  readFileSync(new URL('../content/skills/marked_blades.json', import.meta.url), 'utf8'),
)
const bank=JSON.parse(readFileSync(new URL('../content/projectiles.json',import.meta.url),'utf8'))
const program = compile(linkProjectiles(skill,bank))

function run(rules = {}) {
  const world = new World({ ...skill.demo, rules, visuals: false })
  const cast = world.cast(program)
  world.step()
  const ordered = world.getTargetList(cast, 'marks').map((a) => a.id)
  assert.equal(world.stats.hits, 0)
  while (world.pending && world.time < 120) world.step()
  assert.equal(world.pending, false)
  const hit = world.traces.filter((t) => t.kind === 'hit').map((t) => t.target)
  return { ordered, hit, damage: world.stats.damage }
}

const normal = run()
assert.deepEqual(normal, { ordered: [103, 102, 101], hit: [103, 102, 101], damage: 360 })
const threat = new Map([
  [100, 100],
  [102, 5],
  [103, 1],
])
const hidden = new Set([103])
const custom = run({
  candidates(q, defaults) {
    if (q.purpose === 'find') return defaults.filter((actor) => threat.has(actor.id))
  },
  target(actor) {
    return !hidden.has(actor.id)
  },
  compareTargets(a, b, q) {
    if (q.purpose === 'find') return threat.get(b.id) - threat.get(a.id)
  },
})
assert.deepEqual(custom, { ordered: [100, 102], hit: [100, 102], damage: 240 })
const none = run({ candidates: () => [] })
assert.deepEqual(none, { ordered: [], hit: [], damage: 0 })
console.log('锁敌剑雨', { normal, custom, none })
