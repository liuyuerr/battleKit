---
name: battlekit-extend
description: 在 BattleKit 宿主或源码工作台接入自有战斗、选敌、碰撞、控制免疫、受击和命中结算，注册新命令、接独立 Timeline，或定制演武场敌方 AI、技能和键位。只用现有命令创作技能时用 battlekit-design。
---

# BattleKit 项目扩展

## 确认运行位置

- **源码根目录**有 `package.json` 和 `packages/runtime/project.ts`。Node.js 22.12+，首次用 `npm ci`。`npm run -s battle --` 后可直接接 CLI 子命令。执行 `examples/*.mjs` 或测试离线页面前先 `npm run build`。修改源码后重新构建，示例读取的是 `dist/`。
- **Runtime 解压根目录**有 `runtime/`、`data/` 和 `examples/`，可直接用 Node 跑示例。只在游戏里扩展时，在自己的项目入口注册或注入即可。需要让 CLI、编辑器和离线试玩也能识别时，改源码工作台并重新构建。
- **只有离线 HTML 或作者稿**时可用现有能力调整技能。自定义代码需宿主或源码接入。不要把脚本放进 JSON，也不要把修改压缩产物当成源码交付。

## 选择最小接入点

先看 `docs/integration.md` 的接入表和适用的示例。先记录基准，再改同一份稿件在同一输入下的行为。

| 需求 | 从哪里试 | 由谁决定 |
| --- | --- | --- |
| 接现有游戏或只要帧事件 | `node examples/timeline.mjs`、`docs/runtime.md` | Timeline 负责调度。宿主实现角色、碰撞、世界帧、命令、反馈和脱手实体 |
| 改公式、免控、受击和结算 | `node examples/integration.mjs`、`packages/runtime/rules.ts` | 单场用 `new World({ rules })` 或 `new Preview(skill, { rules })`。工作台默认值放在 `projectRules()`，显式传入的同名规则优先 |
| 项目选敌和排序 | `node examples/targeting.mjs`、`docs/targeting.md` | `rules.candidates` 返回本场角色，`undefined` 用默认池，`[]` 无人。`target` 筛资格，`compareTargets` 排序，扫掠按接触时间 |
| 宿主自有命令 | `node examples/host/demo.mjs`、`examples/host/project.mjs` | 先注册再编译。实测 `node --test examples/host/verify.mjs`。只在此处注册的 MarkEnemy 不会出现在工作台 |
| 飞行、挂点和碰撞 | `node examples/projectile-actions.mjs`、`docs/projectiles.md` | `object` 和 `socket` 给世界坐标。参考 World 用 XZ 判定。`overlaps`、`sweep`、`waveSweep` 可替换几何。仅换外观见 `docs/resources.md` |
| 对手或快捷键 | `docs/opponents.md`、`apps/playground/` | 策略和键位由试玩宿主维护。普通技能沿用作者稿 |

### 接入镜头和动作反馈

制作参数见 `battlekit-design` 与 `docs/ai.md`。宿主以 60 Hz 世界帧采样 `SceneDim` 和 `CameraShake`，暗化只覆盖背景，震动按轴叠到当帧基础相机，`punch=0.01` 表示推近 1%。`strength` 是归一化值，不能直接当作世界坐标。按一次施放及同一步骤合并屏幕效果，保留逐目标的命中特效。结束时移除偏移，取消时清理 `bindCast` 项。

独立 Timeline 已执行 `HitStop`，不要在宿主再停一次。冻结施法者动作采样，世界、受击、弹体和镜头继续。对照触发与未触发两种情况，核对施法者停留的动作帧、实际经过的世界帧和恢复操作的时机。需要独立受击方停顿时先确认项目规则，不能把黑幕或施法者停顿当成全局暂停。

## 改规则时只覆盖所需行为

- 只免击退，给 `rules.control(kind, target)` 加 `if (kind === 'push' && isElite(target)) return 'anchored'`。用项目已有的精英标识实现 `isElite`，其他情况返回 `undefined` 继续本地检查。宿主示例还拒绝 `pull`。按接入指南用正负 force、普通与精英两个目标对照位移，确认直伤、灼烧和牵引都保留。`positions` 只供 `Preview` 摆位，`World` 在施放前按宿主示例设置本场目标坐标。日志将推拉统称为击退，核对 `kind` 和位移方向。
- `rules.damage` 算护盾前金额。公共周期在施加时快照，提前结算只取余量。`rules.hit(event, local)` 可调用一次 `return local(event)`，或由宿主改生命并报告实际 `amount`。只记录返回 `{ status: 'ignored' }`，拒绝返回 `blocked` 和 `reason`。核对实际扣血、零伤、全吸收、死亡和末跳。参考护盾的 `value` 是每层吸收点数，`shield.amount` 记录本次吸收量。
- 状态与权限见 `docs/statuses.md`。`buff` 按定义拒绝，`locked` 替换 cast、walk、advance 的状态锁，检查 skill、basic、dodge。`reaction` 选 hit、flash、none，`interrupt` 决定普通受击打断，`cancel` 过滤主动换招和移动。另测死亡、强制打断和脱手后回调。格挡看防守方窗口的 `.block` 和攻击者，区分无敌、护盾与周期伤害。
- 选敌可用 `world.selectTargets`、`world.getTargetList` 或命令上下文的同名方法。对照无目标、重复、同分、死亡和重生。`TargetOperation` 的 `targets` 列出完整有效名单，实际发射量按步骤累加 `spawn.amount`。投射物用 `event.projectile` 定位实例与局部帧，检查往返去重、移动目标、`rangeRatio` 和角色重复扣血。
- 比对表现时开启 `visuals`，用 `world.onTrace` 读取 `cue` 的 `cueX`、`cueZ`。这是创建时的世界坐标，旧日志缺少时不要回退成 `target` 的坐标。参考渲染器用 `world.effectOrigin(effect)` 取当帧位置，旋风会跟随施法者。详见 `docs/runtime.md`「表现日志」。

## 注册、链接与交付

1. 注册工作台命令时参照 `packages/runtime/project.ts` 的 Summon，从 `./commands` 直接导入 `registerCommand`，避免从 runtime 总入口循环导入。声明字段、信号和同步处理器，只发声明的信号。延迟行为参考 `spawn`，不要缓存一次回调的上下文。注册改变后重新编译已有技能。
2. 项目库先校验。需要公共状态或外部弹体时用 `linkProjectiles(author, projectiles, buffs)`，再一次性编译并复用 Program。仅有 Buff 引用可用 `linkBuffs`。独立计划用 `npm run -s battle -- plan 文件 --out 输出.plan.json`。`loadPlan(plan, supported)` 只加载可信的同版本计划，显式列出宿主支持的命令，含弹体内命令。计划不带处理器。
3. 改了默认注册后检查 `npm run -s battle -- commands 命令名 --json`，用 `npm run -s battle -- schema --out docs/skill.schema.json` 同步。验证表单、AI 上下文、导入导出和离线试玩。只改宿主时不改公共 Schema。

内置命令参数类型由 `packages/schema/catalog.ts` 推导。独立时间轴只引入类型，保持构建依赖检查。组合条件的计划格式为 2，单条件仍为 1。参考场地和角色参数见 `docs/runtime.md` 的「场地与操控」。投射物、状态驱动、表现与日志按职责查 `packages/runtime/` 中的 `projectiles.ts`、`statusSystem.ts`、`output.ts`。

## 调整演武场

- `apps/playground/enemies/` 的 slash 和 bolt 控制单招。核对前摇、预警位置和真实出手帧。选招、走位、阵型放在 `enemy-ai.ts`，由 `Training` 第三个参数 `OpponentFactory` 注入，木桩不启动，切档或重置时停止旧策略。`threats.ts` 按动作与弹体规避，别读取玩家按键。
- 参考 World 显式开启 `enemyCasts`，用 `world.walk` 与 `world.cast(program, actor)` 保留冷却、动作锁、受击和阵营。验证默认木桩与 H、切档、复活和多人错峰。键位与连招改 `loadout.json`，检查 `shortcuts.ts` 和用户自定义配置。图标和 Tab 只选择技能。
- 跑 `npx vitest run apps/playground`，重新构建后按改动跑 `node scripts/enemies-browser.mjs`、`node scripts/controls-browser.mjs` 或 `node scripts/loadout-browser.mjs`。

按改动范围运行定向测试、`npm run check` 和 `npm run -s battle -- verify`。报告修改归属、复现输入、逐目标对照和未测环境。性能测量关闭 trace 与 visuals，注明步数和目标数，把逻辑与渲染分开。
