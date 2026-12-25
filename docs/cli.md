# BattleKit 命令行手册

供能访问源码和终端的 AI 或开发者按需查阅。**制作方案、网页导入和手感判断见[AI 技能制作指南](ai.md)。** 只有单文件网页时，在编辑器里做对照，按约定返回纯 JSON。无需为了使用网页安装开发环境。

| 现在要做什么 | 从哪里开始 |
| --- | --- |
| 刚拿到一份作者稿 | [确认工作区并校验实际文件](#在源码目录使用) · [选择分支对照](#选择分支对照) |
| 查模板、字段、触发条件和默认值 | [从现有技能开始](#从现有技能开始) · [作者稿约定](#作者稿约定) · [JSON Schema](skill.schema.json) |
| 从零建稿，确认首击和末跳 | [冰环余响及预期结果](#一份可以直接验证的作者稿) |
| 改公共引用或本招的快照 | [雷云与原稿边界](#先核对补丁作用的对象) · [应用补丁和检查差异](#用补丁做小改动) |
| 核对续按、打空、格挡或打断 | [输入与反击](#输入打断和反击要分开验证) · [逐帧日志](#按帧验收) · [自定义用例与断言](#verify-的断言字段) |
| 追踪多个技能的叠层和引爆 | [公共状态与三招连用](#让多招读写同一个公共状态) |
| 生成运行数据、时间轴计划或试玩页 | [复核与导出](#复核与导出) · [游戏接入](integration.md) |

先确认拿到的是**当前已应用的稿件**。改稿前后使用相同的副本、库版本、输入和站位。只执行任务涉及的检查，命令与日志留在工作区。不能执行时指出尚未验证的内容。

## 在源码目录使用

在含 `package.json` 和 `packages/ai-tools/cli.ts` 的源码根目录使用 Node.js 22.12+。尚未安装依赖时运行 `npm ci`。编辑、校验、模拟无需构建。离线试玩与 `node examples/*.mjs` 依赖 `npm run build` 的产物。独立 Runtime 包可直接跑自带示例，本文的 npm 命令需要完整源码。`npm run -s battle --` 调用项目的技能工具，`-s` 去掉 npm 横幅，末尾的 `--` 把后续参数交给工具。可用 `npm run -s battle -- help` 查看当前命令。支持 `--json` 时优先用它读取结构化结果。

用 `$battlekit-design` 制作和调整技能，`$battlekit-extend` 接入游戏规则或敌方策略。单独下载的 AI Skills 包提供工作指引，不含命令行程序。若工具不自动发现 Skill，直接读取源码中的 `.agents/skills/battlekit-design/SKILL.md` 或 `.agents/skills/battlekit-extend/SKILL.md`。

以下以[灼锋突刺](../examples/scorch_thrust.json)为例。把路径换成实际待测稿件。检查退出码和 `ok`、`issues`，校验通过后先跑默认场景，再选能区分设计意图的对照。

```sh
npm run -s battle -- validate examples/scorch_thrust.json --json
npm run -s battle -- simulate examples/scorch_thrust.json --trace --json
npm run -s battle -- simulate examples/scorch_thrust.json --attack 0 --trace --json
npm run -s battle -- simulate examples/scorch_thrust.json --distance 8 --trace --json
```

[灼锋突刺](../examples/scorch_thrust.json)用 `cut.hit` 点亮刀光，`strike.applied` 后才给存活目标挂火。单靶 4.1 米默认 1 次接触、240 伤害。攻击归零后仍有 `hit`、`cue` 和 `blocked`，没有扣血和挂火。8 米打空，两者都没有。制作新招用 `HitEvent`，旧 `Damage` 留作兼容。带延迟回调的自定义命令见[灵火哨卫](../examples/wisp.json)。

### 选择分支对照

按设计目标选择能区分结果的场景。先验证实际文件，再在同一份稿件上改一个输入。具体命令和断言见[输入与打断](#输入打断和反击要分开验证)和[按帧验收](#按帧验收)。

| 要区分什么 | 怎样制造差异 | 核对什么 |
| --- | --- | --- |
| 接触与扣血 | 比较范围外、纯倍率攻击归零和正常攻击。含固定伤害时另选能完全吸收的条件 | 逐目标检查接触、实际伤害与表现。没有扣血不能直接判为挥空 |
| 是否进入下一段 | 换成不输入、临界点前后输入和正常输入 | 进入条件、首个实际事件、取消和收招。前段成功不保证后段也命中 |
| 多人反馈 | 保持施放不变，只改目标数量和位置 | 局部响应逐目标检查，镜头与短音按施放核对次数 |
| 独立时钟 | 在释放前后分别中断或取消 | 区分结束、残留、重复结算与日志截断。核对动作推进还需逐帧预览 |

## 从现有技能开始

先读真实作者稿和命令定义，再决定需要改的字段。`list`、`buffs` 和 `projectiles` 查源码内置库，无法读取另一个浏览器里保存的副本。

```sh
npm run -s battle -- list --json
npm run -s battle -- inspect ember_dash
npm run -s battle -- inspect ember_dash --json
npm run -s battle -- commands
npm run -s battle -- commands HitWindow --json
npm run -s battle -- commands HitEvent --json
npm run -s battle -- commands ActionSpeed --json
npm run -s battle -- simulate wind_draw --trace --json
npm run -s battle -- commands Buff --json
```

技能查询结果是作者稿。`simulate` 才会执行技能。以 `npm run -s battle -- simulate ember_dash --trace --json` 为例，默认 W17 首击 186，W32、47、62 各 18，W77 灼烧到期。若结果不同，先核对稿件、站位和公共库。

`commands addbuff` 可查到正式名称 `AddBuff`、字段和触发信号。查询忽略大小写，填写 JSON 时需使用正式名称。`inspect` 按时间和触发信号展示步骤，追加 `--json` 得到完整作者稿。

可复制 [焰影突斩](../content/skills/ember_dash.json) 为独立文件，修改顶层 `id` 和 `name`。例如把 `steps.strike.power` 从 `1.86` 改为 `2.10` 可提高首次斩击倍率。共享的灼烧倍率由 [burn.json](../content/buffs/burn.json) 的 `dotPower` 控制。仅想改变这次突斩施加的灼烧强度时，给 `steps.scorch` 添加 `"factor": 1.5`，单层每跳从 18 提高到 27，火球仍为 18。测试新文件时传入其路径，内置 ID 始终读取 `content/skills/<id>.json`。

| 设计意图 | 可阅读的内置 ID | 优先查看 |
| --- | --- | --- |
| 突进和连段 | `ember_dash`、`triple_slash`、`heavy_strike` | `Move`、`InputWindow`、`Transition` |
| 独立飞剑悬停、索敌和返回 | `returning_sword` | [投射物动作](projectiles.md)原型 `Returning_Sword`，角色只发射，命中事件写在动作内 |
| 由近及远再回收的环形冲击 | `pulse_ring` | [往返波环](projectiles.md)原型 `Arc_Ring`，每方向去重、按距离改变威力与减速 |
| 飞剑、追踪、落点 | `blade_fan`、`fireball`、`meteor_rain`、`orbit_blades` | [发射点、挂点和落点](projectiles.md)，`CapturePoint` 和 `SpawnProjectile` |
| 连锁、持续范围 | `chain_lightning`、`whirlwind` | `Chain`、`HitWindow.rehit` |
| 冻结、叠层、引爆 | `frost_nova`、`ignition` | `AddBuff`、`RemoveBuff`、`when` |
| 跨技能灼烧和提前结算 | `fireball`、`ember_dash`、`detonate` | `buffRefs`、`HitEvent.metric`、`SettleBuff` |
| 来袭与反击 | `counter` | `GuardWindow`、`parry.block`、`demo.incomingAt` |
| 先锁人再逐人落剑 | `marked_blades` | `find.each` 标记，`release.each` 发剑，`drop.hit` 才是接触 |

## 一份可以直接验证的作者稿

将下列内容保存为 `frost_echo.json`。起手 0.20 秒后出现半径 3.9 米的冰环，首次命中造成 120% 攻击伤害。命中留下印记，每隔 0.25 秒追加一次 25% 攻击伤害，共两次。印记本身不会冻结目标。

```json
{
  "version": 1,
  "id": "frost_echo",
  "name": "冰环余响",
  "icon": "frost_nova",
  "element": "ice",
  "description": "展开冰环，命中后留下冻痕，再追加两次冰伤。",
  "design": "F12 起判定四帧，直击扣血后施加私有印记，收招后仍结算末跳。",
  "duration": 36,
  "steps": {
    "cast": { "op": "Pose", "start": 0, "endExclusive": 20, "pose": "cast" },
    "ring": { "op": "PlayCue", "start": 12, "cue": "frost", "ticks": 18 },
    "pulse": { "op": "HitWindow", "start": 12, "endExclusive": 16, "shape": "circle", "radius": 3.9 },
    "strike": { "op": "HitEvent", "on": "pulse.hit", "power": 1.2 },
    "mark": { "op": "AddBuff", "on": "strike.applied", "buff": "chill" },
    "echo": { "op": "HitEvent", "on": "buff.chill.tick", "power": 0.25 }
  },
  "buffs": {
    "chill": { "name": "冻痕", "kind": "mark", "duration": 31, "interval": 15, "maxStacks": 1 }
  },
  "demo": { "frame": 13, "targets": 1, "distance": 2.4 }
}
```

```sh
npm run -s battle -- validate frost_echo.json --json
npm run -s battle -- simulate frost_echo.json --trace --json
npm run -s battle -- simulate frost_echo.json --frames 13
npm run -s battle -- simulate frost_echo.json --distance 8
npm run -s battle -- simulate frost_echo.json --targets 3
npm run -s battle -- simulate frost_echo.json --attack 100 --defense 100
```

| 场景 | 应看到的本地结果 |
| --- | --- |
| 默认单目标 | 命中 1 次，世界帧 12、27、42 分别扣血 120、25、25，合计 170，剩余 830 |
| 只运行 13 帧 | 执行世界帧 0 至 12，伤害 120，`finished=false` |
| 距离 8 米 | 命中 0、伤害 0、无印记 |
| 3 个目标 | 2 个目标进入范围，伤害合计 340 |
| 100 攻击与 100 防御 | 逐次取整为 60、13、13，合计 86 |

单层、无其他增减伤和护盾时，本地计算为 `round((attack × power + flat) × 100 / (100 + defense))`，有效伤害受剩余生命限制。`hits` 统计判定命中，周期扣血可增加 `damage`。统计值用于离线验证，未接入服务端。

## 先核对补丁作用的对象

| 从哪里读 | 实际会拿到什么 | 怎样改 |
| --- | --- | --- |
| `inspect ember_dash --json` 或 `content/skills/ember_dash.json` | `buffRefs: ["burn"]`，原稿没有 `buffs.burn` | 只加强本招的灼烧，给 `/steps/scorch/factor` 加 `1.5`。共享库保留原值 |
| `inspect lightning_storm --json` | `steps.cloud.projectile` 等于 `Storm_Cloud`，原型存在[公共库](../content/projectiles.json) | 改发射帧就改 `/steps/cloud/start`。改本招放电次数要先取得含原型的稿件 |
| `inspect … --linked --json` | 展开本稿引用的公共状态、投射物，保留 `demo`、说明和标签 | 可作为独立快照。`patch` 和 `diff` 也带 `--linked` 才能使用同样的路径 |
| 网页「AI 上下文」末尾的「当前技能」或「源文件 JSON」 | 已应用的稿件，通常已展开引用，可能含自定义 ID 和本机库修改 | 以拿到的对象为准。CLI 测试用实际文件路径。上下文里的公共库清单不在补丁根对象内 |

**展开不会把公共 Buff 改成私有状态。** 同名状态只能来自 `buffs` 和 `buffRefs` 中的一处。内联后 `scope` 仍为 `caster` 或 `target` 时，网页同步会影响其他引用者。投射物按技能内定义、`--projectiles` 指定的库、内置库的顺序查找。外部库只对这一次命令有效，查询、校验、模拟和交付时要一致。

例如，只让这一招的雷云放电三轮。把下列数组保存为 `storm.patch.json`。

```json
[
  {"op":"test","path":"/id","value":"lightning_storm"},
  {"op":"test","path":"/projectiles/Storm_Cloud/timeline/strike/repeat","value":6},
  {"op":"replace","path":"/projectiles/Storm_Cloud/timeline/strike/repeat","value":3}
]
```

```sh
npm run -s battle -- inspect lightning_storm --linked --json
npm run -s battle -- patch lightning_storm --linked --patch storm.patch.json --out artifacts/storm.json
npm run -s battle -- diff lightning_storm --linked --to artifacts/storm.json --json
npm run -s battle -- validate artifacts/storm.json --json
npm run -s battle -- simulate artifacts/storm.json --trace --json
```

差异应只有 `repeat`。默认 12 次命中、552 点变为 6 次、276 点，世界帧 32、50、68 各命中两人。若报「父级不存在」，核对实际输入里有无 `projectiles.Storm_Cloud`。已展开的网页原稿可直接贴这个补丁。快照仍保留原技能 ID，若要与原招并存，另改 ID、名称和说明。

`inspect` 与 `diff` 只写标准输出，不支持 `--out`。保存快照可以将 `inspect --linked --json` 的成功输出按 UTF-8 写文件。也可把空数组 `[]` 存为 `empty.patch.json`，执行 `npm run -s battle -- patch fireball --linked --patch empty.patch.json --out artifacts/fireball.skill.json`。`patch --out … --json` 的标准输出是 `out` 和 `changes` 摘要，作者稿在输出文件中。请用新的输出路径，已有的其他同名文件可能被替换。

## 用补丁做小改动

在未改过的「焰影突斩」上试[示例补丁](../content/patches/ember_dash.patch.json)。网页「JSON」面板全选替换后应只显示两条修改路径。按 `Ctrl+Enter` 应用。保存前可用工具栏撤销。若 `test` 报原值不符，重新读当前稿，包括副本 ID 和已改的参数，再生成补丁。

```json
[
  {"op":"test","path":"/id","value":"ember_dash"},
  {"op":"test","path":"/steps/strike/power","value":1.86},
  {"op":"test","path":"/steps/cut/radius","value":2.68},
  {"op":"replace","path":"/steps/strike/power","value":2.1},
  {"op":"replace","path":"/steps/cut/radius","value":4.1}
]
```

```sh
npm run -s battle -- patch ember_dash --patch content/patches/ember_dash.patch.json --out artifacts/expanded.json
npm run -s battle -- diff ember_dash --to artifacts/expanded.json --json
npm run -s battle -- validate artifacts/expanded.json --json
npm run -s battle -- simulate artifacts/expanded.json --trace --json
npm run -s battle -- simulate artifacts/expanded.json --distance 8.1 --json
```

原稿在默认三靶站位命中 1 人、240 点。新稿命中 2 人，首击合计 420，算完灼烧共 528，每个被击目标剩 736。8.1 米应当落空。`simulate ember_dash` 仍读取原稿。

补丁按顺序在副本上执行，通过校验才输出。限 `test`、`add`、`replace`、`remove` 共 256 项。JSON Pointer 最多 10 层，不能操作根或原型字段。新增字段用 `add`，缺少父对象时先添加父对象。数组尾插用 `/-`。路径段中 `~` 写 `~0`，`/` 写 `~1`。`diff` 整体替换数组且不生成 `test`，跨稿应用前要补原值检查。

## 作者稿约定

- 顶层 `job` 可选 `swordsman`、`assassin`、`archer`、`mage`。通用动作可以省略。角色、武器、挂点和动作示例见[职业技能表](skills.md#职业技能表)。
- 动作变速可写 `{"op":"ActionSpeed","start":0,"endExclusive":6,"rate":0.5}`。区间按动作帧计，世界仍以 60 Hz 推进。用 `simulate --trace --json` 对照事件的 `t` 和 `frame`。听风拔剑的首次命中应为 W16、F13。

### 时间与触发

- `ultimate: true` 标记奥义。`castMode` 可选 `charge` 或 `channel`。两者只提示玩家，输入和分支仍按动作帧判断。`EmitSignal.hudText` 最多 12 字，演武场只显示已经触发的消息。

- 顶层必填 `version: 1`、`id`、`name`、`icon`、`element`、`duration` 和 `steps`。`description` 写玩家感受到的效果，`design` 写时机、命中条件和取消策略。自定义技能不需要 `category` 或 `variantOf`。参考[逐招拆解](skills.md)。
- `steps` 是以步骤 ID 为键的对象，最多 192 步。技能、步骤、状态和位置名匹配 `^[a-z][a-z0-9_]{0,47}$`，避开 `constructor` 与 `prototype`。改名后更新所有引用，包括 `on`、`when`。表现字段填资源 ID，交图另附[特效包](resources.md)。
- 60 Hz，距离单位为米。`duration` 描述从起手到收招的 1～1800 个动作帧。`demo` 按相对起手的世界帧填写。初始定位 `frame` 和来袭 `incomingAt` 均须满足 `0 ≤ 帧号 < duration`，按键区间满足 `0 ≤ start < endExclusive ≤ duration`。这些跨字段限制由 `validate` 检查，确认 `ok: true`，只看 `schemaValid` 会漏掉它们。
- **收招后的效果也能查看。** 例如 `duration: 42` 时 `demo.frame` 最大为 41。若弹体在世界帧 52 落地，保持原来的动作长度，点时间轴标尺按 `End` 看结算，或用 `simulate 稿件路径 --frames 53 --trace --json` 检查到 W52。
- `commands <名称> --json` 的 `timing` 决定写法。区间填 `start` 和 `endExclusive`，结束帧不参与。`BeginStage` 只用 `start`。标注 `start | on` 的命令二选一，只有定时写法能加 `repeat` 和 `every`，重复多次必须填间隔。
- `on` 监听具体步骤 ID 发出的信号，`when` 在执行时检查条件，如 `target:burn>=2`、`!self:evade`、`var:combo>=2` 或本次施放已发生的 `cut.hit`。可用 `!`、`&&`、`||` 和括号组合，如 `target:burn && (!self:slow || var:combo>=2)`。全式最多 512 字符，状态和变量须有定义。`when` 不会延迟执行，也不会自动绑定上次命中的目标。
- 三连第二段用 `{"op":"BeginStage","start":24,"when":"follow.accept"}`。在同帧的定时步骤中先检查段入口，条件不满足立即收招，进入后重置取消权限。其他同批步骤按 `order` 再按步骤 ID 升序。同帧 `AreaQuery` 立即查询，`HitWindow` 在本帧移动和输入后判定。信号监听同步执行。详见[帧内顺序](runtime.md#时间和条件)。
- 提前允许走路或接招用 `AddCancelPoint`，每段分别设定。`ArmorWindow` 保护出手，若只保护强化分支可用 `when: "hold.accept"`。引导特效设 `bindCast: true` 随施法终止。分别测试无输入、移动、换招、冷却失败和被打断。

### 选人和结算

- [百影归鞘](../content/skills/phantom_dance.json) 同一名单每次取一人。用 `simulate phantom_dance --targets 1 --trace` 对比多人场景，只有一人时应提前回身，W53 触发 `duel`。逐次取走用 `consumeTargets: true`。
- [寒丝封阵](../content/skills/falling_knives.json) 的 `side_a`、`side_b`、`close` 使用 `segment`，`endPoint` 指向已记录的位置，`radius` 为半宽。用相同终点画出牵丝，并检查目标身上的叠层。

- 先选人再施放看[锁敌剑雨](../content/skills/marked_blades.json)。`FindTarget` 写入 `list`，本例 `find.each` 逐人标记。`TargetOperation` 日志的 `targets` 是读取时的完整有效名单。前 `maxTargets` 人触发 `release.each`，其余走 `release.rest`，无人走 `release.empty`。发射和接触要[分开计数](targeting.md#先试一遍锁敌剑雨)。
- 命中时监听 `pulse.hit`，实际扣血后监听 `strike.applied`。无事件目标的定时伤害显式填 `target: "self"` 或 `"nearest"`。支持 `element` 的普通命令、私有状态和投射物省略元素时继承技能，公共状态省略时默认 `physical`。
- `rehit: 0` 限制同一窗口或单枚普通投射物对每个目标命中一次。状态先到期再跳伤。「冰环余响」的私有印记在施加后第 31 帧结束，因此第 15 和 30 帧均可生效。同帧到期后重新施加会另起计时。

### 投射物

- `EndProjectile.launcher` 填本次施法的发射步骤 ID。用 `simulate spiral_shot --trace` 与 `simulate spiral_shot --no-input --trace` 对照，示例按下与自然到期分别在 W48 和 W83 结算。其他发射步骤、前一次施法的同名弹体都不受影响。

- 读角色技能用 `inspect returning_sword --json`，读原型用 `projectiles Returning_Sword --json`。`commands Projectile --json` 的 `actions` 才是弹体内命令表，含 `MoveProjectile`。弹体内 `HitEvent` 使用 `on: "hit"`，不要又在角色的发射步骤上重复结算。
- 原型内 `actions.wait.duration` 和 `actions.wait.steps.stay.endExclusive` 控制悬停，`actions.strike.steps.seek` 决定搜索与排序，`actions.strike.steps.cut.power` 控制倍率。测无目标、失锁、移动回收、打断与寿命。命中看实际扫掠。
- 斜落用 `motion: "fall"`，发射事件取 `anchor: "nearest"` 和 `endAnchor: "origin"`。提前预警参考 `meteor_rain`，用 `CapturePoint` 共享落点。实际接触看 `.hit`，自然到期或耗尽穿透看 `.expire`，被强制销毁不会派发到期事件。
- 独立计时参考 `lightning_storm`。雷云用 `contact: false` 和 `timeline.strike`，监听 `cloud.strike`，从 `anchor: "hit"` 重查目标。旧版 `interval` 与 `.pulse` 见 `sanctuary`。`onCancel` 与 `onInterrupt` 分别控制主动取消和被打断后是否保留弹体。
- 往返环用 `motion: "wave"`。`waveStart` 和 `waveEnd` 是近远半径，`radius` 为环带半宽。`waveMode` 支持 `out`、`in` 和 `return`，去回各判定一次。先看单独轨迹，再验证空心、折返点、移动目标和收招。详见[投射物约定](projectiles.md)。

## 输入、打断和反击要分开验证

- 先写玩家操作，再写可打断区间、保护区间和移动权限。参考 `heavy_strike`，同一个 `attack` 按钮可点按或按住。`holdTicks` 决定强化条件，`ArmorWindow` 决定是否保留出手。测试蓄力不足、刚好蓄满、出手前一帧和出手当帧受击。
- 若 `InputWindow` 步骤叫 `charge`，连续按满走 `charge.accept`，窗口自然结束仍未蓄满走 `charge.miss`。后者也包括完全没有续按。可在 `miss` 时为自己加[私有护盾](statuses.md#私有护盾的吸收量)，用 `when: "charge.accept"` 限制强化段。
- 续段用 `press`，确认后关闭自由移动。连段入口重置取消权限。持续行动看 `whirlwind`，施放后独立运行看 `orbit_blades`。可用 `GuardWindow` 的 `.block` 作反击条件，事件目标为攻击者。
- 技能文件里 `description` 写玩家操作和可见效果，`design` 记录区间、触发条件和取消策略。技能名和 ID 不必重复写进每段文字。

```sh
npm run -s battle -- simulate heavy_strike --no-input --incoming 36
npm run -s battle -- simulate counter --incoming 0 --trace
npm run -s battle -- simulate counter --incoming 29
npm run -s battle -- simulate counter --incoming 30
npm run -s battle -- simulate counter --incoming=-1
```

重击点按在霸体起始帧受击，仍会造成直击 94 和流血 36，共 130 点伤害。反击在 W0 和 W29 都应反斩 248，在 W30 主角受伤 85，无人攻击时双方无伤。`--no-input` 只关闭演示按键，`counter` 仍有默认 W18 来袭。要空放用 `--incoming=-1`。真实格挡监听此招的 `parry.block`，目标是攻击者。`combat.blocked` 只对应模拟来袭被拒绝，护盾吸收也能触发。

`demo.inputs` 供编辑器和默认模拟回放。演武场只读实际按键，连段要松开再按同一技能键。`G` 按装备的接招关系演示，不能代按续招或蓄力。新 ID 打开后先看所选名称，未装槽也可点技能名旁的「施放」。要绑定按键，进「键位」装槽并保存。站位不对时选中技能按 `R`，若设过固定参数则在训练设置里恢复推荐值。木桩下可按 `H` 或开启「按技能演示帧模拟来袭」，启用敌方 AI 时这两种模拟暂停。

## 按帧验收

`simulate` 适合先看实际轨迹。`--trace --json` 里 `t` 是世界帧，`frame` 是所属动作帧。动作停顿、跳转和收招后两者会不同。验证第 N 帧时给 `--frames` 传入 N + 1 的计算结果，例如检查 W17 用 `--frames 18`。

| 要核对什么 | 看什么 |
| --- | --- |
| 接触、扣血、状态 | 按 `t`、`step` 和 `target` 对照 `kind`。`hit` 是接触，`damage` 是实际扣血，`add` 是施加状态。`settle` 是结算说明，同笔扣血只计一次 |
| 名单和发射 | `targets` 核对名单与顺序。按发射步骤汇总 `spawn.amount`，全场累计看 `projectiles`。一条 `spawn` 可生成多枚 |
| 特效位置 | `kind: "cue"` 的 `cueX`、`cueZ` 是特效创建时的世界坐标。用 `projectileEnd` 查弹体结束点。`target` 可能仍是主角，见[表现日志](runtime.md#表现日志) |
| 自己挨打 | 看 `units` 中 `id=1` 的 hp，或 `verify` 的 `heroHp`。`counter --incoming 30` 的 `damage=0`，主角却只剩 915。`blocked` 也包含零伤和控制被拒绝，判断格挡要看 `reason="guard"` |
| 结束与截断 | 无意截断时检查 `finished=true`、`warnings=0` 和开启追踪后的 `traceDropped=0`。有 `--then` 时还要看 `sequence` 与 `uncast`。日志丢失不等于累计统计丢失 |
| 晚于收招的来袭 | 默认只等现有动作、状态、弹体和临时实体。`simulate counter --incoming 120` 在 51 帧结束，不会等到攻击。加 `--frames 121` 才会看到 W120 主角受伤 |

### verify 的断言字段

`frames` 在用例顶层填写，范围 1～36000，执行到世界帧 `frames - 1`。`expect` 至少填一个有限数值，支持以下 13 项。查 `finished` 或 `traceDropped` 请用 `simulate --trace --json`，把它们或 `frames` 放进 `expect` 都会报错。

| 要比较的量 | `expect` 字段 |
| --- | --- |
| 施放、接触与结算 | `casts` 施放次数、`hits` 接触次数、`damage` 对外扣血、`healed` 实际治疗、`kills` 击倒数、`blocked` 被拒绝次数（含零伤、控制被拒等） |
| 结束时生命 | `heroHp` 主角、`firstHp` 第一名敌人（#100，与选敌排序无关） |
| 弹体与临时实体 | `projectiles` 累计发射、`peakProjectiles` 同时在场峰值、`remainingProjectiles` 剩余弹体、`remainingEntities` 剩余临时实体 |
| 运行警告 | `warnings`，常规验收填 0 |

`events` 按顺序精确匹配各项给出的字段，中间允许出现其他事件。要排除额外命中，另断言命中数、伤害或生命。坐标取 JSON 日志原值，编辑器列表会四舍五入。下面最后一例把陨星设为单靶 2.4 米，验证弹体终点和爆炸特效重合。将数组保存为 `authoring.cases.json`，执行 `npm run -s battle -- verify authoring.cases.json --json`，预期 6 例通过。

```json
[
  {
    "id": "two_stages", "skill": "triple_slash", "frames": 100,
    "options": { "autoInput": false, "keys": { "16": ["attack"] } },
    "expect": { "hits": 3, "damage": 260, "warnings": 0 },
    "events": [
      { "kind": "input", "step": "follow", "t": 16 },
      { "kind": "damage", "step": "two", "t": 32, "target": 100, "amount": 94 }
    ]
  },
  {
    "id": "miss_first_follow", "skill": "triple_slash", "frames": 100,
    "options": { "autoInput": false, "keys": { "42": ["attack"] } },
    "expect": { "hits": 1, "damage": 72, "warnings": 0 }
  },
  {
    "id": "three_stages", "skill": "triple_slash", "frames": 100,
    "options": { "autoInput": false, "keys": { "16": ["attack"], "42": ["attack"] } },
    "expect": { "hits": 5, "damage": 590, "warnings": 0 },
    "events": [
      { "kind": "input", "step": "follow", "t": 16 },
      { "kind": "input", "step": "finish", "t": 42 }
    ]
  },
  {
    "id": "before_hit", "skill": "ember_dash", "frames": 100,
    "options": { "interruptAt": 17 },
    "expect": { "hits": 0, "damage": 0, "heroHp": 1000, "warnings": 0 }
  },
  {
    "id": "after_hit", "skill": "ember_dash", "frames": 100,
    "options": { "interruptAt": 18 },
    "expect": { "hits": 1, "damage": 240, "firstHp": 760, "warnings": 0 },
    "events": [{ "kind": "damage", "step": "dot", "t": 62, "amount": 18 }]
  },
  {
    "id": "impact_cue", "skill": "meteor_rain", "frames": 59,
    "options": { "targets": 1, "distance": 2.4 },
    "expect": { "projectiles": 1, "remainingProjectiles": 0, "damage": 228, "warnings": 0 },
    "events": [
      { "kind": "projectileEnd", "step": "rock", "t": 58, "x": -0.5, "z": 0 },
      { "kind": "cue", "step": "boom", "t": 58, "cueX": -0.5, "cueZ": 0 }
    ]
  }
]
```

- `skill` 填内置 ID 或**相对用例文件**的路径，如 `./my_skill.json`。每例从全新战场自动起手。更多组合见[内置用例](../content/cases/local.json)。
- `keys` 逐世界帧写当帧按住的语义键，未填帧视为松开。单独测试自己的输入时设 `autoInput: false`，否则会并入演示按键。只在 W16 续按能打出两段，共 260。漏掉 W16、只按 W42 时，第一段已收招，只有 72。保留 W16 再在 W42 续按，三段共 590。`hold` 按窗口内连续动作帧计，`press` 和 `release` 用 `bufferTicks` 缓存提前的按键边沿。
- `interruptAt` 在动作前强制打断，不扣血。`incomingAt` 在动作后模拟普通来袭。`face: -1` 可反向测试，`positions` 可传 `[{"id":100,"x":1.2,"z":0}]` 调整第一个敌人。用例的 `options` 也能设置 [场地与操控](runtime.md#场地与操控) 中的场地边界、速度、击退、碰撞半径、敌方攻击力和复活参数。CLI 模拟普通来袭的参数名是 `--incoming`。
- 不带文件的 `verify` 只跑内置用例。`validate all` 只查内置技能、公共 Buff 和投射物库。自定义稿要另传路径。目录校验会递归把 JSON 当技能读，避免把用例、补丁或 `.art.json` 放进待校验的技能目录。

## 让多招读写同一个公共状态

```sh
npm run -s battle -- buffs
npm run -s battle -- buffs burn --json
npm run -s battle -- validate buffs --json
npm run -s battle -- inspect fireball --json
npm run -s battle -- inspect fireball --linked --json
npm run -s battle -- commands SettleBuff --json
npm run -s battle -- simulate fireball --then ember_dash --then detonate --targets 1 --distance 4.1 --trace --json
```

每个公共状态只写在 `content/buffs/<id>.json`。文件名提供 ID，文件里直接写一个 Buff 对象。技能作者稿在顶层写 `"buffRefs": ["burn"]`，再在步骤中使用 `"buff": "burn"`。同一份作者稿的私有 `buffs` 与公共引用不可重名。CLI 每次读文件，修改已有定义后可立即重跑。新增内置状态或技能时，还要在完整工程的 `content/index.ts` 导入并登记，构建时会核对文件与登记表。

| 公共预设 | 叠层方式 | 默认攻击 100、目标防御 0 |
| --- | --- | --- |
| [灼烧 burn](../content/buffs/burn.json) | 同一施法者共享，上限 3 层，刷新到 60 帧 | 每 15 帧每层 18 |
| [中毒 poison](../content/buffs/poison.json) | 同一施法者共享，上限 5 层，每层独立存续 90 帧 | 每层按施加时刻每 15 帧扣 10 点毒素伤害 |
| [流血 bleed](../content/buffs/bleed.json) | 目标上的多名施法者共享，上限 8 层，刷新到 120 帧 | 每 30 帧每层 12 物理伤害 |
| [感电 shock](../content/buffs/shock.json) | 同一施法者共享，单层持续 361 帧 | 每 45 帧 8 点雷伤，单次施加共八次 |

四种持续伤害均可用 `dot` 标签统计，`category` 分别标识种类。看 `poison_mist` 的抛投与定点叠毒、`ignition` 的技能专属烬印与满层触发、`heavy_strike` 的扣血后流血、`chain_lightning` 的逐目标感电。眩晕、定身、沉默、易伤等按 [公共状态表](statuses.md) 取用。

| 要做的改动 | 修改位置与复核方式 |
| --- | --- |
| 调整全部灼烧 | 改 `burn.json` 的 `dotPower`、`interval` 或 `maxStacks`。用 `buffs burn --json` 查引用方，再逐一跑模拟 |
| 让某技能附加灼烧 | 使用 `AddBuff` 监听实际伤害的 `applied`，填写 `buff`。可用 `stacks` 指定层数、`factor` 改本次单层跳伤倍率 |
| 按层数增伤 | 在 [烈焰引爆](../content/skills/detonate.json) 的 `strike` 中看 `metric: "stacks"`、`perUnit: 0.2`、`cap: 3`。增伤系数为 `1 + min(统计数量, cap) × perUnit` |
| 改计数口径 | `instances` 数实例，`types` 按 `category` 去重，省略分类时按状态 ID 去重。可按 `buff` 或 `tag` 筛选。默认 `source: "own"` 只统计自己的层，`all` 可包含其他来源 |
| 把余下跳伤立即兑现 | 在主伤害的 `applied` 上配置 `SettleBuff`，选择 `buff` 或 `tag`，`stacks: 0` 消耗全部匹配层。复查 `kind: "damage"` 的实际扣血，避免把 `kind: "settle"` 的记录重复加进总伤害 |
| 只清除状态 | 用 `RemoveBuff`。可按 `source` 筛选并用 `stacks` 指定清除层数 |

共享范围由 `scope` 决定。`caster` 让同一施法者的多招共享一个目标上的状态，`target` 让多位施法者在同一目标上共享状态。每层伤害在施加时计算，`timing: "shared"` 共用首次施加的周期，`perLayer` 让各层分别跳伤。公共状态内置跳伤和表现，用 `interval`、`dotPower`、`dotFlat`、`tickCue` 设置。公共状态的技能回调仅保留 `buff.<id>.applied`，无需在每个技能里再写 `buff.burn.tick`。省略 `scope` 的旧版内联定义保持技能私有，仍支持周期与满层回调，例如上面的冰环与 [烬印引爆](../content/skills/ignition.json)。

每个 `--then` 接收一个内置 ID 或文件，**等上一招收招**且冷却等条件允许再施放。沿用首招的站位和命令行覆盖值，保留生命、投射物、击退和状态。每招从自己的起手重新计演示按键与来袭，`--incoming` 会对每招覆盖相对帧。用 `sequence` 核对实际起手。要验证 `AddCancelPoint` 提前换招或移动，需在演武场操作或让宿主在指定帧请求施放和移动。同名公共状态的编译后定义必须一致，混用旧快照和新定义可能冲突。

| 世界帧 | 单靶 4.1 米，攻击 100，防御 0 的默认轨迹 |
| --- | --- |
| 0、37、78 | 火球、突斩、引爆分别开始 |
| 38、53 | 火球爆破 157，附加 1 层灼烧，首次跳伤 18 |
| 54、68、83 | 突斩 186，灼烧刷新到 2 层，随后两次各 36 |
| 86 | 引爆按 2 层增伤至 140，提前结算剩余 2 跳共 72。总伤害 645，目标剩余 355，灼烧已清空 |

用同一条命令加 `--frames 55` 可停在叠层后，查看 `units[1].buffs` 的层数。单独运行 `simulate detonate` 可确认无灼烧时仍有 100 基础伤害。运行时包可直接执行 [连招示例](../examples/combo.mjs)，无需 npm 依赖。

给 AI 的修改指令可以这样写。

> 阅读 buffs burn 的引用方和三招原始作者稿。仅把焰影突斩本次施加的灼烧倍率调到 1.5，保留火球、公共定义和首次斩击。输出带 test 前置检查的 JSON Patch。验证单招和三招连用，给出改动前后的跳伤、引爆伤害和剩余生命。若没有运行工具，请明确列出待验证项。

对照答案为 `steps.scorch.factor=1.5`。把上面命令中 `--then ember_dash` 换成 `--then` 加新稿路径。首跳仍是 18，叠层后两跳各 45，最后直伤 140、提前结算 90。总伤害 681，剩余生命 319。若首跳也变成 27，请检查是否改了公共灼烧。

## 复核与导出

| 收件人要什么 | 交付物及限制 |
| --- | --- |
| 策划继续修改 | 原始作者稿和依赖，或已展开引用的可编辑快照。网页用「源文件 JSON」。自定义图片另附 `.art.json` |
| 同事直接试玩 | `play` 或网页「离线试玩 HTML」。先构建模板，可用 `--art` 嵌入本招引用的自定义图。打开后核对技能名并手动施放 |
| 完整运行时加载 | `export` 的精简 v1 JSON 或 gzip 压缩的 `.bytes`。不含 `demo`、说明和步骤标签，另存测试站位、输入和来袭 |
| 已有自己战斗的宿主 | `plan` 生成预编译计划，配套 `timeline.mjs`。只加载同版本可信计划，宿主负责能力声明与效果实现。见[游戏接入](integration.md) |

以下命令使用前面的 `frost_echo.json`。重新模拟压缩稿时补回单靶 2.4 米，预期仍是 170 点。`play` 使用构建出来的离线模板，改了运行时、试玩页或项目命令后要重新构建和导出。

```sh
npm run -s battle -- export frost_echo.json --out artifacts/frost_echo.json --json
npm run -s battle -- export frost_echo.json --out artifacts/frost_echo.bytes --json
npm run -s battle -- simulate artifacts/frost_echo.bytes --targets 1 --distance 2.4 --json
npm run -s battle -- plan frost_echo.json --out artifacts/frost_echo.plan.json --json
npm run build
npm run -s battle -- play frost_echo.json --out artifacts/frost_echo.play.html --json
```

- `validate` 用 Ajv 检查 Draft-07 结构，并检查链接、时序、引用和触发循环。看 `files[].file` 和 `issues[].path`，公共定义也可能列在 `definitions`。退出码 0 允许警告，1 是数据或文件错误，2 是用法错误。`--json` 下错误也写标准输出，先判断退出码再读数据。只有维护命令或字段定义时才需 `npm run -s battle -- schema --out docs/skill.schema.json`。
- `simulate` 沿用 `demo`，缺省为 3 个目标、3.7 米、攻击 100、防御 0。CLI 可指定 1～100 个目标，作者稿 `demo.targets` 和演武场上限 50。距离 0.5～12 米，CLI 攻防 0～100000。最多推进 36000 帧。
- `export` 默认是紧凑 UTF-8 JSON。`.bytes`、`.gz` 或 `--bytes` 生成相同内容的 gzip 流。CLI 单个压缩文件解压上限为 16 MiB。运行时 `decodeSkill` 和 `loadProgram` 接收自包含数据，解压前后上限均为 2 MiB。有外部引用的原稿先解析，再用 `linkProjectiles(author, projectiles, buffs)` 展开，字典见 Runtime 包的 `data/projectiles.json` 与 `data/buffs.json`。详见[运行时指南](runtime.md)。
- 交付说明写明改动文件和依赖、实际站位和输入、命中帧与伤害、对照结果、未验证项。若要求只返回可粘贴 JSON，保持该输出为纯 JSON。

在支持 `DecompressionStream` 的浏览器里，先确认自有导出文件的大小，再把它的 `ArrayBuffer` 交给下列函数。返回值与精简 JSON 对象一致，可继续传给运行时的 `compile`。

```js
async function readSkill(buffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const raw = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(raw).json()
  }
  return JSON.parse(new TextDecoder().decode(bytes))
}
```
