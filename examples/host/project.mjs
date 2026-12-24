// Project module, usable in a browser or Node. Pass the loaded runtime once at application start.
export function createProject({ World, registerCommand }) {
  // 加载项目时注册一次，先注册再编译。只向游戏传递本次事件的值。
  function registerMark(onMark) {
    return registerCommand({
      op: 'MarkEnemy',
      name: '标记敌人',
      track: '逻辑',
      color: '#70bacc',
      hint: '通知小游戏读取存活目标的标记等级',
      fields: [{ key: 'level', type: 'number', title: '等级', min: 1, max: 5, step: 1, default: 1 }],
      signals: ['marked', 'blocked'],
      handler({ target, caster, step, time, emit }) {
        if (!target?.alive) return emit('blocked')
        onMark({ targetId: target.id, casterId: caster.id, level: step.level, frame: time })
        emit('marked')
      },
    })
  }

  function createBattle({ anchored = true, attack = 100, targetHp = 1000 } = {}) {
    const world = new World({
      targets: 2,
      attack,
      targetHp,
      visuals: false,
      rules: {
        control(kind, target) {
          if (anchored && target === second && (kind === 'push' || kind === 'pull')) {
            return 'anchored'
          }
        },
      },
    })
    // 两个目标对称摆在同一击的扇形范围内。第二个目标按本局对象识别。
    const [first, second] = world.enemies
    Object.assign(first, { x: 1.2, z: 0.2 })
    Object.assign(second, { x: 1.2, z: -0.2 })
    return world
  }

  // 基于已链接的 ember_dash 生成项目作者稿，原稿不变。
  function markedDash(base, level = 3, force = 1.25) {
    return {
      ...base,
      steps: {
        ...base.steps,
        push: { ...base.steps.push, force },
        mark: { op: 'MarkEnemy', on: 'strike.applied', level },
      },
    }
  }

  return { createBattle, markedDash, registerMark }
}
