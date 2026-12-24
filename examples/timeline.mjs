// Minimal game integration. No World, attributes, browser, or collision engine.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const base = new URL(
  existsSync(new URL('../runtime/timeline.mjs', import.meta.url)) ? '../' : '../dist/',
  import.meta.url,
)
const { Timeline, loadPlan } = await import(new URL('runtime/timeline.mjs', base))
const plans = JSON.parse(readFileSync(new URL('data/plans.json', base), 'utf8'))
const draft = plans.find((p) => p.id === 'ember_dash')
const player = { id: 'player', facing: 1 },
  enemy = { id: 'target', facing: -1 }
const requests = []
// This headless host explicitly opts out of the presentation commands it supports.
const view = {
  Pose() {},
  Move() {},
  PlayCue() {},
  Knockback() {},
  AddBuff() {},
  SceneDim() {},
  CameraShake() {},
  PlaySound() {},
}
class Game extends Timeline {
  stacks() {
    return 0
  }
  target(cast, by, context) {
    return by === 'self' ? cast.actor : context.target
  }
  notice() {}
  span(cast, span) {
    const step = span.step
    if (step.op !== 'HitWindow') return view[step.op](step)
    // A host physics callback may report a contact anywhere in the active window.
    // Here we feed a reproducible contact on the opening frame only.
    if (cast.frame === step.start) this.raise(cast, step.id + '.hit', { target: enemy })
  }
  command(cast, step, context) {
    if (step.op !== 'HitEvent') return view[step.op](step)
    requests.push({
      time: this.time,
      step: step.id,
      target: context.target.id,
      element: step.element,
      power: step.power,
    })
    // Recorder sends no outcome. A game accepting the request would call
    // this.raise(cast,step.id+'.applied',{target:context.target,amount:actualDamage}).
  }
}
const program = loadPlan(draft, [...Object.keys(view), 'HitWindow', 'HitEvent'])
const game = new Game()
const cast = game.createCast(program, player)
for (let i = 0; i < 60 && cast.active; i++) {
  game.beginFrame()
  game.advance(cast)
  game.commit(cast)
}
assert.equal(cast.active, false)
assert.deepEqual(requests, [{ time: 17, step: 'strike', target: 'target', element: 'fire', power: 1.86 }])
assert.equal(cast.flagged.has('strike.applied'), false)
assert.equal(Object.hasOwn(enemy, 'hp'), false)
console.log('独立时间轴只记录命中，目标不需要生命属性。', requests)
