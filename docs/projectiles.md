# 独立投射物、发射位置和命中

## 朝向、索敌和挂点

发射原点和起射方向可以分开配置。起射方向 `aim` 默认沿施法朝向 `facing`，也可选最近敌人 `nearest` 或事件目标 `event`。展开角围绕起射方向分布。角色改为朝左时，同一枚弹的 X 分量镜像，Z 分量不变。已发射的弹体保留自己的方向，指定落点的弹体仍按起终点飞行。

- [追风箭匣](../content/skills/gale_quiver.json) 的 `echo` 监听 `summon.pulse`，用 `anchor: hit` 取弩台位置，用 `aim: event` 取当次目标。没有有效事件目标时不发射。弩箭在独立动作里锁定目标，`MoveProjectile` 的 `track` 配零转向限速可直接追击，目标死亡后重新索敌。
- [普攻 · 星引](../content/skills/staff_basic.json) 在挥杖前通过 `FaceTarget` 转身，再从杖尖向最近敌人发射。没有目标时仍能朝前出手。两颗星弹围绕瞄准线展开，飞行中按各自的角速度收束。
- [普攻 · 连珠](../content/skills/bow_basic.json) 把离弦光和触点反馈的指定对象设为 `shot:first`。出手光与发射同帧，`order` 排在发射之后。`.start` 在发射指令执行前派发，不能用它读取刚生成的箭。命中和扣血回调内优先读取本次撞击的弹体，其他时刻取同一发射步骤最近生成的在场弹体。
- 演武场里内置挂点会跟随角色显示比例。宿主提供的 `rules.socket` 使用世界坐标。高度仅影响表现，碰撞始终在 XZ 平面计算。

## 手动引爆与机关

[悬雷遥爆](../content/skills/spiral_shot.json) 把 `EndProjectile.launcher` 设为发射步骤 `fly`。再次按键时先结束该步骤的最后一枚在场箭，主动和自然到期都由 `fly.expire` 在箭的实际位置触发爆炸。示例 W48 遥爆，关闭自动输入改为 W83 到期。

[荆棘伏弩](../content/skills/thorn_trap.json) 用弹体上的时间点反复探查小圈，踩中才提前结束机关。大圈监听 `trap.expire` 并检查 `tread.hit`。无人踩中就自然消失，只有提前结束成功时才会通过 `spring.ended` 显示「机关合拢」。换招和受击时的保留规则仍由弹体定义决定。

## 从一张特效做成投射物

1. 在[特效库](resources.md)导入静态图、等格图集或多张序列帧，确认播放顺序。点「保存并新建投射物」。已保存的图片和内置投射物外观可点「用此特效新建投射物」。
2. 也可以直接打开「投射物库 → 新建投射物」。填写投射物 ID、名称和外观 ID。「选特效」能搜索本机图片与内置外观。三个输入框可直接粘贴字符串。投射物 ID 标识行为原型，外观 ID 标识图片，二者可不同。
3. 调整飞行模式、寿命、接触和取消策略。普通模式预览忽略碰撞造成的提前销毁。「独立动作」使用本地战斗规则测试索敌、命中和返程。暂停后拖动进度条，点「在 F… 添加时间点」，给它取名并设置重复间隔。命中、指定目标和落点需在技能场景里验证。
4. 点「保存投射物」。它独立保存在本机，可在「自定义」或「未发射」中找到。此步不创建技能，也不会向当前技能插入任何事件。编辑内置条目时先「另存为独立投射物」。
5. 选择要使用它的技能，在目标帧点「投射物库 → 插入发射事件」。也可在已有的 `SpawnProjectile` 填写投射物 ID，或点「从投射物库选择 → 替换当前发射」。只想先关联定义，可点「链接到当前技能」。修改内置技能会生成自定义副本，另点顶部「保存」保存技能。

### 什么会一起改变

- 初始库有 29 个独立定义，源文件为 [content/projectiles.json](../content/projectiles.json)。搜索支持名称、ID、外观、飞行模式与引用技能。列表兼容旧技能里的私有定义。同 ID 不同属性的条目分开显示并标记「同名」。
- 从库里「编辑投射物」会同步所有已链接的自定义技能。删除一个仍有技能监听的时间点会被拒绝。移除公共投射物前，须先在相应技能解除链接并保存。未被发射的技能内定义也会保留引用。
- 从技能里「编辑投射物定义」只修改此技能。第一次改变定义后自动解除链接，其他技能继续跟随库。选「编辑当前定义」或某个发射事件才会切回技能属性。旧稿和已内联定义的导入稿不会凭同名自动绑定。
- 发射步骤负责发射位置、对象、挂点、数量与落点。投射物负责运动、外观、寿命、接触与本地时间点。「独立动作」还可在投射物内编排锁定、命中请求和表现。需要额外控制、状态或二次发射时，可由技能监听信号。实际结算由项目的战斗规则负责。独立时间点能在角色收招后继续派发。
- 「导出投射物定义」生成 `{id, definition}`。多项用「导出自定义库」生成按 ID 索引的 JSON。两者均可「导入定义」。同名条目会建议新 ID，批量导入会先确认。独立库最多 512 项，合计 2 MiB，受浏览器本地存储配额限制。换设备时分别导出技能、投射物和[特效包](resources.md)。
- 源文件按 ID 查库，技能内 `projectiles` 的同名条目优先。导出的自包含技能与 `.bytes` 已有对应的投射物快照，可在没有编辑器本地库的环境加载。图片仍以 ID 传递，导出离线试玩时才嵌入用到的图片。

## 给投射物编辑独立动作

以[御剑归锋](../content/skills/returning_sword.json)为例。技能只编排角色姿势、F10 发射和 F10 开放移动与接招。删去姿势和取消点，只保留一次 `SpawnProjectile`，同一把剑仍能完成往返。行为数据在[投射物库](../content/projectiles.json)的 `Returning_Sword`，外观 ID 为 `jade_sword`。

### 在编辑器里改一次

1. 打开「投射物库」，搜索「归锋飞剑」，点「复制并编辑动作」。内置定义保持只读。已有自定义投射物点「编辑动作」。从空白制作时，点「新建投射物」，将「飞行模式」设为「独立动作」，再点「动作编辑」。
2. 点「悬停」，把动作时长 30 改为 45。原先铺到最后一帧的悬停区间会一起延长。拖动表现轨的菱形可调整蓄势特效的起点。点空白处回到动作设置。
3. 点「索敌追击」。在判定轨选「锁定敌人」，调整搜索半径和排序。在位移轨选「追踪」，修改速度、转向速度或接触判定。在「事件触发」点「命中事件」修改攻击倍率。这里触发的时间取决于实际接触，不能用固定帧代替。
4. 依次选「固定目标」「双方移动」「无目标」，播放或逐帧检查。固定目标在前方 6 米，纵深 −1 米。预览只有 1 帧发射动作，使用与试玩相同的模拟器。当前场景未进入某段或提前跳转时，时间轴仍允许编辑该段的其余帧。
5. 添加动作后，在前一段的「动作跳转」里选中新动作。单击「保存投射物」，然后插入其他技能或替换原发射。单独改某一招时，点技能发射事件下的「编辑投射物动作」，应用到当前技能并保存。此操作只修改技能快照，解除这份定义的库链接。

### 默认站位的三个时钟

「御剑归锋」演示将第一名敌人放在正前方 6 米处。技能面板的阶段按钮显示首枚投射物实际经历的动作。表中区间均含末帧。追击和归鞘的帧数会随位置变化。

| 动作 | 世界帧 | 投射物帧 | 动作内部 | 离开条件 |
| --- | --- | --- | --- | --- |
| 飞出 `launch` | F10～27 | F0～17 | F0 起沿发射方向 8 m/s，18 帧共 2.4 m | 到期转悬停 |
| 悬停 `wait` | F28～57 | F18～47 | 原地 30 帧，F6 播放蓄势 | 到期转追击 |
| 索敌追击 `strike` | F58～70 | F48～60 | F0 从剑的位置选取 8 m 内最近敌人，13 m/s 追击，F12 接触 | 命中、失锁或 72 帧到期转归鞘 |
| 归鞘 `recall` | F71～91 | F61～81 | 16 m/s 追踪本次施法者的实时位置 | 抵达或 78 帧到期收起 |

默认属性下只有追击段命中一次，`HitEvent` 的 `power=1.8`，本地规则扣 180 HP。改用 1 个目标、距离 12 米时，F58 找不到目标，F59 开始返回，F68 收起。出剑后可走动、接其他技能或受击。回收时不会把角色拉向剑，也不沿原路径倒放。总寿命 198 帧为兜底上限。

### 可移植数据约定

- `motion: "actions"` 需要 `startAction` 和 `actions`。动作 ID 在本定义内唯一。动作含 `name`、`duration` 和 `steps`。顺序由跳转决定，与 JSON 属性顺序无关。可有最多 32 个动作，每段最多 32 条命令，每招所有定义合计最多 1024 条。动作或命令 ID 以小写英文字母开头，可含小写字母、数字和下划线，最多 48 位。
- 每次进入动作从局部 F0 开始。先执行该帧的命令，再移动和扫掠，最后处理离开事件。相同时机按锁定、飞行控制、命中请求、表现、自定义信号的顺序执行。同类命令按 ID 排序。`next` 对应动作到期 `end`，`onHit` 对应接触 `hit`，`onLost` 对应追踪失锁 `lost`，`onArrive` 对应抵达 `arrive`。省略对应出口即结束投射物。当帧命中、失锁或抵达优先于到期。最多每个世界帧跳转一次，下一帧进入新动作。允许有环，`lifetime` 与场地边界始终有效，施法者死亡也会终止动作投射物。
- `MoveProjectile` 的区间为 `[start,endExclusive)`。`mode` 可填 `line`、`hover`、`track`、`return`。直飞沿当前朝向，未安排位移时悬停。同一帧只能有一条启用的飞行控制。追踪、返程的 `degreesPerSecond` 为 0 时直接朝向目标。返程只追本枚弹体的施法者，抵达当帧精确停在其 XZ 坐标，不作接触判定。
- `FindTarget` 按 `start` 锁定单个敌人，复用战斗层的 `candidates`、`target`、`compareTargets`。`range` 按 XZ 中心距离计算，`sort` 和 `targetRule` 传给选敌接口。有效锁定不会被路过的近敌抢走。目标死亡、越界或失效时，`reacquire` 默认允许重选。追踪时没有目标则触发失锁。
- `MoveProjectile.contact` 默认为关闭，投射物级 `contact: false` 会关闭所有段的接触。追踪只对锁定目标扫掠，直行与悬停按最早接触选出一人。每段接触一次就离开。独立动作不使用普通弹道的穿透参数。`HitEvent` 仅允许 `on: "hit"`，发送宿主结算请求。发射步骤仍对外广播 `.hit`，已有局部伤害时避免同时在技能重复结算。
- `PlayCue`、`EmitSignal` 选择 `start` 或 `on` 之一。后者可为 `hit`、`lost`、`arrive` 或 `end`。`EmitSignal.signal` 用自定义英文 ID，对外产生 `发射步骤ID.信号名`。不占用固定帧，也不用给监听器新增枚举。全程命名时间点 `timeline` 继续按整枚投射物的时钟运行。避开重名。外观与命令可使用项目特效 ID。
- 每枚投射物单独持有当前动作、局部帧和锁定目标，编译后的 `projectiles[id].actions[key].schedule` 以局部帧或事件为键，实例共享。`rules.hit` 收到的 `event.projectile` 有资源 ID、发射步骤、实例、动作、局部帧和接触时的弹体 XZ。结算仍使用原施法者的属性。只接入时间轴的宿主需自行实现这些命令，并在 `loadPlan` 时声明支持。运行时不解析编辑器库。

查角色、弹体和动作分别用三个入口。源码根目录首次执行 `npm ci` 后可直接运行下列命令。`inspect` 读技能 ID，`projectiles` 读区分大小写的原型 ID。`MoveProjectile` 等局部命令在 `commands Projectile --json` 的 `actions` 中查，字段和时机按这张表填写。

```sh
npm run -s battle -- inspect returning_sword --json
npm run -s battle -- projectiles Returning_Sword --json
npm run -s battle -- commands Projectile --json
npm run -s battle -- simulate returning_sword --trace --json
npm run -s battle -- simulate returning_sword --targets 1 --distance 12 --trace --json
```

从源码运行[动作示例](../examples/projectile-actions.mjs)前先 `npm run build`。在已构建的工程或独立 Runtime 包根目录运行 `node examples/projectile-actions.mjs`，允许选敌时命中一次、伤害 180，禁止选敌时命中 0。两种情况都应回到施法者身边。

## 往返波环

打开[回澜电环](../content/skills/pulse_ring.json)，选择「放出电环」，按 T 切换 XZ 顶视。F12 发射，投射物本地 F0 为首次模拟的帧。世界 F59 达到外缘，F60 开始回收，F107 结束。默认靶场命中 3 个目标各 2 次，共 750 点伤害。将角色移离发射点可改变回程扫过的目标。

| 字段 | 示例值 | 含义 |
| --- | --- | --- |
| `motion` | `wave` | 环带沿半径扫过目标，空心部分不会持续命中 |
| `waveMode` | `return` | 外扩后回收。`out` 只外扩，`in` 只内收 |
| `waveStart`、`waveEnd` | 0、4.5 | 近端与远端半径，单位为米，远端须大于近端 |
| `lifetime`、`turnFrame` | 96、48 | 总帧数、扩散帧数。0 表示自动分半，奇数帧时外扩多一帧 |
| `radius` | 0.14 | 环带半宽。完整环宽 0.28 米，碰撞还会计入目标的受击半径 |
| `followCenter` | true | 跟随角色、目标或动态对象并保留发射偏移。关闭或使用记录点可固定圆心 |
| `appearance` | `arc_ring` | 内置雷光环。可换成透明背景的正方形环形贴图或序列帧，图像外径随半径变化 |

默认 XZ 扫掠同时考虑圆心和目标在相邻两帧间的相对移动。每枚弹体对每个目标按去、回方向分别去重，波环不使用普通直线弹的 `pierce` 或 `rehit`。快速越过目标也会产生接触。使用 `contact: false` 时可只播放动画与时间点。

命中事件带有 `rangeRatio`。以接触时的目标中心到圆心的距离，在近端和远端间归一化并限制到 0～1。此例 `HitEvent.power=0.55`，`edgePower=0.9`，伤害系数从 55% 增至 145%。实际扣血后施加公共减速，`nearMoveScale=0.25` 将近端的 40% 减速缩到 10%，远端仍为 40%。该缩放用于单层移动状态。项目可用 `rules.waveSweep` 更换环带碰撞，或读取命中事件自行结算。

### 工程与 AI 读取

```sh
npm run -s battle -- projectiles
npm run -s battle -- projectiles Arc_Ring --json
npm run -s battle -- inspect pulse_ring --linked --json
npm run -s battle -- simulate pulse_ring --trace --json
```

接入自己的库时，把下面的文件名换成实际路径。用 `npm run build` 生成当前离线模板，未使用自定义图集时省略 `--art`。

```sh
npm run -s battle -- validate projectiles --projectiles my-projectiles.json
npm run -s battle -- simulate my-skill.json --projectiles my-projectiles.json --trace --json
npm run -s battle -- play my-skill.json --projectiles my-projectiles.json --art battlekit.art.json --out demo.html
```

`--projectiles` 接受网页导出的独立定义或库。它只对本次命令生效，优先级依次为技能内定义、命令行指定的项目库、内置库。加载项目源文件时先调用 `validateProjectileLibrary(projectiles)`，再用 `compile(linkProjectiles(author, projectiles, buffs))`。运行时只需读取编译结果。

## 调整陨星

用 [斜落示例](../content/skills/meteor_rain.json) 试改。选「陨星坠落」的「流星斜落」，在事件属性中改「前向偏移」「纵深偏移」「高度偏移 Y」。蓝色起点和俯角随之变化，橙色落点仍在预警圈中心。「顶视调整」可拖动蓝点和橙色手柄。拖共享落点会改写记录位置的步骤，所有引用它的事件一起移动。点「起点」或「落点」定位到这次预演对应的世界帧。

## 不需要预警的斜落

给技能增加如下发射事件。`projectiles` 下需要有同名定义，例如 `"Meteor_Fire_01": {"name":"坠星","motion":"fall","lifetime":40,"radius":0.36,"appearance":"orb"}`。

```json
{
  "op": "SpawnProjectile",
  "start": 19,
  "projectile": "Meteor_Fire_01",
  "anchor": "nearest",
  "forward": -2.8,
  "offsetZ": -1.25,
  "offsetY": 4.2,
  "endAnchor": "origin"
}
```

「坐标原点」选「最近敌人」，「落点原点」选「起点原点（不含偏移）」。发射时取一次目标位置，从朝向反向 2.8 米、负 Z 方向 1.25 米、高 4.2 米处生成，飞向该目标当帧脚下。水平距离约 3.07 米，向下约 53.87°。增大水平距离会变平缓。把前向和纵深都设为零即可垂直落下。`lifetime` 包含生成帧，40 帧从第 19 帧到第 58 帧，值为 1 时当帧落地。目标移开可躲避。

### 旧版直落稿

旧稿默认「沿用轨迹」，前向和纵深会让起点与落点一起平移。原来在施法者前方 5 米落地时，选「保留当前落点」可把 5 米同时存为落点偏移，再把起点前向改为 2.2 米、纵深改为 -1.25 米，仍落在前方 5 米。若点「改为落向原点」则会清除落点偏移，落回施法者脚下。两种操作都继续使用所选坐标原点。要跨帧锁定移动目标或提前预警，使用下面的位置记录。

## 提前预警

**先锁地、后发射**　[陨星坠落](../content/skills/meteor_rain.json)在起手时记录落点。离手音和压暗用 `when: "aim.captured"` 检查锁点是否成功。起手时没有活目标就不会播放，锁定后目标离开仍按记录点落下。

| 世界帧 | 斜落示例里的操作 | 影响 |
| --- | --- | --- |
| 0 | `aim` 用 `CapturePoint` 将最近敌人的位置存入 `impact` | `warn` 监听 `aim.captured`，以事件位置绘制预警 |
| 19 | `rock` 用 `anchor="point"` 和 `point="impact"` 加上发射偏移，`endAnchor="point"` 和 `endPoint="impact"` 指向同一位置 | 发射前目标已经移动也不会改变落点 |
| 58 | `impact` 监听 `rock.expire`，按 `anchor="hit"` 做一次 `AreaQuery` | `hit` 监听 `impact.hit`，逐目标提交命中事件，爆炸也从落点播放 |

默认站位下有一次弹体接触和三次范围接触，只有范围接触发出伤害请求，结果是三个目标各扣 228。要做一人一枚的即刻发射，可监听范围查询的 `.hit`，用 `anchor="hit"`、`endAnchor="origin"`。同一施法内重复写相同位置名称会覆盖上次记录。逐目标延迟落下时，可在命中事件中直接生成各自的弹体，分别持有起点和终点。

**逐枚发射、逐个预警**　[锁敌剑雨](../content/skills/marked_blades.json)的 `drop` 和 `warn` 都监听 `release.each`。先发射，再用 `order: 1` 播放预警。给 `PlayCue` 选择「指定对象」，填 `shot:drop` 并勾选「绑定弹体落点」即 `bindLanding: true`。每次取本次施法中该步骤最新的存活弹体，绑定后不会被下一枚替换。一次发射多枚只取最后一枚。

落点来自坠落弹体或指定了终点的抛物线弹体。预警最多保留 `ticks` 帧，正常落地当帧仍能显示，强制销毁立即撤掉。要让主动走位后留下的飞剑继续显示预警，可保持 `bindCast` 关闭。W16 出剑，W17 分别走位和打断，对照预警数量与 W39 的伤害。

## 参数约定

| 字段 | 含义 |
| --- | --- |
| `anchor` | `self` 施法者，`nearest` 最近敌人，`hit` 事件位置或事件目标，`world` 世界原点，`object` 指定对象，`point` 已记录位置 |
| `object` / `endObject` | 演武场主角为 `1`，敌人从 `100` 开始。`shot:fire` 表示本次施法由步骤 `fire` 最近生成的存活弹体。宿主可用 `rules.object` 优先解析任意对象键 |
| `socket` | 角色挂点名称。网页提供 `feet`、`chest`、`head`、`hand` 和武器挂点 `bow`、`dagger`、`staff` 的近似位置，`rules.socket` 可返回自定义世界坐标。挂点在取样时读取。找不到对象会跳过，无法解析的角色挂点会记录警告。已记录位置和世界原点忽略挂点 |
| `forward` / `offsetZ` / `offsetY` | 单位米。前向按施法当前面向镜像，世界原点使用绝对 X。Z 正向朝画面下方。Y 只影响表现。`fall` 无挂点且省略 Y 时用定义里的 `height`，默认为 2。要从已记录的高度直接发射可显式填 0 |
| `endAnchor` | `origin` 使用未加发射偏移的原点，包括已解析的挂点。也可独立选择另一种原点。落地高度为零。`auto` 保留原轨迹，坠落时在起点正下方着地，抛物线按速度发射 |
| `endForward` / `endOffsetZ` | 相对落点原点的水平偏移。与预警共用记录时应直接改记录位置，保持一致 |
| `motion` | `fall` 沿两点间直线加速下落，指定落点的 `arc` 按两点插值并附加弧高。这两种轨迹只在落地时检测 XZ，速度和散射不改变指定落点。`line`、`homing`、`orbit` 沿途扫掠，忽略落点字段。环绕通过发射时选定对象的位置加中心偏移跟随 |

普通到期和穿透耗尽能发出 `.expire`。命中、脉冲或时间点回调引起的强制销毁，以及独立动作弹体失去宿主（`ownerLost`），只留下带 `forced: true` 的 `projectileEnd` 记录，跳过后续飞行和 `.expire`。主动取消与强制打断的弹体策略见 [运行约定](runtime.md)。

## 资源名和宿主

「投射物 ID」是纯文本框。查找已有资源可点「从投射物库选择」。ID 区分大小写，最长 96 位，首字符支持中英文、数字、下划线，后续可加 `. - / : @` 和空格。末尾空格会原样保留，查表时应检查名称是否完全一致。保留 `__proto__`、`prototype` 和 `constructor`。资源 ID 只用于查表。

- 已有技能内 ID 直接复用，其次查独立库。两处均没有时，其他技能里存在唯一定义可复制一份，不会回写其他技能。多个来源有冲突时需先选用唯一的 ID。
- 全新 ID 会复制当前定义。点击「编辑投射物定义」修改飞行、持续时间和外观。直接改定义页的 ID 会同步更新本技能内所有引用。
- 游戏项目可以在加载时用 `compile(linkProjectiles(author, projectileRegistry, buffLibrary))` 只链接引用的项目定义，本地定义优先。先加载和验证，再复用程序。需要离开本机项目库时，使用带定义的稿件。改 ID 不会下载资源，具体模型和特效由渲染端决定。

参考 World 中可以接入项目对象及骨骼。坐标必须有限，角色挂点需能解析到 Actor。`object` 返回持续更新的对象可用作环绕中心。

```js
const rules = {
  object(key) { return sceneActors.get(key) },
  socket(actor, key) { return rigs.get(actor.id)?.worldPoint(key) },
}
const world = new World({ rules })
```

独立时间轴只负责调度。宿主自行处理记录位置、发射、到期和命中。详见 [接入指南](integration.md)。

## 投射物自己的时间轴

先区分两种时机。陨星要在**实际落地**时爆炸，监听 `rock.expire`。雷云要在**飞行到指定帧**时放电，在投射物定义里加命名时间点，再从发射步骤监听它。监听名称由当前文档生成。新增一次落雷、一段预警或第二段发射，都不需要登记新的命令或枚举。

### 抛出毒弹，在落点留下固定毒雾

打开[蚀骨毒雾](../content/skills/poison_mist.json)，选中「抛出毒弹」，切到顶视图。投射物 `Miasma_Orb` 从手部出发，落点取出手时施法者身前 3.2 米。修改「落点」的前向、纵深偏移可以改变投掷位置。飞行途中不触发接触命中，虚线显示落地后的参考范围。

落地时 `lob.expire` 触发「落地生成毒雾」，用事件位置 `hit` 生成第二个投射物 `Miasma_Zone`。它的速度为 0，时间轴从下一世界帧开始，每 15 帧发一次 `breathe`，共 5 次。每次由 `search` 在落点查询半径 2.5 米的敌人，`search.hit` 只给命中的敌人添加一层中毒。想加大范围时，同时调整「雾区范围」的判定半径和毒雾外观半径。

### 在网页里改一招

1. 选择「闪电风暴 → 放出雷云」。右侧「投射物时间轴」的六个菱形分别表示六次放电。拖动滑块预览首枚雷云，点击 `F17 ×6` 定位第一次落雷。
2. 展开「落雷索敌」，把次数改为 3。首次修改会得到自定义副本。默认训练站位下，六轮的 12 次命中、552 点伤害会变为三轮的 6 次命中、276 点伤害。
3. 要加预警，先拖到 F10，点「添加时间点」。填英文 ID `warn` 和名称「预警」，再点这一行的加号关联 `PlayCue`。默认坐标原点为事件位置。后续添加同类时间点只改配置即可。
4. 「监听事件」支持直接输入 `cloud.warn`，也可展开下方来源，按名称或 ID 搜索。改时间点 ID 会同步重写同一定义所有发射步骤的 `on` 和 `when`。删除前需先处理引用。
5. 从「陨星坠落 → 触发逻辑 → 爆炸范围」或后续的「坠星伤害」进入事件属性，点「事件触发」上方的「返回投射物」即可定位「流星斜落」。

### 数据和执行次序

[闪电风暴源稿](../content/skills/lightning_storm.json)在 `steps.cloud` 引用[投射物库](../content/projectiles.json)中的 `Storm_Cloud`。用 `npm run -s battle -- inspect lightning_storm --linked --json` 才能同时看到下面两部分。这是展开后的节选，省去了无关步骤和部分显示字段。要用补丁只改本招的放电次数，按[雷云补丁示例](cli.md#先核对补丁作用的对象)在同一份快照上修改。

```json
{
  "projectiles": {
    "Storm_Cloud": {
      "name": "游走雷云", "motion": "line", "speed": 1.45,
      "lifetime": 108, "contact": false,
      "onCancel": "keep", "onInterrupt": "keep",
      "timeline": {
        "strike": { "label": "落雷索敌", "start": 17, "every": 18, "repeat": 6 }
      }
    }
  },
  "steps": {
    "cloud": { "op": "SpawnProjectile", "start": 15, "projectile": "Storm_Cloud", "forward": 1.5, "offsetY": 2.65 },
    "scan": { "op": "AreaQuery", "on": "cloud.strike", "anchor": "hit", "shape": "circle", "radius": 2.35, "sort": "nearest", "maxTargets": 2 },
    "bolt": { "op": "PlayCue", "on": "scan.hit", "anchor": "hit", "cue": "lightning", "ticks": 14, "scale": 0.86 },
    "strike": { "op": "HitEvent", "on": "scan.hit", "power": 0.46 }
  }
}
```

- `cloud.strike` 由发射步骤 ID 和弹体时间点 ID 组成。`scan` 在这个点索敌，`scan.hit` 同时触发 `bolt` 的落雷表现和角色步骤 `strike` 的伤害请求。实际扣血后发 `strike.applied`。
- 时间点的 `start` 从每枚弹体第一次飞行的 F0 算起。每个世界帧移动并完成接触判定以后，再在当前位置触发对应事件。施法者的命中停顿不暂停弹体。飞行回调生成的子弹从下一世界帧开始飞行。
- 发射事件 `cloud` 在世界 F15 放出雷云。弹体本地帧为 F17、35、53、71、89、107，对应世界 F32、50、68、86、104、122。最后一次放电先于自然到期。穿透用尽、销毁或中断收回会停止剩余时间点。
- `contact: false` 跳过接触扫掠。时间点提供弹体位置，接收方用 `anchor: "hit"` 在该处重新选目标。没有预选敌人。下游命中后，事件点切换为被击目标，发射源仍可用于绘制电弧。
- `onCancel` 与 `onInterrupt` 分别控制主动取消和受击打断。设为 `keep` 时，角色可以走开、换招，雷云继续飞行。用 `PlayCue.bindCast` 控制随施法结束的表现。
- 同一投射物定义可被多个步骤复用。每枚实例独立计时，同一时刻的时间点按英文 ID 排序。每个监听者仍按命令的 `order` 与步骤 ID 排序。信号前缀取发射步骤 ID，所以同一定义的另一发射步骤 `echo` 产生 `echo.strike`。
- 一个定义最多 32 个时间点，ID 与步骤 ID 的格式相同，保留 `start`、`hit`、`expire`、`pulse`。次数为 1 到 64，多次需要正整数间隔。最后一次必须早于 `lifetime`。每招最多展开 1024 次。仅改名称不影响引用。
- 旧项目用的 `interval` 和 `.pulse` 仍可用，[回春结界](../content/skills/sanctuary.json) 仍按 24 帧周期选择友方治疗。若两种计时同时启用，会先触发脉冲再触发时间点，避免把同一份伤害接两次。

### 接入其他宿主

编译器把每个投射物的时间点一次展开为稀疏的 `program.projectiles[id].frames`。运行时与预编译计划共用这张表，每枚弹体按自己的本地帧查一次。运行时 `.bytes` 仍保留可编译的 `timeline`，会去掉只供阅读的 `label`。

`World` 已处理飞行、碰撞和派发。如果只集成 `Timeline`，在宿主弹体移动完成且仍存活时，遍历 `definition.frames?.[localFrame] ?? []`，对每个名称调用 `timeline.raise(cast, launchStep.id + "." + name, context)`。上下文提供弹体当前位置和来源。保留施法上下文直到最后一枚弹体结束。命中、到期和宿主自定义的真实战斗事件仍由宿主派发。这里实现单条本地时间轴，多个动作之间的任意状态切换仍属于项目行为。
