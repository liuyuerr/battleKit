// A one-frame launcher. This example never imports a skill, editor, renderer or combat service.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
const runtime = existsSync(new URL('../runtime/battlekit.mjs', import.meta.url))
  ? '../runtime/battlekit.mjs'
  : '../dist/runtime/battlekit.mjs'
const { World, compile, linkProjectiles, validateProjectileLibrary } = await import(runtime)
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const { id, definition } = process.argv[2]
  ? read(process.argv[2])
  : {
      id: 'Returning_Sword',
      definition: read(new URL('../content/projectiles.json', import.meta.url)).Returning_Sword,
    }
const bank = { [id]: definition }
validateProjectileLibrary(bank)
const program = compile(
  linkProjectiles(
    {
      version: 1,
      id: 'launch',
      name: '放剑',
      icon: 'fireball',
      duration: 1,
      element: 'wind',
      steps: { fire: { op: 'SpawnProjectile', start: 0, projectile: id } },
    },
    bank,
  ),
)

function run(allowTarget) {
  const world = new World({
    targets: 1,
    distance: 6,
    visuals: false,
    rules: { candidates: () => (allowTarget ? undefined : []) },
  })
  const transitions = []
  world.onTrace((t) => {
    if (t.kind === 'projectileAction') transitions.push(t.action)
  })
  const cast = world.cast(program)
  const start = world.hero.x
  while (world.pending && world.time < definition.lifetime + 2) {
    if (!cast.active) world.walk(-1, 0.5)
    world.step()
  }
  assert.ok(!world.pending && !world.stats.warnings)
  const end = world.traces.at(-1)
  // The standard example must catch the moving owner with and without a target.
  if (id === 'Returning_Sword') {
    assert.deepEqual(transitions, ['launch', 'wait', 'strike', 'recall'])
    assert.equal(world.stats.damage, allowTarget ? 180 : 0)
    assert.equal(world.stats.hits, Number(allowTarget))
    assert.ok(world.hero.x < start)
    assert.equal(end.reason, 'arrive')
    assert.equal(end.x, world.hero.x)
    assert.equal(end.z, world.hero.z)
  }
  return {
    id,
    allowTarget,
    transitions,
    hits: world.stats.hits,
    damage: world.stats.damage,
    end: end?.reason,
  }
}
console.log(run(true))
console.log(run(false))
