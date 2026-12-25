# BattleKit 0.14.1 · 动作技能设计与编辑框架

BattleKit 是面向 2.5D 横版动作的 Web 技能工作台，用一份可读的 JSON 描述动作、命中窗口、连段条件、投射物和状态。编辑器、命令行、独立演武场共用 60 Hz 的本地模拟。核心可脱离浏览器和渲染器运行。

**[在线编辑器](https://liuyuerr.github.io/battleKit/)** · **[在线演武场](https://liuyuerr.github.io/battleKit/play.html)** · [下载离线版](https://liuyuerr.github.io/battleKit/BattleKit-Offline.zip) · [技能组装图鉴](docs/images/gallery.png) · [实测数据](docs/performance.md)

在线版无需安装。选中技能后点右上角「试玩」，核对技能名，再点技能名旁的「施放」。编辑器中的自定义内容保存在当前浏览器，换设备或网址前请导出 JSON。下载离线包后解压，用桌面 Chrome 打开 `BattleKit.html` 或 `BattleKit-Play.html`。每个文件自带代码、图标和场景。源码构建后也能在 `dist/offline` 找到它们。

| 我想做什么 | 从这里开始 |
| --- | --- |
| 改一招并看到结果 | [第一次试用](#第一次试用)从焰影突斩开始，走到结算结束，对照 240 → 528 |
| 把网页里的技能交给 AI | [复制上下文与回贴](docs/ai.md#网页里交给-ai)说明补丁、完整技能和本地副本怎么用 |
| 让编程助手直接制作或扩展 | 在[源码目录](#使用源码)选[设计或扩展 Skill](#让-ai-设计和扩展)。AI 先读[技能制作指南](docs/ai.md)，需要验证时自行查[命令行手册](docs/cli.md) |
| 在自己的游戏中运行 | [接入指南](docs/integration.md)区分独立时间轴和完整战斗，列出两种包的运行入口 |

![网页编辑器](docs/images/editor.png)

## 四职业试招

![四个职业的角色、武器、普攻和 12 个技能槽](docs/images/jobs.webp)

第一次直接打开演武场从剑士开始。点左上角职业名切换剑士、刺客、弓箭手、法师或混搭。各职业有 10 个常规技、2 个奥义和 1 个独立普攻，另有通用反击，共 53 份可编辑示例。默认 `C`、`V` 放奥义，图标上的「蓄」为蓄力，「引」为持续引导，「连」可再按同一键接段。演武场左侧显示实际施放的技能、按键、进度和分支提示。[按键与技能对照](docs/skills.md#职业技能表) · [按模块查示例](docs/skills.md#按模块找示例)

| 职业 | 先试一招 | 再试一次 |
| --- | --- | --- |
| 剑士 | 按 `1` 听风拔剑，半速压剑、两倍速出刀 | 按 `G` 接环身剑阵、裂地重击 |
| 刺客 | 按 `X` 双月腾轮，观察空中三次轮切和落地扎刃 | 按 `3` 自动后翻散刀，烟中点 `K` 可提前翻出 |
| 弓箭手 | 轻点 `2` 弦月贯星 | 长按 `2` 至蓄满后松开，观察贯穿 |
| 法师 | 朝一列敌人按 `C` 日冕贯界，光束贯穿六次，远端日核炸开后扩束轰退 | 按住 `V` 星渊坍缩，看到「坠星就绪」后松开 |

右下角 `J` 是各职业的普攻，按住连续出招。`K` 闪避，`L` 反击。木桩模式可在格挡时按 `H` 模拟来袭。切换到混搭可继续使用原来的技能组合。编辑器搜索「动作变速」可找到各职业的倍率区间，选中时间轴的变速条可查看参数。青绿色斜纹表示慢放延长的动作帧，紫色表示停顿。聚焦时间标尺后按左右方向键可按世界帧逐帧检查。

打开「技能设计 → 组装拆解」能按模块定位步骤，比较当前参数与一次试改的实测结果。点「复制试改」会生成可撤销的自定义稿。[八个奥义](docs/skills.md#八个奥义) · [四条职业连招](docs/skills.md#用默认连招看跨技能组合)

## 第一次试用

1. 打开编辑器，默认停在「焰影突斩」第一次命中后的世界帧 23。此时应显示命中 1、伤害 186。点时间轴标尺再按 `End`，等灼烧结算完应为 240。按 `R` 从头播放，按空格暂停。
2. 保持默认站位，选时间轴的「扇形斩击」，把右侧半径从 2.68 米改成 0.3 米，命中和伤害都会归零。改成 4.1 米可击中两人。`Ctrl+Z` 可撤销，`Ctrl+Y` 重做。
3. 点时间轴的「查找事件」，搜索「斩击伤害」并回车，将倍率改成 2.1。半径为 4.1 时，两人合计 420。退出搜索，点一下时间轴标尺再按 `End`，看完每人 3 次 18 点灼烧，累计 528。点「战斗日志」可逐项定位到世界帧。也可在未修改的内置稿上一次[应用示例补丁](docs/ai.md#用补丁做小改动)。
4. 点右上「试玩」后核对所选技能名，再点技能名旁的「施放」。新副本可能还没装进技能栏，数字键会施放当前栏位的技能。想用键盘施放副本，可在「键位」中装备并保存。试玩使用真实按键，编辑器的临时训练参数和自动续按不会带入。要把改好的技能交给别人体验，选「导出 → 离线试玩 HTML」。
5. 演武场里用 `WASD` 或方向键移动，按图标上的键直接施放，蓄力或接段用同一个技能键。`J` 普攻（长按连击），`K` 闪避，`L` 反击，`I` 切换敌方 AI，`B` 显示判定，`R` 重置。点击图标、`Tab` 或 `Shift+Tab` 只改变选择，右下角的大按钮始终使用普攻。切换后按 `R` 可重新按预设布阵。

**保存**　自定义技能点顶部「保存」或按 `Ctrl+S` 后写入当前浏览器。保存成功后才显示「已保存至本地」。换浏览器、更换文件位置或清空站点存储，可能看不到原草稿。请导出「源文件 JSON」或「整个技能库」保留可编辑副本。导出运行时文件会移除 `demo`，因此其中不含预设输入和训练站位。

### 在时间轴调整命中反馈

「焰影突斩」默认在世界帧 **W17** 命中。「顿帧 → 命中停顿」持续 2 帧，「震屏 → 斩中」持续 9 帧。拖动条的右端改时长，选中右端按方向键可微调。紫色斜纹标出实际的动作停顿。走到 W18、W19 时动作仍在第 17 帧，镜头继续震动，W20 进入动作第 18 帧。停顿不占用技能的动作总帧数。

在「顿帧」轨道选中停顿事件，点「0.25× 慢看」可暂时隐藏震屏和特效，看清命中前后的动作。原速、循环和显示设置会在结束后恢复。也可以直接点「停住」「末帧」「恢复」核对世界帧和动作帧。网页「AI 上下文」可以展开[打击感制作指引](docs/ai.md#震屏黑幕和顿帧怎么选)，两种输出格式都包含这份指引。

切到「游戏」视角，选「震屏 → 斩中」，从 W17 连点两次「下一帧」到 W19。此时主角动作暂停，角色和远处背景一起向右回弹。改强度、方向、推近比例或持续帧数后会在当前帧自动试震，也可以点预览区的「试震」。调整时间轴高度时优先裁剪上下背景，空间太小时角色、间距和判定范围一起等比缩放。

编辑器游戏视角和试玩共用同一套横向镜头。主角在画面中间移动时镜头保持不动，靠近左右边缘才逐渐跟随。镜头移动时，地面、网格和角色同步平移。在编辑器按 `G` 打开网格，可以对照脚下坐标检查位移。

「显示设置 → 震屏与推近」只控制技能触发的镜头效果，默认开启，刷新后保留选择。新开的「试玩」会沿用该选择，已打开的试玩仍使用原快照。独立演武场默认跟随系统的「减少动态效果」，可以在「训练设置」里单独切换「震屏与推近」。XZ 顶视图保留手动平移和缩放，方便测量距离。

选中来源步骤，在「关联事件」里选触发点再添加命令，编辑器自动写入监听事件，无需手填。突斩的顿帧和震屏都监听 `strike.applied`。搜索这个信号可同时查看击退、灼烧、特效和音效。「触发逻辑」仍可按来源查看关系。

链形标记跟随预演，点选可编辑原事件。要改变触发时机，可点「查看触发源」调整来源，或更换「监听事件」。带锁的预演结果只读。虚线标记旁会注明未触发、已停用或未预演，位置仅供参考。多次触发时可点属性中的各个 W 帧逐次定位。「闪电风暴」的六次索敌可用这个方法核对。投射物动作编辑器内的 F 帧使用当前弹体动作自己的时钟。

## 0.14.1 更新

- **敌方 AI**　保留木桩，新增简单、中级、高级三档。按 `I` 切换，当前血量、站位和冷却都会保留。
- **[技能栏与改键](docs/opponents.md)**　12 个技能槽默认分为 `1 2 3 4 ~`、`Q E F`、`Z X C V` 三组。打开「键位」可拖放技能、改键并保存。`WASD` 移动，`J` 普攻，`K` 闪避，`L` 反击，`R` 重置。
- **战斗修正**　影遁反击从起手第一帧就能格挡。修复连续扣血时血条反复退回满血的问题，流血等持续伤害会从上一次的剩余血量接着扣。

### 试玩对手

从编辑器点「试玩」或直接打开[演武场](https://liuyuerr.github.io/battleKit/play.html)，在顶栏选择对手。

| 档位 | 行为 | 适合验证 |
| --- | --- | --- |
| 简单 | 原地警戒，靠近后抬刀 | 出手前摇、格挡反击、绕背 |
| 中级 | 沿 XZ 平面追击，进入近战距离出刀 | 走位、减速、定身、近身连招 |
| 高级 | 追击、近斩、定点落雷，尝试避开攻击 | 落点、范围技、打断、追踪弹与预判 |

默认使用「木桩」方便固定站位对照。切档保留站位、生命、状态、冷却、玩家动作和已发出的飞行物，结束上一档对手的动作并清除它的预警。按 `R` 重置战斗并沿用当前档位。启用 AI 时暂停 `H` 和演示来袭。按 `Esc` 打开「训练设置 → 技能抗打断」。默认「首刀保护」让每次施法扛一次近身斩，第二刀或落雷仍可打断。「练招保护」允许技能顶住连续斩击和落雷。「原规则」仅保留技能自身防护。三档都照常扣血。

[近身斩与落雷的时间轴、躲避逻辑和扩展方法](docs/opponents.md) · [近身斩预警](docs/images/opponent-slash.png) · [闪开陨星](docs/images/opponent-evade.png)

![高级对手锁定落雷位置，红圈逐渐填满](docs/images/opponent-bolt.png)

## 快速上手

- 想改独立飞剑，打开「投射物库 → 归锋飞剑 → 复制并编辑动作」。在同一套动作时间轴里编排飞出、悬停、索敌追击和归鞘。试试让角色在出剑后移动。飞剑会飞回角色当前的位置。[分段操作与数据](docs/projectiles.md) · [动作编辑器](docs/images/projectile-actions.png) · [追击画面](docs/images/returning-sword.png) · [XZ 接触判定](docs/images/returning-sword-xz.png) · [技能示例](content/skills/returning_sword.json)

- 顶部直接打开[特效库](docs/resources.md)或[投射物库](docs/projectiles.md)，查看总数、检索 ID、预览效果并跳到引用事件。默认有 28 个特效、11 个投射物外观、29 个独立投射物定义。
- 选「内置示例 → 裂地重击 → 技能设计 → 表现节奏」，点击 W23 看蓄满、W39 看举剑、W46 看接触，再前进到 W49 看下砸定姿和裂光。「显示设置」能单独关闭震屏与推近。[逐招对照帧](docs/skills.md#表现节奏) · [AI 制作提示](docs/ai.md#先做节奏再配表现) · [引擎接入](docs/integration.md#接入技能表现)
- 想从一张图做出可复用的飞行物，可以从「特效库 → 图片 / 图集」选择 [青莲图集](examples/art/lotus.png)，填 4 列、2 行、20 帧/秒，点「保存并新建投射物」。它可以先在库里独立编辑和保存，之后向任意技能「插入发射事件」。[选图与逐帧预览](docs/images/art-cells.png) · [投射物编辑](docs/images/projectile-editor.png) · [多资源网格](docs/images/art-grid.png)
- 选「回澜电环」按 T 可看空心环带先扩散再回收。移动可带动圆心，去回各判定一次。打开「投射物库 → 回澜电环 → 另存为独立投射物」可改成单向外扩或向内收缩。[游戏视角](docs/images/ring.png) · [顶视范围](docs/images/ring-xz.png) · [参数说明](docs/projectiles.md)
- [公共 Buff 库](docs/statuses.md)有 18 种状态。选「裂地重击 → 公共 Buff 库 → 眩晕 → 重击伤害 · 扣血后 → 添加至当前技能」可在自定义副本上验证打断。选「蚀骨毒雾」观察抛投、定点施毒和五层独立计时。切换到「技能专属」，搜索「烙印」即可查看三重烬印的叠层、引爆和清空事件。

- [四职业技能表、设计逻辑与取消帧](docs/skills.md)　打开「技能设计」，可跳到取消点、查看受击结果或把破空三连的任一段存为独立技能。[三个独立作者稿](examples/stages) · [分段操作截图](docs/images/stages.png) · [技能设置](docs/images/skill-panel.png)
- [导入美术资源](docs/resources.md)　点「特效库」导入 [青莲包](examples/art/lotus.art.json)，在表现字段直接填写 `fx/青莲_01`，或导入 [完整示例](examples/art/lotus.skill.json)。自定义图片与技能分开保存，导出的离线试玩页可带图。[特效 ID 输入框](docs/images/cue-text.png) · [特效库截图](docs/images/lotus-bank.png) · [施放效果](docs/images/lotus.png)
- 在「混搭」栏用 `1 → 2 → 3` 火球、突斩、引爆，`Q → E → E → E → F` 剑阵、三连、重击，`4 → ~ → V` 陨星、冰冻、毒雾。`~` 在数字 1 左侧，不用按 Shift。等下一键亮起再按。长按 `F` 24 帧强化，两种重击都从 F36 开始有霸体。`L` 反击在 F0～29 格挡，木桩模式按 `H` 模拟来袭。训练设置里可勾选「按技能演示帧模拟来袭」，默认关闭。
- 点「键位」把回春结界拖到一个槽位，点键帽改键，保存后就能使用。也可以按 `X` 施放闪电风暴。施法时按 `H` 模拟受击。试试出手前和脱手后的区别。[雷云截图](docs/images/storm.png)
- [技能库](docs/images/library-mobile.png)　内置示例在最上方，可全部折叠，展开后再按分类折叠。下方直接列出自定义技能。内置描述只读，点「复制编辑」或直接改任一参数即可创建[自定义副本](docs/images/copy-draft.png)。
- [切换技能](docs/images/save-dialog.png)　有修改时选左侧「是」保存，右侧「否」放弃，按 Esc 留在当前技能。顶部「刷新」重载程序，保留已保存的技能和特效。旧版改过的示例会作为自定义技能读取。
- [投射物时间轴](docs/projectiles.md)　点击「闪电风暴 → 放出雷云」编辑[弹体自己的放电节奏](docs/images/projectile-clock.png)，也能[新建命名时间点](docs/images/projectile-author.png)。点击「陨星坠落 → 触发逻辑 → 爆炸范围」可直接[返回投射物](docs/images/meteor-return.png)。

[毒弹抛投](docs/images/poison-throw.png) · [毒雾叠层](docs/images/poison-mist.png) · [烈焰引爆](docs/images/detonate.png) · [烬印进度](docs/images/ember-two.png) · [技能专属状态](docs/images/ember-library.png)

[公共状态与施加时机](docs/images/status-preview.png) · [特效清单](docs/images/effects-catalog.png) · [投射物清单](docs/images/projectile-catalog.png)

[三段连击实测](docs/images/triple-hit.png) · [格挡与反斩](docs/images/counter.png) · [离开施法位置后的落地爆炸](docs/images/meteor-hit.png)

## 两种游戏接入方式

技能作者稿用 `HitEvent` 发送带元素和倍率的命中请求。默认网页战斗接收事件，用生命、生命上限、攻击、防御四项属性完成验证。普通持续伤害只更新血条和轻量反馈。编辑器「训练参数」能切换霸体免控和伤害倍率，改变预览规则不会改动技能。旧 Damage 文件仍可使用。

从 GitHub 下载源码后，[安装依赖并构建](#使用源码)再运行下列示例。独立 Runtime 压缩包已带运行模块和数据，解压后可直接用 Node 运行示例。

- 已有战斗系统可直接消费 JSON，或使用构建后的独立时间轴 `dist/runtime/timeline.mjs` 和预编译计划。运行 `node examples/timeline.mjs` 查看不含生命属性的接入。
- 想使用网页参考实现可运行 `node examples/integration.mjs`，对照普通、霸体、双倍、只记录和自有结算五种行为。参考 [游戏接入指南](docs/integration.md)、[项目入口](packages/runtime/project.ts)、[属性](packages/runtime/attributes.ts) 与 [本地战斗](packages/runtime/combat.ts)。

## 让 AI 设计和扩展

只有网页或离线 HTML 时，点「AI 上下文」，把需求和当前稿复制给模型。拿到完整新技能后，点技能库「新建技能 → 导入 JSON」，粘贴内容或选择文件，核对预览后点「导入技能」。ID 重复会自动创建副本。修改当前技能的补丁贴到「JSON」面板。点「保存」保留结果。[AI 技能制作指南](docs/ai.md)介绍怎样排节奏、选重音、写提示词和对照试玩。

源码已包含两个项目级 Skill。做技能时先描述玩家操作和预期反馈，AI 交付前自行查[命令行手册](docs/cli.md)，用实际稿件验证。用编程助手打开含 `package.json` 的目录，按下面的例子提需求。未自动发现时可让助手直接读对应的 `SKILL.md`。单独的 AI-Skills 压缩包只带指引，解到同版本源码根目录，保留 `.agents/skills` 目录结构。

- [技能设计](.agents/skills/battlekit-design/SKILL.md)　`$battlekit-design 做一个火系突刺，接触就亮刀光，扣血后才挂灼烧，验证打空和零伤害。` [实测作者稿](examples/scorch_thrust.json)
- [设计经验包](docs/skill-craft-guide.md)　未指定风格时参考默认包。也可以[写自己的 Markdown](docs/skill-craft-guide.md#写自己的经验包)，让助手整包替换或只改一项偏好。网页用户可将风格说明贴进「AI 上下文」的需求框。
- [项目扩展](.agents/skills/battlekit-extend/SKILL.md)　`$battlekit-extend 让精英只免疫击退，保留伤害和牵引，用同一招对照普通和精英两个目标。` [仅免击退的示例](docs/integration.md#只让精英免疫击退) · [游戏自定义命令](examples/host/project.mjs) · [召唤命令示例](examples/wisp.json)

- [敌方策略](docs/opponents.md)　`$battlekit-extend 把高级敌人的落雷改成先锁定脚下，0.9 秒后才落地。预警和实际判定保持一致，验证走开、原地、打断三种结果。`

## 用顶视图核对碰撞

1. 在编辑器预览区左上点「顶视 XZ」或按 `T`，再点右侧判定区域旁的「定位」。默认的「焰影突斩」会停在世界帧 17。向右是 +X，向下是 +Z，两轴比例相同，单位为米。橙色扇形是当前范围，红圈是目标受击范围，金色外圈标记本帧实际命中的目标。累计命中和伤害显示在左下。
2. 拖方块调整尺寸，拖菱形调整夹角，拖橙点修改偏移。拖动角色本身修改训练站位，点「复位站位」可还原。拖空白处平移，滚轮以指针为中心缩放。点右侧最下方的取景框可完整查看当前可见范围，双击空白处或点缩放百分比复位。
3. 点「碰撞范围」旁的下拉箭头或「显示设置 → 碰撞显示设置」。可分别开关技能范围、角色受击圈、投射物和命中标记，填充调到 0% 可只看判定轮廓。`B` 是碰撞显示总开关，`G` 控制当前视角的网格。显示偏好单独保存在浏览器本地，不写入技能。
4. 选「仅当前帧」可逐帧检查判定窗口。「选中常显」会用紫色虚线保留所选步骤首次实际执行时的范围。「全部常显」同时展示各步骤，便于对比多段技能。点击右上「参考 F…」跳到对应世界帧，多个参考帧可用旁边的下拉按钮切换。未触发的分支没有参考范围。
5. 打开「陨星坠落」，点击「参考 F58」查看落地与爆炸，退一帧查看空中投影。青色实线表示弹体本帧扫过的范围，青色虚线表示空中位置。连锁技能每次搜索都以当时的起点画圆，连接线指向实际选中的目标。

[顶视命中示例](docs/images/xz.png) · [碰撞显示设置](docs/images/collision.png)

## 公共 Buff 和连招

点击顶部「公共 Buff 库」，切换到「连招验证」即可查看三段伤害和每一跳的剩余金额。内置的 [灼烧](content/buffs/burn.json) 由[追焰火球](content/skills/fireball.json)、[焰影突斩](content/skills/ember_dash.json)和[烈焰引爆](content/skills/detonate.json)共同引用。改一次周期伤害，引用该状态的技能会一起更新。已经修改过的旧技能保留原有私有定义，旧的灼烧时长补丁只调整数值，不会把私有状态转成公共状态。

在默认演武场按 `G` 连续使用上面三招。单目标、距离 4.1 米、攻击 100、防御 0、静止满血开局时，第 38 帧挂上灼烧，第 54 帧叠成两层。第 86 帧引爆的直伤为 140，提前结算两跳共 72，全程 645。演武场会保留当前站位和生命，目标数、移动及已有状态会影响结果。

在源码目录直接运行 `npm run -s battle -- simulate fireball --then ember_dash --then detonate --targets 1 --distance 4.1 --trace` 可逐帧核对同一场战斗。公共状态的引用、来源、计时、按标签计数与结算规则见[运行时文档](docs/runtime.md#公共-buff)。

## 验证灼烧叠层

在「焰影突斩 → 资源 → 灼烧」点「连放验证」，从下拉框选择目标。工具在独立战场用当前技能和训练参数连续施放三次，保留每次施放后的站位、血量、冷却和状态。编辑器的普通循环播放每轮重置现场，适合反复观察单次施放。

默认在世界帧 0、42、84 出招。目标 1 在第 17、59、101 帧分别叠到 1、2、3 层，每跳扣血 18、36、54。单次施放自然收招在世界帧 40，灼烧在世界帧 77 到期。若要提前移动，默认命中产生 2 帧停顿，动作帧 24 的取消点在世界帧 26 生效，从下一次输入就可以走或换招。在演武场可以等突斩冷却转好再按 `2`，每次间隔 0.7 秒到不足 1 秒，保持朝向并连续命中同一目标。

未改动的内置技能会随新版本更新。若你的 0.2.1「焰影突斩」改过范围或斩击倍率，仍在使用技能私有灼烧，可把[切换到公共灼烧的补丁](content/patches/ember_dash-public.patch.json)粘贴到该技能「JSON」页，核对差异后应用。它检查私有灼烧、跳伤和火花步骤，保留其他设置，并使用当前公共库里的数值。若还在使用更早的 78 帧版本，先应用[旧版灼烧时长补丁](content/patches/ember_dash-burn.patch.json)。检测到原值不符会中止，不会覆盖草稿。

[查看连放验证与结算区截图](docs/images/burn.png)

## 选人、排序和延迟出剑

在「锁敌剑雨」里选择「锁定后排」，点击「定位」再按 T。右侧列出本次选中的角色和顺序。将「目标排序」改成最近优先，再改「最多目标」，可以立即看到哪几个人入选。点击「读取 · 逐人落剑」查看分组和触发信号。第 0 帧选人，第 16 帧使用目标此时的位置，第 39 帧按实际落点判定。

- [目标列表与排序](docs/targeting.md) · [编辑器截图](docs/images/targets.png) · [顶视顺序](docs/images/targets-xz.png)
- 运行 `node examples/targeting.mjs` 查看同一份技能在默认、仇恨优先和空名单规则下的结果。项目可以独立替换候选来源、可选条件和优先级。
- 「环身剑阵」在第 14 帧出剑。按住方向键可以走过目标，也可以接其他技能。无输入时角色原地收招，四剑自行运行。对照「疾风旋斩」，整段旋转期间只能按技能轨迹移动，被打断时旋风停止。

## 调整斜落陨星

在演武场切换技能会保留实战位置。选中技能后按 `R` 重置到推荐阵型，F19 发射、F58 落地，推荐站位下造成 684 点伤害。若你固定了训练参数，先在训练设置点「恢复技能推荐值」，再「应用并重置」。

在技能库选「陨星坠落」，点「流星斜落」事件。右侧显示发射与落地帧、坐标、俯角。点「顶视调整」拖蓝点改起点，拖橙点改共享落点，切回游戏视角看高度。输入新的投射物 ID 可以复制当前定义并独立修改。详见 [坐标、挂点和资源引用](docs/projectiles.md)。

[斜落预览](docs/images/rain.png) · [顶视调整](docs/images/rain-xz.png) · [可编辑 JSON](content/skills/meteor_rain.json)

## 编辑与排查

- **时间**　时间轴可编辑区使用动作帧，上方播放条使用世界帧，均从 0 开始。命中停顿时动作暂停，世界帧、状态和投射物仍继续。动作结束后，标尺用 W 标注世界帧，斜纹区展示仍在结算的结果。锁定的「状态结果」「血量预演」由模拟生成，点击结果会定位来源与发生时刻。同一列多次扣血合并显示，可在战斗日志拆开看。
- **特效位置**　在「战斗日志 → 其他」找「表现」行，查看特效创建时的世界坐标 X、Z。导出的 [`cueX`、`cueZ`](docs/runtime.md#表现日志) 可用于[按帧验收](docs/cli.md#verify-的断言字段)。
- **操作**　可拖动时间轴块和边缘，框选、复制、粘贴、隐藏轨道或修改属性。关闭轨道会停用该轨道的事件。点击场景中的判定控制点可拖动范围，拖动角色可调整起始站位。`←` `→` 逐帧，按住 `Shift` 跨 5 帧，`G` 网格，`F` 专注，`N` 添加，`/` 帮助。
- **试验**　训练参数可改起始间距、攻防、目标数和生命、朝向、自动输入、来袭和打断帧。默认追踪延迟结算，复杂技能如显示「预演受限」，请在 CLI 用 `simulate --trace` 检查结尾和预算警告。
- **文字或视频**　在「视频参考」选本地文件，设定动作起点后逐项标记，再点「AI 上下文」输入需求。将生成的上下文交给 AI，新技能用「新建技能 → 导入 JSON」，修改补丁粘贴到原技能的「JSON」页，核对差异后应用。详见[可复制的提示词](docs/ai.md#网页里交给-ai)。本地工具没有自带模型、视频自动识别或上传功能。

## 内置技能与基线

四套技能与模块示例见[职业技能表](docs/skills.md#职业技能表)。下表节选自 [行为用例](content/cases/local.json)，使用各技能的 `demo` 和原始数值。总伤害为所有目标的实际扣血之和。点技能名查看 JSON，点「试玩」直接进入对应的训练场。本地版按图标标注的键施放，连段需要分次按键，蓄力需要长按。

| 技能 | 重点 | 判定命中 | 总伤害 | 演武场 |
| --- | --- | ---: | ---: | --- |
| [焰影突斩](content/skills/ember_dash.json) | 突进、扇区、命中停顿、灼烧 | 1 | 240 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=ember_dash) |
| [破空三连](content/skills/triple_slash.json) | 按提示分三次按 E，未接续时只有 72 | 5 | 590 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=triple_slash) |
| [裂地重击](content/skills/heavy_strike.json) | 按住 F 满 24 帧强化，含三次流血，点按共 130 | 3 | 1083 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=heavy_strike) |
| [七锋归一](content/skills/blade_fan.json) | 七剑分射、折返计数、会合后劈下巨剑 | 35 | 2399 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=blade_fan) |
| [追焰火球](content/skills/fireball.json) | 弹体接触 1 次，爆炸命中 2 人并附加灼烧 | 3 | 422 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=fireball) |
| [奔雷连锁](content/skills/chain_lightning.json) | 就近跳转，目标去重，随后感电八次 | 5 | 945 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=chain_lightning) |
| [疾风旋斩](content/skills/whirlwind.json) | 持续旋转，受击可打断，方向输入不取消 | 13 | 546 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=whirlwind) |
| [陨星坠落](content/skills/meteor_rain.json) | 第 0 帧预警，第 19 帧生成，第 58 帧落地，每个受伤目标扣 228 点 | 4 | 684 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=meteor_rain) |
| [锁敌剑雨](content/skills/marked_blades.json) | 选择最远三人，延迟按角色位置落剑，可躲避 | 3 | 360 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=marked_blades) |
| [环身剑阵](content/skills/orbit_blades.json) | F14 出剑，移动、接招或后续受击均保留飞剑 | 6 | 258 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=orbit_blades) |
| [蚀骨毒雾](content/skills/poison_mist.json) | 向前抛出毒瓶，落地后在固定范围每 15 帧施毒一次，共 5 轮 | 15 | 750 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=poison_mist) |
| [冰霜新星](content/skills/frost_nova.json) | 冻结到期碎裂 | 3 | 456 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=frost_nova) |
| [烈焰引爆](content/skills/detonate.json) | 自身爆发火环，命中时按灼烧层数增伤并结算余量 | 1 | 100 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=detonate) |
| [三重烬印](content/skills/ignition.json) | 持续施印，同一目标满三层时自动引爆并清空 | 6 | 510 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=ignition) |
| [影遁反击](content/skills/counter.json) | L 起手，格挡成功仅反击攻击者，无来袭则不扣血 | 1 | 248 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=counter) |
| [御剑归锋](content/skills/returning_sword.json) | 独立飞剑悬停后索敌，突刺命中后追随角色收回 | 1 | 180 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=returning_sword) |
| [回澜电环](content/skills/pulse_ring.json) | 跟随施法者外扩再回收，距离决定伤害和减速 | 6 | 750 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=pulse_ring) |
| [闪电风暴](content/skills/lightning_storm.json) | 雷云独立移动，六次重新查询最近两名敌人 | 12 | 552 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=lightning_storm) |
| [回春结界](content/skills/sanctuary.json) | 吸收 60 点，受击后实回 25 点 | 0 | 0 | [试玩](https://liuyuerr.github.io/battleKit/play.html#id=sanctuary) |

![独立演武场](docs/images/game.png)

## 使用源码

使用 Node.js 22.12 或更高版本，在含 `package.json` 的源码根目录执行。首次安装用 `npm ci`。下面这组命令会依次结束，能在没有 `dist` 的新工作区跑通。

```sh
npm ci
npm run -s battle -- help
npm run -s battle -- validate examples/scorch_thrust.json --json
npm run -s battle -- simulate examples/scorch_thrust.json --trace --json
npm run -s battle -- verify
```

灼锋突刺应在世界帧 17 扣 186，随后三跳各 18，最终 `hits=1`、`damage=240`、`finished=true`。最后一条跑内置行为库。自己的技能要传文件路径或[自定义用例](docs/cli.md#按帧验收)。

| 下一步 | 命令与产物 |
| --- | --- |
| 边改边看网页 | `npm run dev` 启动开发服务器，打开终端打印的本机地址。根页面是编辑器，`/play.html` 是训练场 |
| 运行 `examples/*.mjs`、导出离线试玩或接入游戏 | 先运行 `npm run build` 生成 `dist/offline`、`dist/runtime` 和 `dist/data`。再试 `node examples/local.mjs` 或 `npm run -s battle -- play examples/scorch_thrust.json --out artifacts/scorch.html` |
| 检查构建后的网页 | 构建后运行 `npm run preview`，或收藏本地文件 `releases/BattleKit.html`，构建成功后刷新原页面 |

`dev` 和 `preview` 只绑定本机，都会占用当前终端。另开终端执行 CLI，或按 `Ctrl+C` 停止服务。每次 `npm run build` 成功后，`releases/BattleKit.html` 和 `releases/BattleKit-Play.html` 都会同步 `dist/offline` 的同名文件。桌面版编辑器左上角的构建号可与构建日志末行核对。已导出的单技能 HTML 需要重新生成。

- `npm run verify` 运行单元测试、作者稿校验、行为用例、类型检查、构建和浏览器操作验证。`npm run measure` 在构建后测量。`npm run release` 依次执行两者并打包、检查独立压缩包。涉及浏览器的脚本默认通过 Playwright 启动本机 Chrome，可用环境变量 `PW_BROWSER` 指定已安装的兼容浏览器通道。
- 只做自定义技能时，单独存一份作者 JSON，直接传路径给 CLI 或从网页导入。要加入内置列表时再写 `content/skills/<id>.json`，文件名与 ID 保持一致，在 `content/index.ts` 导入并加入 `authors`，补充行为用例，核对图标、数量断言与默认键位。

| 目录 | 职责 |
| --- | --- |
| [packages/schema](packages/schema) · [Schema](docs/skill.schema.json) | v1 类型、命令字段、默认值与可用信号 |
| [packages/compiler](packages/compiler) | 校验引用和时序，将配置编译成按帧调度表与信号监听表 |
| [packages/runtime](packages/runtime) · [接入与语义](docs/runtime.md) | 固定步长、几何、输入、状态和本地结算 |
| [packages/ai-tools](packages/ai-tools) · [命令行手册](docs/cli.md) | 校验、补丁、差异、模拟、验证、导出与试玩 |
| [apps/editor](apps/editor) · [apps/playground](apps/playground) | React 编辑器、独立轻量演武场 |
| [packages/renderer](packages/renderer) · [美术说明](docs/art.md) | Canvas 角色、场景、特效和合成音效 |
| `dist/runtime` · `dist/data` | 独立 ESM 模块、类型声明、Schema、53 份 gzip 技能与紧凑 JSON 合集 |

## 部署静态网页

运行 `npm ci` 和 `npm run build:pages`，将 `releases/BattleKit-Pages.zip` 解压到静态站点根目录。`index.html` 是编辑器，`play.html` 是独立演武场。入口使用相对路径，项目子目录也可运行。保留 `offline/BattleKit-Play.html`，编辑器导出单技能 HTML 时会读取它。

本仓库把源码放在 `main`，网页放在 `gh-pages` 分支根目录。发布新版时，用新包里的完整文件替换发布目录，保留 `.nojekyll`，提交到 `gh-pages`。在仓库的 Settings → Pages 中选择从分支发布，指定 `gh-pages` 的 `/ (root)`。[GitHub Pages 配置说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 当前边界

本地训练场提供木桩、模拟来袭和三档敌方 AI，针对单人开放场地。正式游戏的地图寻路、仇恨和组队策略由项目接入。伤害公式用于验证命中、护盾和状态。没有服务器同步、对战回滚、反作弊、Godot 适配或 YouTube 平台接入。运行所需的示例和资源均随项目提供。浏览器性能结论限于 [报告中的实测环境](docs/performance.md)。
