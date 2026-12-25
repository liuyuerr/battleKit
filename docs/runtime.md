# BattleKit v1 · 本地战斗语义与接入

[游戏接入指南](integration.md) 汇总两种运行入口。独立时间轴 `runtime/timeline.mjs` 不带战斗、碰撞、渲染和编译器。完整网页参考实现由 `runtime/battlekit.mjs`、`runtime/types` 和 `runtime/skill.schema.json` 组成。完整工程构建后从 `dist` 下取这些文件，运行时压缩包解开后直接取同名目录。核心没有第三方运行依赖，不访问 DOM、网络、文件、定时器或全局随机数。输入数据的读取和画面刷新由宿主控制。

## 最短可运行示例

[本地例子](../examples/local.mjs) 在完整工程和独立运行时包中都可执行。从源码开始时，首次在根目录执行 `npm ci` 和 `npm run build`。在已构建的工程或解压后的 Runtime 根目录运行 `node examples/local.mjs`。它会从磁盘读入压缩版「焰影突斩」，校验、编译、施放，再逐次检查世界帧、扣血和最终生命。

在页面中用模块脚本运行下段，假定 `runtime` 和 `data` 与该页面处于同一级目录。使用本地 HTTP 静态服务器提供这些文件，或由宿主自己取得字节数据。

```js
import { World, loadProgram } from './runtime/battlekit.mjs'

const response = await fetch('./data/ember_dash.bytes')
if (!response.ok) throw new Error(String(response.status))
const program = await loadProgram(await response.arrayBuffer())
const world = new World({ targets: 3, distance: 4.1, attack: 100, defense: 0 })
const stop = world.onTrace(e => {
  if (e.kind === 'damage') console.log(e.t, e.step, e.target, e.amount, e.hp)
})
world.cast(program)
while (world.pending && world.time < 240) world.step()
stop()
console.log(world.stats.damage, world.enemies[0].hp) // 240 760
```

上述循环用于批量验证。在游戏中每 1/60 秒调用一次 `world.step(heldKeys)`，渲染取最新状态。宿主积累实际耗时，必要时在一次绘制前补多次逻辑帧。示例演武场在切到后台时暂停，每次回来只累计最多 100 毫秒，避免长时间失焦后突然执行大量输入。技能数据仅在新载入或改稿时重新编译。相同 `Program` 可用于多次施放，视为只读对象。

## 输出和导入

| 文件或入口 | 用法 |
| --- | --- |
| `content/skills/*.json` | 原始作者稿，含可选描述、标签、封面、公共状态引用和演示输入。用于编辑、验证、版本管理 |
| `data/*.bytes` | 单个 v1 对象精简后以 UTF-8 序列化并 gzip 压缩。文件头为 `1f 8b`，便于按需加载 |
| `content/buffs/*.json` | 独立公共定义，文件名去掉扩展名即 ID。在 `data/buffs.json` 中按 ID 组织 |
| `linkBuffs(author, library)` | 仅需解析公共状态时使用。`buffRefs` 中的 ID 不能重复，也不能与 `buffs` 中的 ID 重名 |
| `linkProjectiles(author, projectiles, buffs)` | 编译前从项目库展开缺少的投射物，再解析 `buffRefs`。同名投射物优先取技能内定义。接入侧可先调用 `validateProjectileLibrary(projectiles)` 校验整库 |
| `data/projectiles.json` | 29 个公共原型，按资源 ID 索引。源文件见 [投射物库](../content/projectiles.json)，打包后的单技能无需加载整库 |
| `data/skills.json` | 53 个精简对象的数组。用 `JSON.parse` 后逐项 `compile`，或 HTTP gzip 传整份。仅从集合读取一个技能时可按 `id` 查找 |
| `decodeSkill(data)` | 异步接收单份 JSON 字符串、ArrayBuffer 或 Uint8Array，自动识别 gzip，返回校验过的对象 |
| `compile(object)` · `loadProgram(data)` | 前者校验对象后编译，后者从字节或字符串异步完成读取、校验、编译 |
| `diagnose(value)` · `validate(value)` | 前者列出含路径的错误和警告，后者遇到错误抛出 `InvalidSkill`。类型正确后仍需校验引用、帧区间与行为 |
| `stripEditorData(skill)` | 返回新对象，移除描述、演示、步骤标签、可安全移除的禁用步骤和未引用资源。保留稳定 ID |
| `new Preview(skill, drill).seek(62)` | 以预设站位和输入推进到世界帧 62，包含该帧。向前跳时补跑，向后跳时重置重演。`summary()` 得到当前统计、生命和状态 |

浏览器和独立解码器对单份输入与解压后的数据分别限制为 2 MiB。gzip 依赖 `DecompressionStream`，宿主也可先自行解压成 JSON。`.bytes` 可以作为普通二进制对象发送。若服务端设置了 HTTP 内容编码并被浏览器自动解压，解码器也接受已解压的数据。批处理 CLI 的解压上限为 16 MiB。使用现代浏览器，完整工程需要 Node.js 22.12 以上。采用 TypeScript 打包器时可在消费工程中以本地包安装 `./runtime`，然后从 `battlekit-runtime` 导入，类型声明对应 `moduleResolution: "Bundler"`。

**分清演示与实际输入。** 运行时精简数据不带 `demo`。直接使用 `World` 时明确传入目标数和站位，并逐帧发送当前按住的键。要复核作者稿录入的连段，使用 `Preview` 配合已展开引用并保留 `demo` 的作者稿，或将演示数据存进独立测试夹具。

## 场地与操控

参考战斗使用 XZ 平面，角色沿 X 轴朝左或朝右，Y 高度用于表现。下面的默认值可在每个 `World` 或 `Preview` 中独立覆盖，`world.options` 返回本场实际配置。角色移动、击退、瞬移和复活都受场地限制。角色半径参与碰撞，空气墙限制角色中心。

| WorldOptions 字段 | 默认值 | 用途 |
| --- | --- | --- |
| `bounds` | `{ x: 7.2, z: 3.4 }` | 以原点为中心的两个半轴长度，单位米 |
| `walkSpeed` | 0.069 | 每帧步行米数，之后应用状态、项目倍率和输入强度 |
| `knockbackDecay` | 0.76 | 每帧保留的速度比例，范围 0～0.9999。初速度为推拉距离乘以一减该比例，填 0 时下一帧走完 |
| `respawnTicks` | 85 | 开启 `respawn` 后从死亡到复活的世界帧数 |
| `playerRadius`、`targetRadius` | 0.32、0.38 | 玩家和敌方的初始碰撞半径，单位米 |
| `enemyAttack` | 85 | 敌方初始攻击力，也用于模拟来袭 |

`players` 可设置 1～10 名同队演练角色。`step(input, incoming, interrupt)` 将同一组按键交给所有玩家角色，后两个开关仅作用于 `hero`，即 `players[0]`。空闲敌人默认面向主角。可按角色调用 `cast`、`walk` 和 `interrupt(actor)`。独立玩家输入由宿主按角色驱动 Timeline。

## 标准命令与项目扩展

| 分工 | 命令 | 约定 |
| --- | --- | --- |
| 动作与位移 | `Pose`、`ActionSpeed`、`Move`、`Teleport`、`FaceTarget` | 动画姿势与位移分开，朝向沿 ±X。正向位移乘面向，纵深使用 Z |
| 目标 | `FindTarget`、`TargetOperation` | [按阵营、范围和优先级保存名单，再逐人执行](targeting.md)。不产生碰撞命中 |
| 判定 | `HitWindow`、`AreaQuery`、`Chain` | 逐帧命中窗口、即时区域查询、逐跳重选的连锁。均发出 `<步骤>.hit` |
| 弹道 | `CapturePoint`、`SpawnProjectile`、`EndProjectile` | [记录位置、指定对象与挂点](projectiles.md)，支持直线、追踪、环绕、抛物线、坠落、往返波环和独立动作。`.hit` 携带目标，`.expire` 携带终点，可再做范围判定 |
| 效果请求 | `HitEvent`、`Heal`、`Knockback` | 项目接收命中、回复和控制请求，决定执行结果 |
| 扩展示例 | `Summon` | 创建临时实体，按世界帧发出 pulse 和 expire，可在收招后继续工作 |
| 状态 | `AddBuff`、`RemoveBuff`、`SettleBuff` | 施加、分层消耗或移除、提前结算 |
| 输入与分支 | `InputWindow`、`Transition`、`SetVariable`、`HitStop`、`AddCancelPoint`、`BeginStage`、`ArmorWindow`、`GuardWindow` | 输入缓存、跳转、单次施放计数、动作停顿、主动取消、连段入口、霸体与格挡区间 |
| 技能表现 | `PlayCue`、`SceneDim`、`CameraShake`、`PlaySound` | 世界坐标特效、背景暗化、镜头反馈和独立短音。参数由编辑器配置，显示和播放由宿主执行 |
| 宿主消息 | `EmitSignal` | 具名消息，可连接 UI、任务或行为树 |

命令字段、范围、默认值和信号收录在 `runtime/commands.json`。完整工程中可运行 `npm run -s battle -- commands AddBuff --json`，替换名称查看其他类型。配置不得嵌入脚本。旧稿的 `Damage` 在编译时归一为 `HitEvent`。通过 `registerCommand` 注册可信瞬时命令，表单、Schema、校验器、CLI、AI 参数表和信号订阅共用其声明。`EmitSignal` 只把消息交给宿主，消息接收失败不会替代伤害或状态执行。当前命令集没有 QTE、UI 交互、行为树专用类型。

### 位置、连线与手动结束

- `Teleport` 默认为相对自身位移。事件里可用 `anchor: "hit"` 贴近目标，回程用 `anchor: "point"`、`point` 和 `distance: 0` 回到起手点。`Knockback` 可指定记录点作为中心，负值向中心牵引。每次从记录点计算的拉力最多覆盖当时的距离。
- `shape: "segment"` 将当前原点与 `endPoint` 指定的记录位置连成一条带宽度的线。`radius` 是半宽，两端为半圆，端点重合时退化成圆。命中计入目标半径。缺失终点时跳过。`PlayCue.endPoint` 可让牵丝、霜脊和日轮追焰与实际判定对齐。
- `EndProjectile.launcher` 是发射步骤 ID。找到本次施法下该步骤最后一枚仍在场的投射物，先移出有效集合，同步触发发射步骤的 `expire`，再触发结束步骤的 `ended`。找不到时只发 `empty`。强制销毁保留原来的不派发 `expire` 语义。
- `castMode`、`ultimate` 和角色 `EmitSignal.hudText` 用于宿主提示。长按、松开与接续由实际输入窗口判定。演武场用本次施法的 `observeStep` 获取通过条件检查的提示，旧施法的延迟事件不会覆盖新卡片。

### 投射物动作

[御剑归锋](projectiles.md)使用 `motion: "actions"`。每枚弹体拥有独立局部帧和目标，`startAction` 指向入口。投射物不会占用角色的 `cast`。在只接调度器的项目中，`SpawnProjectile` 的实现还需要驱动弹体局部命令。加载预编译计划时声明实际支持的 `MoveProjectile`、`FindTarget`、`HitEvent`、`PlayCue` 和 `EmitSignal`。与角色共用命令名的字段和时机请按 `commands Projectile --json` 的 `actions` 读取。Web 的 `World` 已提供整套执行示例。

### 时间和条件

每秒 60 个世界帧 W。每次施法独立记录动作帧 F、当前倍率 `cast.rate` 和帧内进度 `cast.phase`。F0 在起手当帧执行。角色的 `job` 用于选择武器与动作，`actionType` 决定沉默等规则，两者可以分别设置。

- `ActionSpeed` 的 `rate` 范围为 0.1～4，省略时为 1.5。生效区间是动作帧 `[start, endExclusive)`。最后开启且尚未结束的区间优先，结束后回落到上一层，全部结束后恢复 1×。
- 变速同步推进姿势、位移、输入窗口、攻击判定和取消点。每次跨过动作帧都执行该帧，跨越倍率边界时用剩余的世界时间继续计算。慢放时可在同一动作帧内接收按下和松开，持续按住只按实际经过的动作帧累计。
- 冷却、状态、投射物、召唤物和已播放特效使用各自的世界时间。命中停顿或跳转可截断当前世界帧内的加速推进。跳转清除旧区间，主动取消或中断不会把倍率带给下一招。看 [听风拔剑](../content/skills/wind_draw.json) 的 `quiet` 与 `quick`，对照 [弦月贯星](../content/skills/full_draw.json) 的 `charge` 与 `release`。

- 每次 `step` 对应一个世界帧，初值 -1，第一次为 0。`world.cast(program)` 申请下一帧开始，成功返回施放对象。默认只允许本场玩家。用 `new World({ enemyCasts: true })` 开启敌方施法后可调用 `world.cast(program, world.enemies[0])`。通常需通过冷却、生命、状态锁和当前动作的取消权限检查。`world.cast(program, actor, true)` 供强制切换使用，只跳过冷却和占用检查。
- 每帧依次处理可选打断、状态到期与周期、击退、玩家输入与双方动作、训练来袭、投射物、临时实体、跳转。推进动作帧时先处理到期区间的结束信号，再执行本帧的定时步骤。`BeginStage` 必须填 `start`，在这些定时步骤中优先检查它的 `when`。条件不成立则立即收招。其余按帧事件依 `order` 及稳定 ID 升序执行。持续事件使用 `[start, endExclusive)`，先开启区间，再推进本帧动作和移动、输入、窗口判定。`AreaQuery` 属于执行时立即查询。信号监听同步执行。
- `HitStop` 令后续指定帧暂停当前动作。按键边沿、状态、弹道仍随世界更新。`Transition` 只允许向后续动作帧跳转，或用 -1 结束，下一次动作推进时生效。跳转清理旧区间，已跳过的帧不会补发。`interrupt` 停止动作，不合成正常结束事件。已施加的状态继续，弹道依 `onInterrupt` 继续或销毁。
- `InputWindow` 的 `hold` 要求连续动作帧，`press` 和 `release` 按世界帧缓存边沿，`bufferTicks` 是可提前的帧数。一个边沿只被消费一次。成功发 `.accept`，未接续自然结束发 `.miss`。网页把正在施放的技能键或触屏「施放」映射为 `attack`，把闪避键或闪避按钮映射为 `dodge`。默认 J 施放职业普攻、K 闪避、L 施放影遁反击。网页宿主按 `content/jobs.json` 和 `apps/playground/loadout.json` 中的技能槽与快捷键建立查找表。Tab 与 Shift+Tab 只切换选择。其他技能按键不能延续先前的蓄力或确认其连击。蓄力由技能的 `InputWindow` 决定，填 `input=attack`、`mode=hold` 和 `holdTicks`。旧稿 `charge` 会从同一次攻击输入获得兼容映射。独立宿主可以自行映射语义按键。
- `on` 选择触发信号，`when` 在步骤执行时检查条件。`cut.hit` 表示这次施放中已发生的信号，`var:combo>=2` 检查本次计数，`target:burn>=2`、`self:evade` 分别检查当前事件目标和施法者身上对应状态的当前层数。私有状态只读本次技能 ID 和施加者，公共状态按共享范围读取。前置 `!` 取反。
- `when` 是最长 512 字符的字符串。按 `!`、`&&`、`||` 的优先级求值，可嵌套 16 层括号。支持整数比较 `==`、`>=`、`<=`、`>`、`<`，省略时按 `>=1` 判断。例如 `target:burn && (!self:slow || var:combo>=2)` 要求目标有灼烧，且施法者未减速或连击达到两次。所有分支在编译时校验，执行时按从左到右的顺序短路。没有目标时目标层数为 0。
- 含 `ActionSpeed` 的预编译计划使用格式 3。其余计划按条件复杂度使用格式 1 或 2。当前 `loadPlan` 兼容这三种格式。已有接入方需同步更新 `timeline.mjs` 才能播放变速计划。技能作者稿仍为 v1。

### 命中、伤害与状态

平面坐标单位为米，横向 X，纵深 Z。角色受击体为圆，判定支持圆、矩形、扇形。几何相交后默认按距离和 ID 选取目标。可配置排序或通过项目规则替换。`maxTargets` 限制每次查询。`rehit=0` 时同一窗口内对同一目标只触发一次，正数按动作帧计间隔。投射物按世界帧计间隔，扫掠线段按接触先后及 ID 排序，`pierce` 表示首次命中以外还可穿透的次数。抛物线和坠落只在落地判定，高度由表现端绘制。

编辑器用 `new Preview(skill, { inspectCollisions: true })` 启用逐帧检查，也可在构造 `World` 时设置此选项。默认关闭。每次 `step` 后可读取以下数据，需留存时在下一帧前复制坐标和尺寸。

- `world.areas` 提供本帧的区域和窗口，包含未命中的查询。开启表现后，命中停顿期间仍显示保持中的窗口。
- `world.inspection?.chains` 记录每跳的起点、搜索半径和可选终点。没有终点表示该次搜索落空。
- [往返波环](projectiles.md)的 `waveRadius(def, age)` 返回对应半径。跟随中心时保留原偏移，角色移动与目标移动一起计入两帧之间的扫掠。接触沿环带发生，每个方向单独去重，绕过普通穿透数与重复间隔。关闭 `contact` 可只保留运动和时间点。`HitEvent.rangeRatio` 为接触距离归一值，可用于项目自己的伤害或状态处理。
- `world.inspection?.travelled` 包含本帧移动后被移除的弹体。直线、追踪和环绕的实际路径从 `(x - dx, z - dz)` 到 `(x, z)`，碰到最后一个可穿透目标时位移已截短。抛物线与坠落只在 `age === def.lifetime` 时检查落点。
- `world.inspection?.hitTargets` 按目标记录本帧实际命中，即使关闭日志也可以使用。一个目标同帧可接收多次命中，顶视图按目标显示一个金色标记。计数保留每次接触，可通过 `onTrace` 订阅每条 `hit` 事件。

1. `hit` 统计判定接触。一次接触可以只触发别的查询，也可以触发多次伤害。周期伤害无需再产生接触。
2. `HitEvent` 将目标、元素、倍率等交给宿主。默认网页战斗对未无敌的存活目标计算 `max(0, round((attack × power + flat) × stacks × (1 + 增伤) × (1 + 易伤) × 100 / (100 + defense)))`。属性读取结算时的值，`stacks` 取当前状态事件的层数，缺省为 1。先吸收护盾，实际扣血不超过剩余生命。
3. 实际扣血后发 `.applied`，击倒后发 `.kill`。无敌、护盾完全吸收或取整后为零触发 `.blocked`。累计伤害只统计对外造成的生命损失。`Heal` 按攻击倍率与固定值取整，封顶至最大生命。
4. 状态独立于动作时钟。先处理到期，然后处理周期，再执行该帧技能。死亡清空状态。共享范围和计时策略见下文。
5. 设置来袭世界帧会让最近敌人以默认攻击力 85 攻击一次。`combat.incoming`、`combat.blocked` 和 `combat.damaged` 表示此次训练攻击开始、被抵挡和造成实际伤害，仅在有活动施法时向其派发。格挡反击监听防守方的 `<窗口 ID>.block`。日志的 `caster` 为攻击者。演武场默认木桩，自动来袭关闭，H 或训练设置可开启测试。启用敌方 AI 时暂停这两种模拟来袭。敌人使用自己的动作、范围与 HitEvent 发起普通直击，照常受格挡、霸体和打断规则约束。编辑器和命令行使用预设，`Drill.incomingAt=-1` 可关闭。

## 连段与受击

- [破空三连](../content/skills/triple_slash.json) 用 `BeginStage` 定义三个入口。同一动作帧最多一个入口。通过 `when` 后设置 `cast.stage` 并清除上一段的 `cast.cancelPoint`，条件未满足时动作正常结束。段间判定请在下一段开始前收完。详见 [逐段时序与独立作者稿](skills.md)。
- `GuardWindow` 在当前施法的 `[start, endExclusive)` 生效。参考战斗先检查无敌，再对敌方正数直击或模拟来袭判定格挡，成功时不扣生命或消耗护盾。首次成功在防守方派发 `<窗口 ID>.block`，`target` 为真实攻击者。无敌、单纯吸收、友军或自身伤害、周期和提前结算均不会触发反击。`AreaQuery.onlyEventTarget` 只在事件目标内做范围判断，没有事件目标则返回空。可以用 `rules.hit` 替换参考规则，宿主要触发格挡分支时返回 `{status:"blocked", reason:"guard"}`。
- `ArmorWindow` 约定作用于当前施法。参考 World 默认对承受实际正数直击或训练来袭的施法者做受击打断。完全吸收、无敌、周期跳伤与霸体期间的普通伤害不会默认打断。霸体不会免伤或阻止死亡、强制打断。角色受击表现另由 `rules.reaction` 处理。
- `rules.interrupt(victim, event, amount, suggested)` 收到仍在施放的受击方、命中事件、实际扣血量与默认打断建议。返回布尔值决定是否中断这次动作。接管 `rules.hit` 时，如不调用本地结算，项目自行决定中断。独立 Timeline 的宿主自行处理伤害、霸体以及弹体去留。
- 读取 `cast.endReason` 区分自然结束 `finish`、移动 `move`、接招 `skill`、普通受击 `hit`、强制打断 `interrupt`、死亡 `death`。`PlayCue.bindCast` 使仍在播放的蓄力、引导表现随该次动作结束收起。独立弹体可用 [周期事件](projectiles.md) 继续产生效果。

## 主动取消

在动作帧执行 `AddCancelPoint`，分别设 `allowMove` 和 `allowSkill`。最新执行的标记覆盖上一个，持续到下一段入口或本次动作结束。两项都关可关闭窗口。动作自然播放时不跳帧。演武场用移动输入或新技能请求尝试打断，冷却失败、锁定、停顿期间不消耗动作。默认按 `onCancel` 保留或移除发出的弹体，省略时继承 `onInterrupt`。强制打断直接按 `onInterrupt` 处理。被强制移除的弹体不会触发落地爆炸。主动销毁、打断销毁和独立动作弹体失去宿主（`ownerLost`）都只记一次 `projectileEnd`，标有 `forced: true` 和 `reason`。自然到期、正常动作结束和穿透用尽会派发 `.expire`。弹体在结束回调前释放名额，回调中新生的弹体从下一世界帧开始飞行。同步回调里读 `world.activeProjectiles` 可获得存活数，遍历 `world.bullets` 时跳过 `removed`，遍历结束后数组自动清理。

[环身剑阵](../content/skills/orbit_blades.json) 第 14 帧出剑并开放两项权限，F15 结束动作，独立飞剑继续跟随。只删姿势轨道不会缩短动作时长。反例见 [疾风旋斩](../content/skills/whirlwind.json)，全程不放主动取消点，允许受击打断。演武场的闪避也遵循接招权限。独立 Timeline 只保存 `cast.cancelPoint`，接招条件、冷却校验和实体清理由宿主决定。

## 公共 Buff

[公共状态与战斗规则](statuses.md) 列出本地示例的 18 种定义、元素、作用范围和施加时机。状态更新按世界帧推进。技能数据可独立交给其他战斗项目执行。

`content/buffs/burn.json` 是单个定义。技能作者稿写 `"buffRefs": ["burn"]`，步骤写 `{"op":"AddBuff","on":"strike.applied","buff":"burn"}`。浏览器导出的自包含稿和精简 .bytes 已把引用解析到 `buffs`，直接使用 `compile` 或 `loadProgram`。未解析的作者稿需要先链接，运行时不会自行读盘。可运行 [三技能示例](../examples/combo.mjs) 复测 645 点总伤害。

```js
import { validateBuffLibrary, validateProjectileLibrary, linkProjectiles, compile } from './runtime/battlekit.mjs'
const library = await (await fetch('./data/buffs.json')).json()
validateBuffLibrary(library)
const author = await (await fetch('./content/skills/ember_dash.json')).json()
const prototypes = await (await fetch('./data/projectiles.json')).json()
validateProjectileLibrary(prototypes)
const program = compile(linkProjectiles(author, prototypes, library))
```

- **作用域**　省略 `scope` 或填 `skill` 的定义保留旧版私有语义，按目标、施加者、技能 ID、状态 ID 隔离。只允许公共库使用 `caster` 或 `target`。前者同一施法者跨技能共享，后者整个目标共用一个层数上限，每层保留来源。不同目标始终独立。重复引用、同名私有定义和缺失引用在链接时拒绝。同一 World 首次施放各技能时检查已注册的公共 ID，定义冲突会在中断旧动作前报错。
- **时钟**　`refresh` 刷新全体有效期并保留首跳时钟，`extend` 在原到期帧上加一段时长，`independent` 让每层分别到期，`ignore` 拒绝重复施加。默认满层仍刷新，独立贡献按最早层替换。设置 `overflow: "ignore"` 可拒绝超出上限的层数。公共状态 `timing` 可选共用节拍 `shared` 或每层独立节拍 `perLayer`。首跳在施加帧加 `interval`，到期帧不跳。
- **伤害**　单层周期基础值为 `(施加时攻击 × dotPower + dotFlat) × AddBuff.factor`，按施加时的增强、易伤、防御计算并逐层取整。相同强度、共用时钟的同源状态只需一份计数。不同强度按各层金额相加。每次扣血仍按当时的无敌、护盾、生命结算。`tickCue` 只控制表现。`fullPower` 是从未满跨到满层时一次性按攻击倍率造成的额外伤害，`consumeOnFull` 可自动移除。满层刷新不会再触发。
- **触发**　公共状态的周期和满层效果由公共定义驱动。技能只监听施加步骤的 `.applied`、`.blocked` 或 `buff.<ID>.applied`。私有状态保留 `buff.<ID>.tick`、`.full`、`.expire` 和 `.remove`，仍由原技能的监听器处理。任意脚本或监听器中的未来效果无法折算为剩余伤害。
- **查询**　`countBuffs(cast, target, query)` 与伤害步骤共用查询规则。`metric` 为 `stacks`、`instances` 或 `types`，最后一种按 `category` 去重，缺省按 ID。按 `buff`、`tag` 筛选，可同时指定。两项都省略时只计带标签或类别的状态。来源 `source` 默认为 `own`，可改 `all`。目标共享状态下，`target:burn>=2` 检查共享层数，`source: "own"` 的数值查询只统计自身贡献。私有状态始终受原技能和施加者限制。选择计数后用 `1 + min(数量, cap) × perUnit` 替换普通伤害公式中的层数倍率，默认上限 100。
- **消耗**　`RemoveBuff` 指定 ID 直接移除。`SettleBuff` 指定 ID 或标签，先取出符合条件且定义了周期伤害的层，汇总未跳金额乘 `factor` 取整，再进行一次护盾与生命结算。两者的 `stacks` 默认为 0，表示全取。正数按状态加入顺序、同一状态内按先施加的层优先，跨状态共用一个消耗上限。无敌时拒绝提前结算并保留状态。当前帧已正常跳过的伤害不再计入。`remainingDamage(status)` 给出该实例未计护盾和额外结算倍率的剩余总额。
- **日志**　`add`、`tick`、`expire`、`remove` 携带 `skill`、`buff`、`stacks`、`expires`、`remaining` 等信息。清空后的层数为 0。`settle` 的 `consumed` 是实际消耗的总层数，`amount` 是护盾前金额，命中后实际扣血读取 `damage` 且 `reason === "settle"`。不要把两种日志相加。多状态合计以第一份状态标注元素，各状态移除明细可从对应的 `remove` 查看。

### 可观察结果与保护

宿主可用 `world.walk(dx, dz)` 接受移动输入。死亡、冻结、眩晕、定身和未开放移动权限的动作会阻止行走。技能冷却控制下一次施放，`world.pending` 控制是否还要继续模拟。动作停止后，旧的灼烧仍能在玩家走动或施放下一招时结算。可在编辑器「资源 → 状态定义 → 连放验证」单独模拟连续三次施放。工具按动作结束与冷却检查实际可用时间，按次重放演示输入，不补血或复位站位。记录按目标分开，只统计该状态直接触发、在该目标上结算的周期扣血。单目标最多显示 100 条记录，超时或截断时会提示。

`world.onTrace(listener)` 返回取消订阅函数。记录包含 `t` 世界帧、`frame` 动作帧、`caster`、`target`、`step`、`kind`、`amount` 和 `hp` 等字段。跨实现验收建议比较 [用例](../content/cases/local.json) 中的总量与事件子序列。浮点运算和本地执行顺序没有提供网络锁步保证。

- [弹体本地时间轴](projectiles.md) 以飞行首帧为 F0。编译器按定义预先展开时间点，运行时读取 `frames` 并派发 `发射步骤ID.时间点ID`。
- `trace:false` 关闭内部日志存储，已注册的监听仍有效。`visuals:false` 关闭表现对象生成。`pending` 检查动作、存活弹道、临时实体和有效状态。未来的模拟来袭或宿主输入不会让它保持为真。例如测试世界帧 120 的来袭，要主动推进到该帧。调用端仍需为不终止的自定义效果设总帧数上限。
- 默认上限为 1800 动作帧、192 个步骤、1024 个展开的定时条目、2048 枚在场投射物、128 个临时实体、每帧 4096 次命令执行、40 层触发深度、单目标 96 种状态。操作超预算请查 `stats.warnings` 和 `warn` 日志。测试场最多 10 位玩家和 100 个目标。
- 保留最近一段日志，最多 2500 条，超限后逐批淘汰。要全程追踪用 `onTrace`。编辑器列表最多显示最近 260 条，导出为当前缓冲区。表现最多保留 480 个活动效果，可合并飘字与重叠弹体绘制，命中和扣血仍逐次执行。
- 预演默认计算到持续状态与投射物结束，离线预演的额外时长上限为 3600 帧，并在高负载时停止生成部分结果轨。用命令行 `simulate --trace --json` 查看 `finished`、`traceDropped`、`warnings`，批量回归用 `verify`。

### 技能表现

动作按 60 Hz 采样。位置、命中和输入仍由动作时钟驱动。表现的存续时间用世界帧，命中停顿期间仍然流逝。

| 配置 | 参考行为 |
| --- | --- |
| `Pose.accentAt`、`poseHold` | 相对片段起点。0 或缺省时匀速播放。设置正数后，前段从 0 采样到进度 0.48，保持指定的额外帧数，再采样到 1。发力或定姿达到片段最后一帧时不强制复位。只改变骨架或图集采样。绘制自定义动作时将主要发力姿态放在约 48% 处 |
| `HitStop.ticks` | 暂停施法者的动作时钟，按键边沿仍会记录，后续动作、输入窗口和取消点可能推迟。同一施放取当前剩余帧数和新值中的较大值。只调整动作重量时优先用定姿。突斩扣血停 2 帧，蓄满重击接触停 4 帧。受击者没有随之暂停 |
| `PlayCue` | 每个目标独立播放。残影 `afterimage` 留下创建时的世界位置、朝向和动作采样，不创建角色或命中体。动画、位移和判定需要分别配置 |
| `SceneDim` | 以 `opacity` 为暗化上限，`fadeIn` 和 `fadeOut` 都计入 `ticks`。只覆盖场景背景，保留预警、判定、角色、飘字和界面。多层取最深值 |
| `CameraShake` | `axis` 支持 `horizontal`、`vertical`、`both`，`strength` 取 0～1，缺省值从 0.45 调为 0.20。旧稿若要维持原缺省震幅，请显式写 0.45。`punch` 为短推近比例，0.01 即 1%。多目标取主震和最大推近。编辑器游戏视角默认开启，点「试玩」时沿用「显示设置 → 震屏与推近」的选择。XZ 顶视固定镜头。独立演武场默认跟随系统，可从「训练设置」切换 |
| `PlaySound` | 用 `soundId`、`gain` 发出一次短音请求。编辑器向后定位时静音。网页使用已有音效，项目自定义 ID 保留在 JSON 中，交给宿主映射 |

这四个表现命令都可用 `start` 定时或用 `on` 监听信号。`positiveOnly: true` 表示仅在上下文的 `amount > 0` 时播放，适合过滤 `Heal.applied` 的满血回复。碰撞的 `.hit` 和固定帧没有结算量，不要在这些步骤启用。`bindCast: true` 可让特效、暗化或震屏随原动作的结束、中断或取消回收。脱手弹体与落点反馈通常独立存活。

`PlayCue.bindLanding: true` 配合 `anchor: "object"` 和 `object: "shot:发射步骤ID"`，读取本次施法中该步骤最新存活弹体的固定落点，再应用表现偏移。没有存活弹体或固定落点就跳过。参考 World 在创建时记录 `effect.boundProjectile`，该弹体强制销毁时立即移除，正常落地最多显示到落地当帧。`ticks` 和 `bindCast` 仍可让它提前结束。见[提前预警](projectiles.md#提前预警)。

暗化、震屏和独立短音的 `minGap` 默认 1 帧。同一施放中同一步骤按世界帧去重，多人同帧中招只发一次。不同施放各自计算。局部 `PlayCue` 仍然逐个目标执行。弹体独立动作内沿用精简命令集，用 `PlayCue` 或向技能发送信号，再由技能触发镜头和独立音效。

完整 World 从 `world.effects` 读取 `cast`、`step`、`seq`、`t`、`ticks` 和 `presentation`。按 `presentation.op` 识别暗化、震屏或音效，不能只凭字符串 `cue` 判断类型。音效按新序号消费一次。关掉 `visuals` 不创建表现队列，保留判定和状态。只接 Timeline 时见[宿主实现约定](integration.md#接入技能表现)。

### 表现日志

角色和弹体动作的 `PlayCue` 创建表现时，`kind: "cue"` 记录 `cueX`、`cueZ`，单位为米。它们与参考渲染器使用同一个世界坐标原点。普通特效记录解析挂点和偏移后的坐标，跟随施法者的旋风 `vortex` 记录创建时施法者所在的位置。日志是一次快照，后续移动不会改写它。精灵自身的偏移和屏幕投影由渲染器处理。

| 要确认的内容 | 在哪里看 |
| --- | --- |
| 事件对象 | `target` 是关联角色。角色步骤的 `x/z` 仍是该角色的坐标，弹体内部动作沿用当时弹体或命中目标的坐标 |
| 特效在哪里播放 | 编辑器「战斗日志」的「表现」行显示 X、Z，最多两位小数。导出的 `events`、`simulate --trace --json` 的 `trace` 和 `world.onTrace` 保留 `cueX`、`cueZ` 的原始精度 |
| 弹体在哪里结束、谁受到伤害 | 分别看 `projectileEnd` 的 `x/z` 与 `hit`、`damage` 的 `target`。只调整表现挂点可以改变特效位置而保持伤害不变 |

例如 `npm run -s battle -- simulate meteor_rain --targets 1 --distance 2.4 --trace --json`。F58 的 `boom` 由弹体到期触发，事件对象为主角 `target=1`，`x=-2.9`，但爆炸在 `cueX=-0.5`、`cueZ=0`。见[按帧断言示例](cli.md#verify-的断言字段)。

`visuals: false` 时不产生 `PlayCue` 日志。旧版日志或因表现数量上限未创建效果的记录可能缺少位置字段，不能把缺失当成坐标 0。核对图像是否可见、贴图对齐或跟随轨迹仍需看画面。
