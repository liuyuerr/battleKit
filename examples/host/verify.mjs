import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, createBattle, markedDash, registerMark, skills } from './load.mjs'
const base = skills.find((s) => s.id === 'ember_dash')

function run(program, options = {}) {
  const w = createBattle(options)
  const second = w.enemies[1]
  const { x, z } = second
  assert.ok(w.cast(program))
  while (w.pending && w.time < 240) {
    w.step()
    if (options.anchored !== false) {
      assert.deepEqual([second.x, second.z, second.vx, second.vz], [x, z, 0, 0], '帧 ' + w.time)
    }
  }
  assert.equal(w.pending, false)
  return w
}

for (const force of [1.25, -1.25]) {
  test((force > 0 ? '击退' : '牵引') + '只移动第一目标，伤害与标记逐目标独立', (t) => {
    const marks = []
    t.after(registerMark((e) => marks.push(e)))
    const program = compile(markedDash(base, 4, force))
    const normal = run(program, { anchored: false })
    marks.length = 0
    const w = run(program)
    assert.deepEqual(marks, [
      { targetId: 100, casterId: 1, level: 4, frame: 17 },
      { targetId: 101, casterId: 1, level: 4, frame: 17 },
    ])
    assert.ok((normal.enemies[1].x - 1.2) * force > 0)
    assert.ok((w.enemies[0].x - 1.2) * force > 0)
    assert.equal(w.enemies[0].x, normal.enemies[0].x)
    assert.deepEqual(
      w.traces.filter((e) => e.reason === 'anchored').map((e) => e.target),
      [101],
    )
    assert.deepEqual(
      w.traces.filter((e) => e.note === 'mark.marked').map((e) => e.target),
      [100, 101],
    )
    assert.ok(w.traces.find((e) => e.kind === 'finish').t < 47)
    for (const target of w.enemies) {
      const damage = (world) =>
        world.traces.filter((e) => e.target === target.id && e.kind === 'damage').map((e) => [e.t, e.amount])
      assert.deepEqual(damage(w), damage(normal))
      assert.deepEqual(damage(w), [
        [17, 186],
        [32, 18],
        [47, 18],
        [62, 18],
      ])
      assert.equal(target.hp, 760)
      assert.equal(target.hurtAt, 17)
      assert.equal(target.damagedAt, 62)
    }
  })
}

test('冻结和解冻伤害仍然生效', () => {
  const w = run(compile(skills.find((s) => s.id === 'frost_nova')))
  assert.deepEqual(
    w.traces.filter((e) => e.kind === 'add' && e.buff === 'frozen').map((e) => e.target),
    [100, 101],
  )
  assert.deepEqual(
    w.enemies.map((e) => e.hp),
    [848, 848],
  )
})

test('未造成伤害时不触发标记，致死直击走拒绝分支，两者均无灼烧', (t) => {
  const marks = []
  t.after(registerMark((e) => marks.push(e)))
  const program = compile(markedDash(base))
  const zero = run(program, { attack: 0 })
  const lethal = run(program, { targetHp: 80 })
  assert.equal(zero.stats.hits, 2)
  assert.equal(zero.stats.damage, 0)
  assert.equal(
    zero.traces.some((e) => e.step === 'mark'),
    false,
  )
  assert.equal(lethal.stats.kills, 2)
  assert.deepEqual(
    lethal.traces.filter((e) => e.note === 'mark.blocked').map((e) => e.target),
    [100, 101],
  )
  for (const w of [zero, lethal])
    assert.equal(
      w.traces.some((e) => e.kind === 'add' || e.kind === 'tick'),
      false,
    )
  assert.deepEqual(marks, [])
})

test('等级仅允许 1～5 的整数，卸载后仅原编译产物保留回调', (t) => {
  const marks = []
  const unregister = registerMark((e) => marks.push(e.level))
  t.after(unregister)
  for (const bad of [0, 6, 1.5, '2']) assert.throws(() => compile(markedDash(base, bad)), /level/)
  const defaultDraft = markedDash(base)
  delete defaultDraft.steps.mark.level
  const program = compile(defaultDraft)
  unregister()
  assert.throws(() => compile(defaultDraft), /未知命令/)
  run(program)
  assert.deepEqual(marks, [1, 1])
})
