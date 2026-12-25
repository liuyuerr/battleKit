# 目标列表与排序

技能作者指定要找谁、优先级和何时使用结果。战斗项目提供场上的对象、可选条件和排序规则。独立时间轴只分发命令和信号，项目可以保留自己的阵营、仇恨、空间查询和生命系统。

## 先试一遍锁敌剑雨

打开编辑器，选「锁敌剑雨」→「锁定后排」。点击「定位」再按 T，可以看见 XZ 范围和选中顺序。红圈内的数字是训练目标编号，下方的青色数字是这次选取的顺序。右侧的 #100 对应敌 1。当前帧还没执行时面板会提示等待，紫色虚线只供定位。

| 世界帧 | 事件 | 可复核的结果 |
| --- | --- | --- |
| 0 | `FindTarget` 在 6.6 米内选取最远的三人，写入 `marks` | 默认四人站位取得 #103、#102、#101，接触 0 次，伤害 0 |
| 16 | `TargetOperation` 遍历 `marks`，每人发一把剑 | 读取此时的位置，目标在出剑前移动会改变落点。出剑后允许移动和接招 |
| 39 | 三把剑落地，逐次执行 `drop.hit` 对应的 `HitEvent` | 默认 3 次接触，共扣 360。如果目标躲开，命中以落地处的实际碰撞为准 |

把排序换成「距离从近到远」，最多目标改为 2，再把「逐人落剑」的「取前几名」改为 1。此时 #100、#101 入选，只有 #100 触发 `each`。#101 走 `rest`，本例没有为它配置效果。默认场地最后命中一次，伤害 120。将敌人距离拉到 9 米可检查空列表。

**核对日志时分三步。** 上例 F16 的 `release` 仍列出 `targets: [100, 101]` 和 `amount: 2`。`TargetOperation.maxTargets` 决定几人走 `each`，日志保留读取时的全部有效目标。接着筛选 `kind: "spawn"`、`step: "drop"`，累加 `amount` 得到实际落剑数 1。最后看 `hit` 和 `damage`，确认哪一人真的被打中。一次发射可以生成多枚弹体，`projectiles` 是整场的累计发射数。

## 选择动作

| 需要 | 使用方法 |
| --- | --- |
| 找人并立即加标记 | 用 `FindTarget` 的 `each` 触发 `PlayCue` 或 `AddBuff`。只作用于第一人就监听 `found` |
| 延迟逐人施放、分主次效果 | 另设 `TargetOperation` 读取同名 `list`。前 `maxTargets` 人逐个发 `each`，其余逐个发 `rest`。找不到人发一次 `empty` |
| 逐个闪身刻印 | 百影归鞘令 `TargetOperation.consumeTargets=true`。派发回调前从名单取走前 `maxTargets` 名有效目标，嵌套或再次读取都跳过已取者。默认关闭，日志仍显示本次读取时的完整名单 |
| 固定预警位置，目标走开也不变 | 用 `CapturePoint` 记录世界位置。目标列表只保存角色身份 |
| 直接判断命中 | `AreaQuery` 查一次，`HitWindow` 按帧查并记录重复命中间隔。`Chain` 每跳排除已访问者，按新原点重选 |
| 选完后继续查找 | 再执行一次 `FindTarget`，同名结果覆盖。需要同时保留前后两批就使用两个列表名 |

`FindTarget` 先写入结果，再对首位发一次 `found`，随后按顺序逐个发 `each`。无结果或找不到原点时覆盖为空并发一次 `empty`。两个命令的单人信号都带目标和位置，可以使用 `target: "hit"` 或 `anchor: "hit"`。这里的 `hit` 是已有的事件对象引用，查找和遍历本身不会发出碰撞信号，也不会扣血。不要同时在 `found` 和 `each` 上给第一人重复结算。`start` 在执行前触发，要读刚写好的结果应监听 `found` 或使用稍后的定时步骤。

每次施放的列表彼此独立。晚到的弹体仍使用原施放的列表。读取会跳过死亡、死亡后重生、阵营失效或规则禁止的角色，保持原顺序，不重查距离、不自动补位。分组按读取时的有效名单计算，遍历中同名列表被重写不会替换当前批次。需要跟随位置就传递角色，需要固定位置就记录坐标。同帧读写用 `order` 指定先后。

## 配置和接入

`side` 默认 `enemy`。`ally` 包含自己，`all` 覆盖两个阵营，`excludeSelf` 可以排除施法者。默认 `sort` 为 `nearest`，也支持 `farthest`、`lowestHp`、`highestHp`、`lowestHpRatio`、`highestHpRatio` 和 `source`。前六种同值按角色 ID 升序，`source` 保留候选顺序。`FindTarget`、`AreaQuery`、`HitWindow` 在范围和重复命中检查后才截取人数。`Chain` 每跳只取一人。范围按 XZ 形状与角色半径相交判断，排序使用中心距离。

```ts
const rules: BattleRules = {
  candidates(q, defaults) {
    if (q.purpose === 'find') return defaults.filter(a => visible.has(a.id))
  },
  target(actor, q) {
    return actor.alive && !hidden.has(actor.id)
  },
  compareTargets(a, b, q) {
    if (q.targetRule === 'boss_first') return Number(b.id === bossId) - Number(a.id === bossId) || undefined
  },
}
const world = new World({ rules, targets: 4 })
const nearby = world.selectTargets({ origin: world.hero, range: 6, maxTargets: 2 })
const cast = world.cast(program)
world.step()
if (cast) console.log(world.getTargetList(cast, 'marks').map(a => a.id))
```

`visible`、`hidden`、`bossId` 和 `program` 由项目提供。从源码开始时先执行 `npm ci` 和 `npm run build`。在已构建的工程或 Runtime 包根目录运行 `node examples/targeting.mjs` 查看[完整示例](../examples/targeting.mjs)。自定义命令的同步处理函数也能调用 `ctx.selectTargets(options)` 和 `ctx.getTargetList(list)`，自动关联当前施法者。`world.getActor(id)` 按 ID 取场内角色。

- `rules.candidates(query, defaults)` 可以接空间索引或已锁定的队伍。返回 `undefined` 走默认阵营池，返回 `[]` 明确无人。返回值使用本场 `Actor` 引用，去重并保留首次顺序。结果不会改写项目数组。不同游戏的非角色目标或跨招锁定可由项目自己管理。
- `rules.target(actor, query)` 可拒绝隐身、不可选或项目限定的目标。复用列表时只重新检查有效性，项目要动态取消资格应放在这里。以前仅接收一个参数的过滤器仍然可用。
- `rules.compareTargets(a, b, query)` 负数表示 a 优先，返回 `undefined` 使用作者指定排序，返回 0 时按 ID 决胜。`targetRule` 是可选的项目键，例如 `boss_first`，网页默认不解释自定义键。不要在比较器中随机抽签。需要随机优先级时由项目生成一份有序候选，并选 `source`。
- `query.purpose` 区分 `select`、`find`、`list`、`area`、`chain`、`nearest`、`entity`、`incoming`、`homing` 和 `projectile`。可读施法者、原点、配置，必要时取得 `cast` 和 `step`。投射物物理接触按时间和 ID 计算，优先级只影响选人，不会绕过更早的阻挡。默认单目标追踪只扫描一次，不会每帧排序整个数组。
- 只接 `Timeline` 时，在项目里实现所用命令并在 `loadPlan` 声明能力。名单按施放保存，建议保存带生命周期的实体句柄。读取时带上当前目标，调用 `this.raise(cast, step.id + '.each', { target, point })`。项目可以使用完全不同的属性或碰撞实现。

作者稿见[锁敌剑雨 JSON](../content/skills/marked_blades.json)。源码目录中执行 `npm run -s battle -- simulate marked_blades --trace --json`，对照 `kind: "targets"` 的 `targets` 数组及实际 `hit`、`damage` 序列。`verify` 可直接校验数组内容和顺序。
