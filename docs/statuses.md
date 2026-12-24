# 公共状态与战斗规则

网页演示按每秒 60 个世界帧运行。公共库包含 18 个可编辑的状态定义。下面的持续时间和数值属于演示项目，可以换成自己的数值表。技能只引用要施加的 ID，状态由战斗层持有，施法者走开、接招或结束动作后仍可生效。

## 从一招开始

1. 选择「裂地重击」，打开顶部「公共 Buff 库」，搜索「眩晕」。观察头顶的转星，切到「冰冻」可看冰封外观。
2. 在「施加时机」选择「重击伤害 · 扣血后」，点「添加至当前技能」。编辑内置技能会生成自定义副本，点「保存」后才会写入草稿。
3. 预览 F56，敌人同时处于眩晕和流血。改为点按时只会触发轻击分支。如果轻击也需要眩晕，选择「轻击伤害 · 扣血后」再加一条。相同时机已挂同一状态时，按钮可定位已有事件。
4. 选「狂暴」可在当前动作帧对自己施加。测试「减速」或「定身」时，在演武场切到中级，对追来的敌人施加状态，观察接近速度和恢复时机。给自己施加时用方向键移动。木桩保持原地。也可以用下文的测试脚本验证。

## 血条上的状态从哪里来

实色条立即显示当前生命。浅色段只标记实际扣除的生命，保留 3 帧，再用 9 帧缩短。每次伤害独立计时，流血、灼烧和连续命中都不会把上一段重新拉长。治疗会覆盖对应的浅色段，格挡与护盾完全吸收不产生扣血残影。

「公共 Buff 库」的「公共」页显示可跨技能引用的定义。「技能专属」页列出每个技能自己定义的状态，点击关联事件可以定位到时间轴。搜索「烙印」「烬印」或 `ember` 都能找到[三重烬印](../content/skills/ignition.json)的专属印记。要修改内置示例，先创建自定义副本。

血条的「烬印 2/3」表示同一个目标已有两层，第三层会立即触发引爆并清空。若此时中断施法，已挂上的两层仍会跳伤，到期消失。烈焰引爆只消费公共灼烧，不会消费烬印。

## 持续伤害

| 状态与定义 | 帧数和上限 | 一次施加的行为 | 示例 |
| --- | --- | --- | --- |
| [灼烧 burn](../content/buffs/burn.json) | 60 帧，3 层 | 每 15 帧每层 18% 攻击力的火伤。再叠层刷新时长，共用跳伤时钟 | [追焰火球](../content/skills/fireball.json) 和 [焰影突斩](../content/skills/ember_dash.json) 共享，可被 [烈焰引爆](../content/skills/detonate.json) 提前结算 |
| [流血 bleed](../content/buffs/bleed.json) | 120 帧，8 层 | 每 30 帧每层 12% 攻击力的物理伤害。多个来源共享层数上限与到期时间 | [裂地重击](../content/skills/heavy_strike.json) 轻重两种攻击都会施加，蓄满后跳伤也增强 |
| [中毒 poison](../content/buffs/poison.json) | 90 帧，5 层 | 毒素元素 `poison`。每层独立计时，每 15 帧造成 10% 攻击力的毒伤 | [蚀骨毒雾](../content/skills/poison_mist.json) 落地后每 15 帧重新查询雾内敌人，共 5 轮。离开后已有层数保留，无减速 |
| [感电 shock](../content/buffs/shock.json) | 361 帧，1 层 | 每 45 帧造成 8% 攻击力的雷伤，第 360 帧结算最后一次 | [奔雷连锁](../content/skills/chain_lightning.json) 每个实际受伤的目标各自感电 |

蚀骨毒雾在 F42、57、72、87、102 施毒。攻击力 100 时，单个目标吃满五轮的九次跳伤依次为 10、20、30、40、50、40、30、20、10，合计 250。各层独立计时，两次施放错开时，连放验证会分别显示当前总层数和本次实际结算的层数。

状态在施加帧开始，到期帧先移除，不再跳伤。单挂时跳伤次数为 `floor((duration - 1) / interval)`。毒、火、雷按施法者区分，流血按目标共享。网页参考实现会在施加时记录每层数值，后续增益变化不会追溯修改。周期伤害默认不触发受击动作和受击打断。元素可供宿主查询抗性，网页演示只有通用防御。

## 控制与行动权限

| 状态与定义 | 时长 | 施加后的行为 |
| --- | ---: | --- |
| [减速 slow](../content/buffs/slow.json) | 72 帧 | 行走速度降低 40%，重复施加刷新时间。技能自身位移距离不缩短 |
| [定身 root](../content/buffs/root.json) | 90 帧 | 禁止行走、闪避和自身位移，能原地普攻和施法。外部击退仍有效 |
| [沉默 silence](../content/buffs/silence.json) | 120 帧 | 禁止新放技能，允许普攻、闪避和行走。已经开始的动作可继续 |
| [眩晕 stun](../content/buffs/stun.json) | 60 帧 | 当场打断动作，禁止行动，头顶转星。结束后原动作不会续播 |
| [冰冻 freeze](../content/buffs/freeze.json) | 54 帧 | 冰封并暂停当前动作，解冻后可续播。[冰霜新星](../content/skills/frost_nova.json) 的到期碎裂是该技能私有逻辑 |

眩晕与冰冻会清除已有击退速度，持续期间拒绝新的推拉。它们不会暂停世界时钟、冷却和已脱手的投射物。眩晕中断动作后，投射物去留遵循各自的 `onInterrupt`。同名控制默认重新计时。不同状态分别到期，移除一个不会解除另一个。

## 增益与减益

| 状态与定义 | 时长 | 默认效果 |
| --- | ---: | --- |
| [狂暴 rage](../content/buffs/rage.json) | 180 帧 | 造成伤害提高 30%，移动速度提高 20% |
| [加速 haste](../content/buffs/haste.json) | 120 帧 | 移动速度提高 25% |
| [虚弱 weakness](../content/buffs/weakness.json) | 180 帧 | 造成伤害降低 25% |
| [易伤 vulnerable](../content/buffs/vulnerable.json) | 180 帧 | 每层受到伤害提高 10%，最多 3 层 |
| [减伤 protection](../content/buffs/protection.json) | 150 帧 | 受到伤害降低 25% |
| [重伤 wound](../content/buffs/wound.json) | 180 帧 | 受到的治疗降低 50% |
| [护盾 shield](../content/buffs/shield.json) | 180 帧 | 吸收 150 点伤害 |
| [霸体 armor](../content/buffs/armor.json) | 90 帧 | 拒绝新施加的推拉和上表五类控制，免普通受击打断。仍可受伤、死亡或被强制打断 |
| [无敌 invulnerable](../content/buffs/invulnerable.json) | 45 帧 | 免疫伤害，拒绝敌方追加状态。不会主动清除已有状态 |

## 私有护盾的吸收量

在参考战斗中，`kind: "shield"` 的 `value` 是**每层能吸收的伤害点数**。成功施加或叠层时，盾量按 `round(value × 当前层数)` 重算。单层 100 点盾受到 125 点有效伤害会吸收 100，生命只扣 25。公共护盾的 150 点是那份资源的配置。

给技能加一层 100 点私有盾，可把下列两项合入原稿对应的 `buffs` 和 `steps`。保留其他字段，`iceward` 不再写进 `buffRefs`。

```json
{
  "buffs": {
    "iceward": { "name": "霜甲", "kind": "shield", "value": 100, "maxStacks": 1, "duration": 60 }
  },
  "steps": {
    "ward": { "op": "AddBuff", "start": 0, "buff": "iceward", "target": "self" }
  }
}
```

验算时让来袭伤害大于盾量，检查 `shield.amount` 和后续 `damage.amount`。默认来袭 85 点，全吸收只能证明盾量至少 85。可先运行 `npm run -s battle -- simulate sanctuary --incoming 16 --frames 17 --trace --json`。回春结界的私有盾为 60 点，F16 先吸收 60，再扣 25，主角剩 975。限定到 F16 可排除后面的回血。

## 作者与宿主约定

`buffRefs` 在作者文件中引用公共定义，链接后输出的单技能 JSON、计划和字节文件包含所需定义。要给[裂地重击源稿](../content/skills/heavy_strike.json)的蓄满攻击加眩晕，把下面的字段合入原稿，保留其他步骤。

```json
{
  "buffRefs": ["bleed", "stun"],
  "steps": {
    "apply_stun": { "op": "AddBuff", "on": "massive.applied", "target": "hit", "buff": "stun" }
  }
}
```

- 用网页「AI 上下文」或 `inspect heavy_strike --linked --json` 时，先检查 `buffs`。若已有 `buffs.bleed`，保留它，只新增 `"buffRefs": ["stun"]` 和 `steps.apply_stun`。已有其他引用时追加缺少的 ID。重复声明同一个状态会在链接时被拒绝。`scope` 为 `caster` 或 `target` 的内联定义仍然共享，修改前核对网页列出的受影响技能。见[原稿与快照](cli.md#先核对补丁作用的对象)。
- `massive.applied` 需要实际扣血。被格挡或护盾全部吸收时不会触发。毒雾直接使用 `search.hit`，范围内即生效，不需要先扣血。
- `actionType` 缺省为 `skill`，普攻用 `basic`，闪避用 `dodge`。宿主可用 `rules.locked(actor, action, program)` 替换行动权限检查，用 `rules.control` 和 `rules.buff` 拦截控制、状态施加。返回非空原因会产生 `blocked`，返回 `undefined` 继续执行本地检查。
- 属性变化用 `kind: "stats"` 和每层增量 `moveRate`、`dealtRate`、`takenRate`、`healRate`。同类增量相加后再加 1，结果最低为 0。攻击方加成和受击方加成相乘，随后应用防御。`rules.moveSpeed` 可调整默认行走倍率，`rules.damage` 与 `rules.hit` 可接入项目自己的结算。
- 完整源码中执行 `npm run -s battle -- buffs` 查引用，`npm run -s battle -- verify` 重跑技能用例，`npm test -- tests/status-library.test.ts` 检验行动权限、免疫与跨版本兼容。更多说明见 [接入方式](integration.md)、[运行时约定](runtime.md) 和 [命令行手册](cli.md)。

控制的分类可对照 [《英雄联盟》控制效果](https://wiki.leagueoflegends.com/en-us/Ground)，状态的时长和层数可对照 [《激战 2》异常状态](https://wiki.guildwars2.com/wiki/Conditions)。本页中的权限和数值是 BattleKit 示例的取舍。
