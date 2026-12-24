// node examples/host/demo.mjs
import { compile, createBattle, markedDash, registerMark, skills } from './load.mjs'
const base = skills.find((s) => s.id === 'ember_dash')
const levels = new Map()
const unregister = registerMark(({ targetId, level }) => levels.set(targetId, level))
try {
  const program = compile(markedDash(base, 3))
  const world = createBattle()
  const start = world.enemies.map(({ x, z }) => ({ x, z }))
  if (!world.cast(program)) throw new Error('未能施放技能')
  // 接到自己的 60 Hz 游戏循环时每逻辑帧调一次 step，收招后继续推进灼烧。
  while (world.pending && world.time < 240) world.step()
  if (world.pending) throw new Error('演示超过 240 帧')
  console.table(
    world.enemies.map(({ id, x, z, hp }, i) => ({
      目标: id,
      剩余生命: hp,
      标记等级: levels.get(id),
      移动距离: Math.hypot(x - start[i].x, z - start[i].z).toFixed(3),
      逐次扣血: world.traces
        .filter((t) => t.target === id && t.kind === 'damage')
        .map((t) => `第${t.t}帧 -${t.amount}`)
        .join('，'),
    })),
  )
} finally {
  unregister()
}
