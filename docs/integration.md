# 把 BattleKit 技能接入游戏

先确定生命、目标选择和状态由谁维护，再选择入口。随项目提供的运行时为 JS/TS。Unity、UE 等原生宿主需要自行对接动画、骨骼挂点和碰撞，并按 [本地行为用例](../content/cases/local.json) 对照输入、总量和事件顺序。

- **从 GitHub 源码开始**。在包含 `package.json` 的根目录用 Node.js 22.12+，首次执行 `npm ci`，再执行 `npm run build`。下文的 Node 示例读取 `dist/runtime/` 和 `dist/data/`，修改源码后要重新构建。`npm run dev` 只启动开发服务。
- **从 Runtime 包开始**。在解压后有 `runtime/` 和 `data/` 的根目录直接运行 `node examples/local.mjs`，应看到一次命中、240 伤害、剩余生命 760。下文的 npm 命令和工作台修改需要完整源码。

| 接入方式 | 游戏里需要带什么 | 接入方负责什么 |
| --- | --- | --- |
| 自有战斗或其他语言 | 作者 JSON、精简 JSON 或解压后的 .bytes | 按 [v1 行为约定](runtime.md) 读取步骤和反馈。允许自行实现运行时 |
| 已有游戏逻辑的 JS/TS 项目 | runtime/timeline.mjs 和所需的预编译计划 | 提供目标、碰撞、位移、效果处理、资源和表现等。时间轴只调度 |
| 先用现成的本地玩法 | runtime/battlekit.mjs 和所需技能 | 选用网页参考战斗，可以接管一条规则或全部命中结算 |
| 只做设计 | 离线编辑器或源码工作台 | 编辑、验证和导出，不需要给玩家分发工作台 |

两种 JS 入口共用 Timeline 的时钟、窗口、输入、条件、分支和事件顺序。完整包已经包含该逻辑，选其中一个即可。编辑器、React、视频工具、命令行和 AI Skill 均不属于游戏运行时。

角色命令的参数类型随命令目录生成。消费 `Instruction` 时先用 `if (step.signals)` 处理项目扩展，再按 `step.op` 区分内置命令。自定义命令通过 `registerCommand<参数类型>` 声明处理器参数。预编译计划仅带数据。组合条件需要支持格式 2 的调度器，动作变速需要格式 3，详见[时间和条件](runtime.md#时间和条件)。

## 敌方施法和试玩策略

[场地与操控](runtime.md#场地与操控)可按关卡设置边界、半径、行走速度和击退衰减。`players` 用于同输入多实体演练。

使用参考战斗时，在 `new World({ enemyCasts: true })` 中显式授权，调用 `world.cast(program, world.enemies[0])`，随后正常 `world.step()`。施法者必须属于当前世界，默认仍只允许玩家。选敌、连锁和弹体接触按施法者阵营解析。敌方动作不会收到玩家的按键。移动用 `world.walk(dx, dz, actor, pace)`，可选速度系数为 0 到 1，保留状态修正与动作锁。

完整源码在 apps/playground/enemy-ai.ts 演示三档决策，见 docs/opponents.md。独立 Runtime 只提供执行能力，项目自行决定何时出手。独立 Timeline 由宿主调度角色，不依赖上述策略。

## 从一次命中开始

[灼锋突刺](../examples/scorch_thrust.json) 的直刺判定名为 cut。以下是步骤节选。

```json
{
  "arc": { "op": "PlayCue", "on": "cut.hit", "cue": "slash", "anchor": "hit" },
  "strike": { "op": "HitEvent", "on": "cut.hit", "power": 1.86, "order": 1 },
  "scorch": { "op": "AddBuff", "on": "strike.applied", "buff": "burn" }
}
```

1. 碰撞模块在有效区间选取目标并发出 cut.hit。即使目标无敌，接触处也能亮刀光。
2. 时间轴把 strike 的命中请求交给项目。此时没有改生命。旧稿里的 Damage 编译成同一条 HitEvent，保留原步骤 ID 和监听关系。
3. 本地参考战斗接收请求，按项目规则计算数值、抵扣护盾，最后修改属性。实际生命损失驱动 strike.applied，存活目标可挂灼烧。致死还会触发 strike.kill。完全吸收、免疫或零伤发 strike.blocked。
4. 灼烧由世界时钟继续处理。通常只更新生命条、飘字和火星，不覆盖当前动作。公共 Buff 周期不会借用上一个技能的 strike.applied。

训练条件为单靶、距离 4.1 米、防御 0。攻击 100 时第 17 帧直伤 186，第 32、47、62 帧各扣 18，第 77 帧到期。攻击改为 0 仍亮刀光，取消挂火。距离改成 8 米则打空。CLI 和面板的命中数统计几何接触次数，直接对已有目标发出的请求及周期扣血不会增加接触次数。

## 只接收事件，不需要生命属性

运行 `node examples/timeline.mjs`。这个[最小宿主](../examples/timeline.mjs)只导入时间轴，角色句柄由游戏自己提供，只需要有 facing。它向焰影突斩送入一次接触，记录第 17 帧、目标、元素与倍率，没有生命表。真实游戏可在 span() 中接自己的空间查询，在 command() 中按 step.op 派发请求。

- 构建项目时运行 `npm run -s battle -- plan examples/scorch_thrust.json --out scorch.plan.json`。用完整运行时自行构建时，先 `const skill = linkProjectiles(author, projectiles, buffs)`，再 `makePlan(compile(stripEditorData(skill)))`。两张字典取自 `data/projectiles.json` 和 `data/buffs.json`。仅需解析公共状态时可用 `linkBuffs(author, buffs)`。`data/plans.json` 是内置示例的计划集合。
- 加载时用 loadPlan(plan, supported) 恢复调度表。supported 显式列出游戏能响应的命令，含弹体动作的计划也要列出弹体用到的命令，缺少能力时加载失败。只在装载时处理一次，复用 Program。计划用于同版本可信构建输入。玩家投稿与 AI 生成的稿件仍应走校验、链接、编译流程。
- 使用 Timeline 的子类覆盖 command、span、target、stacks、notice。每次施放调用 createCast，世界每帧一次 beginFrame，逐角色 advance，送入额外碰撞事件后逐角色 commit。60 Hz 逻辑时钟独立于显示帧率。cancel 清理当前动作，宿主维护已脱离动作的实体或状态。
- 每个目标收到判定后可调用 `this.raise(cast, step.id + '.hit', { target, point })`。效果成功、拒绝、击杀分别按声明发 applied、blocked、kill，保留同一个施放和目标。自己的弹道、周期与定时实体要在对应世界帧推进，到期时发出相应信号。
- 计划不携带可执行代码。自定义命令由此宿主实现。完整 World 使用已链接的 JSON / bytes 编译，以绑定项目命令处理器。
- `AddCancelPoint` 由时间轴记录在 `cast.cancelPoint`。宿主可根据是否允许移动或接招、下一招优先级和冷却，决定何时调用 cancel。`CapturePoint` 和 `SpawnProjectile` 的坐标及弹道由项目或参考 World 实现。脱离施法者的实体要保留原施法上下文，直至所有到期事件完成。

## 接入技能表现

如果已有宿主用显式命令清单加载计划，升级内置技能时同步更新 `runtime/commands.json` 和宿主。除既有的 `Pose`、`PlayCue`、`HitStop` 外，表现端还要识别 `SceneDim`、`CameraShake`、`PlaySound`。纯逻辑宿主可以明确注册空表现处理器，仍需执行 `HitStop`。新技能使用 `slam`、`sweep` 和新增特效 ID。创作工具、运行时和资产映射应采用同一批数据。

**给 UE、Cocos 或 Unity 项目 AI 的接入提示词**

> 在当前项目中查找技能计划加载、动作驱动、相机、背景、音效、特效池与取消处理。使用项目实际语言和现有资源加载方式，对照 BattleKit 的命令表、[表现语义](runtime.md#技能表现)和 `heavy_strike`、`counter`、`sanctuary`、`returning_sword` 数据。先列已有能力、资源 ID 映射和缺失能力，然后实现缺口，给出可运行的接入代码和自动化验证。
>
> 角色判定、扣血、技能时钟保持原有实现。若接完整 World，读取 effects 的结构化参数。若接独立 Timeline，在 command 接收步骤、原施放、世界帧、朝向、目标、事件位置和实际结算量。在 span 里按 accentAt 和 poseHold 重映射姿势采样。HitStop 由动作时钟处理，不暂停整个世界。相机和音效按施放实例、步骤及 minGap 合并，目标身上的局部效果逐人播放。画面更新按世界帧求值，避免重复叠加位移或累积时间误差。
>
> SceneDim 只压暗场景，保留角色、预警与 UI。在相机原有跟随结果上叠加短时偏移和视野变化，支持减弱动态效果。每帧取当前最强的震动，结束时回到当帧基础相机。短音按 ID 复用项目音频通道，缺资源时把 ID 写入缺失清单，继续战斗。残影使用发出时的姿态快照，禁用角色逻辑、碰撞和目标选择。取消时按 bindCast 清理关联项，场景退出时回收全部表现。重播或后退定位时不重复播放声音。
>
> 用[打击感制作指引](ai.md#震屏黑幕和顿帧怎么选)的例子核对量级。strength 是归一化强度，punch 为相对比例。网页预览区宽 886、高约 460 CSS 像素时，突斩横向峰到峰约 13.4 像素、推近 1%，蓄满重击纵向约 23.4 像素、推近 3%。其他引擎按画面占比校准。独立 Timeline 已处理 HitStop，避免重复暂停。重击接触后 W47～50 停在 F46，W51 进 F47，镜头可继续回弹。
>
> 分别验证长按 23 和 24 帧、重击多人命中、打空和零伤害，格挡成功与空放，满血结界，飞剑离手后移动再入鞘。对比表现关闭前后的伤害、位置、状态结束帧与接招时机。列出实际跑过的平台、未接入的资源及未验证项。

## 接入职业示例的分支

独立 Timeline 的宿主可用 [八个奥义](skills.md#八个奥义) 对照集成结果。先跑单目标和多目标，再验证实际位置与施法归属。

- `TargetOperation` 的 `consumeTargets` 在回调前移除本次取走的目标。被移除的是前 `maxTargets` 名有效对象，后排仍可供下次读取。`Teleport` 的定位基准可以是自身、事件对象或记录点。
- `segment` 使用 XZ 平面线段到圆心的最短距离，阈值是判定半宽与目标半径之和。牵引可用 `Knockback.anchor="point"` 选固定中心，负值向内。
- `EndProjectile` 只找当前 Cast 中指定发射步骤的最后一枚存活弹体。结束时先从存活集合排除，再同步发射原步骤的 `expire` 和自身的 `ended`，没有匹配项则发 `empty`。
- `ultimate`、`castMode` 和 `EmitSignal.hudText` 可映射到宿主 HUD。进度用本次动作的实际持有帧。施法中断时清掉进度，下一次开始时隔离旧弹体和状态的回调。

## 项目提供候选和排序

运行 `node examples/targeting.mjs` 对比[同一份技能的三种结果](../examples/targeting.mjs)。通过 `world.selectTargets(options)` 主动选人，或用技能里的 `FindTarget` 保存本次施放的列表，再用 `TargetOperation` 分组执行。战斗规则可读取步骤里的项目键 `targetRule`。接入说明和信号约定见[目标列表与排序](targeting.md)。

## 使用四项属性和参考战斗

运行 `node examples/integration.mjs` 查看[同一份技能的五种规则和召唤示例](../examples/integration.mjs)。源码里的 packages/runtime/attributes.ts 定义 hp、maxHp、attack、defense 和生命边界。combat.ts 内的 LocalBattle 负责命中结算。world.ts 负责把选出的目标和执行结果交给时间轴，以及维护演练场的实体生命周期。

### 只让精英免疫击退

在上述根目录将下段保存为 `push-only.mjs`，执行 `node push-only.mjs`。这里只把训练目标 101 当作精英。接入游戏时，换成项目自己的身份判断。正数 `force` 会请求 `push`，负数请求 `pull`。只拦截前者，其余情况返回 `undefined`，让本地规则继续检查。

```js
import { existsSync, readFileSync } from 'node:fs'

const base = existsSync('runtime/battlekit.mjs') ? './' : './dist/'
const { Preview } = await import(base + 'runtime/battlekit.mjs')
const data = JSON.parse(readFileSync(base + 'data/skills.json', 'utf8'))
const dash = data.find(s => s.id === 'ember_dash')
const positions = [{ id: 100, x: 1.2, z: 0.2 }, { id: 101, x: 1.2, z: -0.2 }]
for (const force of [1.25, -1.25]) {
  const skill = structuredClone(dash)
  skill.steps.push.force = force
  const preview = new Preview(skill, {
    targets: 2, positions, visuals: false,
    rules: {
      control(kind, target) {
        if (kind === 'push' && target.id === 101) return 'anchored'
      }
    }
  })
  const { units } = preview.seek(77).summary()
  console.log(force, units.slice(1).map(({ id, hp, x, z }) => ({ id, hp, x, z })))
}
```

两轮结束时两个目标都剩 760 生命，各承受 186 点直伤和三次 18 点灼烧。正数时只有 100 移动，101 保持在 `(1.2, -0.2)`。负数时两个目标都被拉回，X 坐标约为 -0.0435。

复测时有两处易混淆。

- `positions` 是 `Preview` 的演练参数。直接用 `World` 时，创建世界后、施放前给 `world.enemies` 里的角色设置 `x`、`z`，否则仍按默认站位判定，双靶可能只打到一个。[独立宿主示例](../examples/host/project.mjs)演示了摆位，并同时抵抗击退和牵引，适合需要固定站位的目标。
- 正负力度成功时都记作 `knockback`，日志文字均为「击退」。区分击退和牵引要看 `rules.control` 收到的 `kind`、力度的符号和目标的实际位移。

### 其他规则按需求单独接入

`new World({ rules })` 与 `new Preview(skill, { rules })` 都能在单场注入规则。例子只需 `control`。若还要改伤害公式或拒绝某类伤害，再分别添加 `damage` 或 `hit`。

| 需要改什么 | 修改入口 |
| --- | --- |
| 只调整公式 | rules.damage 返回护盾前非负数值。raw 已含倍率、固定值、按层修正。公共周期在施加时快照，提前结算使用余量，仅结算一次 |
| 完全接管一次结算 | rules.hit(event, local)。调用一次 local(event) 交回参考实现，或自行更新目标并返回真实结果。只记录时直接返回 { status: 'ignored' } |
| 统一免控 | rules.control 接收 push、pull、freeze、stun、root、silence、slow，拒绝时返回非空原因。返回 undefined 继续检查角色霸体等本地规则。rules.buff 可按状态定义单独拦截 |
| [坐标与外部资源](projectiles.md) | rules.object 解析对象名，rules.socket 返回世界空间挂点。加载时用 linkProjectiles(author, projectiles, buffs) 解析外部定义。技能内定义优先 |
| [往返波环](projectiles.md) | rules.waveSweep 可接管环带与移动目标的连续碰撞，返回帧内首次接触比例 0～1，未接触返回 Infinity。rules.hit 收到 rangeRatio，可按距离结算 |
| 主动取消 | rules.cancel(cast, input, next, granted) 可细化动作间衔接权限。返回布尔值，冷却与状态锁另行检查 |
| 成功格挡 | `GuardWindow` 保存格挡区间。默认战斗在挡住敌方真实直击时返回 `blocked` 和 `reason=guard`。反击挂在 `<窗口 ID>.block`，目标为攻击者。独立宿主自行判定并在防守方施法上派发此信号 |
| 独立投射物 | 使用 [动作定义](projectiles.md)。`rules.hit` 读取 `event.projectile` 区分发射步骤、实例 ID、所在动作和局部帧，属性来源仍是 `event.caster`。项目过滤器与普通选敌共用 |
| 普通受击是否打断 | rules.interrupt(victim, event, amount, suggested) 返回是否中断施法。时间轴提供 BeginStage、ArmorWindow 与 cancelPoint。死亡和强制打断仍独立处理。参考 [分段与受击](skills.md) |
| 受击表现 | rules.reaction 返回 hit、flash、none 之一。动作、闪白与生命条使用独立时钟。打断、动作停顿、位移由各自规则决定 |
| 目标来源与排序 | rules.candidates 提供候选池，rules.target 判断可选资格，rules.compareTargets 按项目优先级排序 |
| 碰撞 | overlaps 改范围检测，sweep 改非落地弹体扫掠，返回 0～1 的首次接触比例，未接触返回 Infinity。自定义扫掠不会被默认包围盒提前排除 |
| 行动限制 | rules.locked 按 cast、walk、advance 替换[状态权限判断](statuses.md)。program.actionType 区分基本攻击、技能与闪避。保留生命、冷却和占用检查 |
| 行走速度 | rules.moveSpeed 接收角色和本地计算的速度倍率，可替换加减速合并方式，返回有限的数值 |
| 整个项目共用一套规则 | 修改 packages/runtime/project.ts 的 projectRules()，重新构建。每个 World 独立创建，构造参数中显式传入的同名规则优先 |

HitEvent 包含 time、cast、stepId、caster、target、source、element、power、flat、scale，可带 step、buff 和预先算好的 amount。source 可为 direct、tick、full、settle、incoming、heal。只借用本次调用的引用，异步记录日志时复制需要的 ID 和数值。

- 返回 `{ status: 'applied', amount: 42 }` 表示已处理 42 点，宿主接管时由它负责更新 hp，框架不会二次扣血。伤害金额为 0 时转 blocked。回复按实际增量回报。
- 返回 `{ status: 'blocked', reason: 'parry' }` 会触发拒绝分支。`ignored` 不产生结果事件。触发的其他独立步骤仍由各自的 on 决定。若需完全禁用当前技能的战斗效果，使用独立时间轴。
- 本地接口是同步的。替换规则不会自动获得网络同步。参考实现的 SettleBuff 会先取出可结算层，再请求结算，无敌时在取层前返回。若项目还要改变消耗、归属和回滚策略，使用自有状态实现。

## 只在自己的游戏注册命令

[小项目的代码](../examples/host/project.mjs) 仅接收应用传入的运行时模块。注册 MarkEnemy 后，技能可以在实际扣血后把目标编号和等级交给游戏，并由游戏决定第二个目标免疫击退和牵引。框架和基础技能模板都不需要改动。

运行 `node examples/host/demo.mjs` 可见两个目标均剩 760 生命，标记等级均为 3。第一个目标移动 1.25 米，第二个保持原位。执行 `node --test examples/host/verify.mjs` 可检查逐帧位移、冻结、零伤、致死与卸载。此处的抵抗只约束参考战斗的位移请求，项目直接设置坐标由项目自行管理。

## 用一个命令扩展整个工作台

[灵火哨卫](../examples/wisp.json) 使用了项目注册的 Summon。第 9 帧放置，第 22 帧动作结束，第 29、49、69、89 帧由 ward.pulse 触发 HitEvent，合计 180 点，第 109 帧到期。伙伴是临时定时实体，默认上限 128 个，支持灵火和图腾两种临时外观，未实现寻路或完整角色 AI。

在 `packages/runtime/project.ts` 中注册可信的同步处理器，或从这里导入自己的命令模块。沿用 `import { registerCommand } from './commands'`，避免从运行时总入口循环导入。编辑器、试玩、CLI、完整的运行时都会加载此入口。下面是另一种标记命令写法。它与上面的独立宿主示例同名，参数不同，选择一种注册即可。

```ts
registerCommand<{ stacksToGrant: number }>({
  op: 'MarkEnemy',
  name: '标记敌人',
  track: '逻辑',
  color: '#70bacc',
  hint: '目标存在时通知项目并触发 marked',
  fields: [
    { key: 'stacksToGrant', type: 'number', title: '层数', min: 1, max: 5, step: 1, default: 1 }
  ],
  signals: ['marked', 'blocked'],
  handler({ target, step, emit }) {
    if (!target?.alive) return emit('blocked')
    // 在这里调用项目的标记服务。示例只输出记录。
    console.log(target.id, step.stacksToGrant)
    emit('marked')
  }
})
```

瞬时命令可按 start 或 on 触发。命令注册时声明的字段、默认值、信号同时用于表单、JSON Schema 与 AI 上下文。不要在 JSON 嵌入 JS。handler 在编译时绑定，卸载后既有程序保留原处理器。命令回调仅在当前同步调用内有效。默认新增命令后运行 `npm run -s battle -- schema --out docs/skill.schema.json`，再验证、构建和试玩。只在外部游戏注册的命令也需要在对应的编辑器构建注册，离线页面不会从玩家设备动态下载扩展。

## 实测与执行预算

`npm run verify` 检查源码、行为用例、构建、网页编辑器与试玩。常规发布数据见源码工程 docs/performance.md。做项目升级对比时可运行 `node scripts/rules-bench.mjs --baseline 上一版/battlekit.mjs --skills 上一版/skills.json --engine both`。使用两版都能读取的技能，关闭渲染、调试与日志后交错测量，保留输出中的实际命中与伤害对照。旧模块不会随源码重复分发。
