import '../runtime/project'
import {
  CUES,
  APPEARANCES,
  ART_ID_PATTERN,
  ELEMENTS,
  FLIGHTS,
  PROJECTILE_EVENTS,
  PROJECTILE_OPS,
  type ProjectileOp,
  type ProjectileStep,
  INPUTS,
  POSES,
  SHAPES,
  STATUSES,
  TARGETS,
  TARGET_SIDES,
  TARGET_SORTS,
  type BuiltinOp,
  type Field,
  type StepFields,
  type Op,
  type Operation,
} from './model'
import { operationTable } from '../runtime/commands'
export { isExtension } from '../runtime/commands'
export { TRACKS } from './model'

export const ID_PATTERN = '^[a-z][a-z0-9_]{0,47}$'
export const DEFAULT_SHAKE_STRENGTH = 0.2
// Resource names can come from an engine asset registry. They are never opened as files.
export const PROJECTILE_ID_PATTERN = '^[A-Za-z0-9_\u3400-\u9fff][A-Za-z0-9_.:@/ \u3400-\u9fff-]{0,95}$'
export const isProjectileId = (s: string) =>
  new RegExp(PROJECTILE_ID_PATTERN, 'u').test(s) && !['__proto__', 'constructor', 'prototype'].includes(s)
export const isId = (s: string) => new RegExp(ID_PATTERN).test(s) && s !== 'constructor' && s !== 'prototype'
// Keep literal field names for the compiler without keeping catalog data in timeline.mjs.
type Keyed<K extends string> = Field & { key: K }
type CoreField = Keyed<keyof StepFields>
type CoreOperation = Omit<Operation, 'fields'> & { fields: CoreField[] }
export const n = <K extends string>(
  key: K,
  title: string,
  value: number,
  min: number,
  max: number,
  step = 1,
  unit = '',
): Keyed<K> => ({ key, title, type: 'number', default: value, min, max, step, unit })
const label = (values: readonly string[], names: string) =>
  values.map((v, i) => [v, names.split('|')[i]] as const)
const choice = <K extends string>(
  key: K,
  title: string,
  options: readonly (readonly [string, string])[],
  def = options[0][0],
): Keyed<K> => ({ key, title, type: 'choice', default: def, options })
const art = <K extends string>(
  key: K,
  title: string,
  options: NonNullable<Field['options']>,
  def = options[0][0],
): Keyed<K> => ({
  key,
  title,
  type: 'text',
  options,
  default: def,
  pattern: ART_ID_PATTERN,
  hint: '输入项目资源 ID，或从建议选择内置资源。可先填写，再到特效库导入同名图片。',
})
const ref = <K extends 'buff' | 'projectile'>(key: K, title: string): Keyed<K> => ({
  key,
  title,
  type: key,
  default: '',
  required: true,
  pattern: key === 'projectile' ? PROJECTILE_ID_PATTERN : ID_PATTERN,
})
const id = <K extends string>(key: K, title: string, value: string): Keyed<K> => ({
  key,
  title,
  type: 'text',
  default: value,
  pattern: ID_PATTERN,
  required: true,
})
export const ELEMENT_LABELS = label(ELEMENTS, '火焰|寒冰|雷电|疾风|物理|暗影|毒素')
export const ELEMENT_COLORS: Record<string, string> = {
  fire: '#ff8c44',
  ice: '#58ccef',
  lightning: '#9390ff',
  wind: '#39d6b0',
  physical: '#a9c6ee',
  shadow: '#d08af4',
  poison: '#9de44b',
}
export const INPUT_LABELS = label(INPUTS, '技能键|按住技能键（旧版蓄力）|闪避 K')
const target = (def = 'hit') => choice('target', '作用对象', label(TARGETS, '施法者|事件目标|最近敌人'), def)
const anchors = [...TARGETS, 'point', 'world', 'object'] as const
const anchor = (def = 'self') =>
  choice('anchor', '坐标原点', label(anchors, '施法者|事件位置|最近敌人|已记录位置|世界原点|指定对象'), def)
const point = { ...id('point', '位置名称', 'aim'), required: false }
const object = {
  key: 'object',
  title: '对象 ID',
  type: 'text',
  default: '100',
  hint: '演武场主角为 1，敌人从 100 开始。可用 shot:事件ID 绑定本次施法最近生成的存活弹体，或使用项目对象键。',
} satisfies CoreField
const socket = {
  key: 'socket',
  title: '挂点名称',
  type: 'text',
  default: '',
  hint: '留空使用默认原点。可填 head、chest、hand、feet、bow、dagger、staff 或项目挂点名。',
} satisfies CoreField
const offsetY = n('offsetY', '高度偏移 Y', 0, -24, 36, 0.1, 'm')
const element = () => choice('element', '元素', ELEMENT_LABELS, 'physical')
const offset = [n('forward', '前向偏移', 0, -15, 15, 0.1, 'm'), n('offsetZ', '纵深偏移', 0, -8, 8, 0.1, 'm')]
const movement = [n('distance', '前进距离', 2, -16, 16, 0.1, 'm'), n('depth', '纵深位移', 0, -8, 8, 0.1, 'm')]
const list = { ...id('list', '目标列表', 'targets'), required: false }
const selection = [
  choice('side', '目标阵营', label(TARGET_SIDES, '敌方|友方（含自身）|全部')),
  { key: 'excludeSelf', type: 'boolean', title: '排除自己', default: false },
  choice(
    'sort',
    '目标排序',
    label(
      TARGET_SORTS,
      '距离从近到远|距离从远到近|生命值最低|生命值最高|生命比例最低|生命比例最高|保留候选顺序',
    ),
  ),
  {
    ...id('targetRule', '项目选敌规则', ''),
    required: false,
    hint: '可留空。由项目的战斗接口读取，如 boss_first。演武场默认按上面的设置选取。',
  },
] satisfies CoreField[]
const volume = [
  anchor(),
  point,
  object,
  choice('shape', '区域形状', label(SHAPES, '矩形|圆形|扇形|连线')),
  {
    ...id('endPoint', '连线终点', 'aim'),
    required: false,
    hint: '填写记录位置的名称。连线两端为半圆，半径决定判定宽度。',
  },
  ...offset,
  n('width', '前向长度', 3, 0.1, 30, 0.1, 'm'),
  n('depth', '纵深宽度', 2, 0.1, 16, 0.1, 'm'),
  n('radius', '半径', 3, 0.1, 30, 0.1, 'm'),
  n('angle', '扇形夹角', 110, 1, 360, 1, '°'),
  n('maxTargets', '最多目标', 12, 1, 100),
  ...selection,
]
const factor = [n('power', '攻击倍率', 1, 0, 100, 0.05, '×'), n('flat', '附加数值', 0, 0, 99999)]
const ticks = (t: number) => n('ticks', '持续帧数', t, 1, 300, 1, '帧')
const bindCast = {
  key: 'bindCast',
  title: '随动作结束收起',
  default: false,
  type: 'boolean',
  hint: '用于蓄力、引导等依赖施法的特效。已脱手的投射物效果通常保持关闭。',
} satisfies CoreField
const positiveOnly = {
  key: 'positiveOnly',
  title: '仅正数结算时播放',
  default: false,
  type: 'boolean',
  hint: '监听伤害或回复的 .applied 时，可过滤实际数值为 0 的反馈。没有结算数值的事件也会跳过。',
} satisfies CoreField
const minGap = {
  ...n('minGap', '最小触发间隔', 1, 1, 600, 1, '帧'),
  hint: '同一次施放的同一事件按世界帧合并，同帧多目标只触发一次。',
}
const rehit = n('rehit', '重击间隔', 0, 0, 600, 1, '帧')
rehit.hint = '0 表示每次窗口或每枚投射物只命中同一目标一次。'
const elapsed = ['start', 'end']
const instant = ['start']
const collision = ['start', 'hit', 'end']
const filterSource = choice('source', '施加来源', label(['own', 'all'], '仅自己|所有人'))
const filterTag = { ...id('tag', '状态标签', ''), required: false, hint: '留空不限制标签，如 dot。' }
const filterBuff = { ...ref('buff', '指定状态'), required: false }
const takeStacks = n('stacks', '消耗层数 · 0 为全部', 0, 0, 100)

const hitEvent = {
  name: '命中事件',
  track: '判定',
  color: '#ef7263',
  hint: '向宿主发送伤害请求，按宿主返回的结算结果触发扣血、击杀或格挡信号。',
  triggerable: true,
  signals: ['start', 'applied', 'kill', 'blocked'],
  fields: [
    target(),
    ...factor,
    {
      ...n('edgePower', '外缘追加倍率', 0, -10, 100, 0.05, '×'),
      hint: '波环命中时按相对半径线性增加的攻击倍率，中心为 0，最外缘取设定值。',
    },
    element(),
    choice(
      'metric',
      '状态计数',
      label(['none', 'stacks', 'instances', 'types'], '关闭|层数总和|实例数量|异常种类'),
    ),
    filterBuff,
    filterTag,
    filterSource,
    n('perUnit', '每单位增伤', 0, 0, 100, 0.05, '×'),
    n('cap', '计数上限', 100, 1, 9600),
  ],
} satisfies CoreOperation

const coreCatalog = {
  Pose: {
    name: '角色动作',
    track: '动画',
    color: '#9686ee',
    hint: '控制角色骨架动作与播放区间。',
    span: 24,
    signals: elapsed,
    fields: [
      art(
        'pose',
        '动作 ID',
        label(
          POSES,
          '待机|跑动|冲刺|挥斩|突刺|施法|蓄力|受击|倒地|格挡|跳跃|下砸|横扫|拔剑|双刃交斩|反手挑刺|投掷飞刀|俯身潜行|开弓|平射|满弓松弦|仰射|挥杖|举杖引导|法杖点地|抬剑敕令|低身穿阵|横剑藏锋|反握毒刺|双匕投线|交腕绞线|收刀归鞘|旋刃抛钩|腾身仰射|沉肩贯日|后跃平射|悬镜|引力升空|反杖坍缩|屈膝布阵|旋杖扩冰|剑指引锋|回身展阵|擎剑敕落|抛投毒瓶|跪姿压弓|收弓听弦|俯身架弩|引电横杖|双匕三折|翻肩越身|错步回刺|低身掷烟|反跳散刃|俯冲倒刺|滑步割踝|割腕回镰|双臂飞刃|腾身轮刃|双匕钉地|扯链横切|侧杖开门|屈指碎镜|压鞘听风|低肩冲阵|焰刃上撩|卸力回斩|踏剑起跳|倒握钉山|展臂旋身|双手举剑|弓步劈山|弓身追刺|回身撩天|侧弓分羽|后仰张满|强弓反震|远射越阵|腰弓快拨|沉肩连弩|伏弦弹匣|引线雷弦|举臂导雷|断弦遥爆|掌心搓焰|侧杖刻印|翻杖复刻|举杖封印|握拳引爆|托举陨星|旋杖呼云|杖尾叩地|举杖托日|贯日推杖|扩束后坐',
        ),
        'slash',
      ),
      {
        ...n('accentAt', '发力帧', 0, 0, 3600, 1, '帧'),
        hint: '相对动作片段起点，0 表示匀速。将动画 48% 处对齐到该帧，只改变姿态采样。',
      },
      {
        ...n('poseHold', '发力定姿', 0, 0, 12, 1, '帧'),
        hint: '指定发力帧后额外保持的动作帧数，不推迟判定、移动和输入。',
      },
    ],
  },
  Move: {
    name: '位移',
    track: '位移',
    color: '#4aa4f6',
    hint: '按施法朝向移动，结束时走完整段距离。',
    span: 12,
    signals: elapsed,
    fields: [
      ...movement,
      choice('curve', '速度曲线', label(['linear', 'out', 'in', 'smooth'], '匀速|缓出|缓入|平滑'), 'out'),
    ],
  },
  Teleport: {
    name: '瞬移',
    track: '位移',
    color: '#47b0fd',
    hint: '以所选坐标为原点偏移后瞬移。设为事件位置可追身，设为已记录位置可回到原处。定身或找不到原点时跳过。',
    triggerable: true,
    signals: instant,
    fields: [anchor(), point, object, ...movement],
  },
  FaceTarget: {
    name: '转向目标',
    track: '位移',
    color: '#55b4fd',
    hint: '朝最近的存活敌人或事件目标转身。',
    triggerable: true,
    signals: instant,
    fields: [target('nearest')],
  },
  HitWindow: {
    name: '攻击判定',
    track: '判定',
    color: '#f37954',
    hint: '在有效区间逐帧检查重叠，确认命中后发出 hit。',
    span: 6,
    signals: collision,
    fields: [...volume, rehit],
  },
  AreaQuery: {
    name: '范围选敌',
    track: '判定',
    color: '#f58259',
    hint: '从指定原点查询一次范围，逐个发出 hit。',
    triggerable: true,
    signals: ['start', 'hit'],
    fields: [
      ...volume,
      {
        key: 'onlyEventTarget',
        title: '仅判定事件目标',
        type: 'boolean',
        default: false,
        hint: '只检查上游事件携带的目标，例如格挡时的攻击者。无事件目标时不会命中。',
      },
    ],
  },
  FindTarget: {
    name: '查找目标',
    track: '判定',
    color: '#50c7bf',
    hint: '按范围和优先级保存目标列表，不产生命中。找到时触发一次 found 和逐个 each，无目标时触发 empty。同名列表会被覆盖。',
    triggerable: true,
    signals: ['start', 'found', 'each', 'empty'],
    fields: [list, ...volume],
  },
  TargetOperation: {
    name: '遍历目标',
    track: '逻辑',
    color: '#50c7bf',
    hint: '按原顺序读取有效目标的当前位置。日志 targets 保留完整有效名单，前 maxTargets 人逐个触发 each，其余触发 rest，空名单触发 empty。',
    triggerable: true,
    signals: ['start', 'each', 'rest', 'empty'],
    fields: [
      list,
      n('maxTargets', '取前几名', 100, 1, 100),
      {
        key: 'consumeTargets',
        type: 'boolean',
        title: '从列表移除已取目标',
        default: false,
        hint: '派发事件前从本次施法的名单中取走前几名。重复执行可逐个点名，未勾选则保留原名单。',
      },
    ],
  },
  CapturePoint: {
    name: '记录位置',
    track: '逻辑',
    color: '#75b9dc',
    hint: '执行时记录世界坐标。预警、弹体与判定可共享同一落点。每次施法独立，重复执行覆盖同名位置。',
    triggerable: true,
    signals: ['start', 'captured'],
    fields: [
      { ...id('slot', '保存为', 'aim'), required: false },
      anchor('nearest'),
      point,
      object,
      socket,
      ...offset,
      offsetY,
    ],
  },
  SpawnProjectile: {
    name: '发射投射物',
    track: '投射物',
    color: '#e4b356',
    hint: '按字符串 ID 生成投射物。起点与落点独立取值，坠落和抛物线仅在着地时判定。',
    triggerable: true,
    signals: ['start', 'hit', 'pulse', 'expire'],
    fields: [
      {
        ...ref('projectile', '投射物 ID'),
        hint: '可输入投射物库 ID，支持 @ 和空格。先匹配本技能定义，再匹配项目库。全新 ID 可以从当前定义复制。',
      },
      anchor(),
      point,
      object,
      socket,
      ...offset,
      offsetY,
      {
        ...choice(
          'aim',
          '起射方向',
          label(['facing', 'event', 'nearest'], '施法朝向|瞄准事件目标|瞄准最近敌人'),
        ),
        hint: '从实际起射点瞄准，展开角以瞄准线为中心。事件目标无效时不发射，最近敌人缺失时按原朝向发射。不会转动角色，固定落点仍由轨迹决定。',
      },
      {
        ...choice(
          'endAnchor',
          '落点原点',
          label(
            ['auto', 'origin', ...anchors],
            '沿用轨迹|起点原点（不含偏移）|施法者|事件位置|最近敌人|已记录位置|世界原点|指定对象',
          ),
        ),
        hint: '起点原点忽略发射偏移，适合斜落。沿用轨迹时，坠落在生成点正下方，抛物线使用飞行速度。',
      },
      { ...object, key: 'endObject', title: '落点对象 ID' },
      { ...id('endPoint', '落点名称', 'aim'), required: false },
      n('endForward', '落点前向偏移', 0, -15, 15, 0.1, 'm'),
      n('endOffsetZ', '落点纵深偏移', 0, -8, 8, 0.1, 'm'),
      n('count', '发射数量', 1, 1, 64),
      n('spread', '展开角度', 0, 0, 360, 1, '°'),
    ],
  },
  EndProjectile: {
    name: '提前引爆',
    track: '投射物',
    color: '#f2985a',
    hint: '结束本次施法指定发射步骤最新的一枚存活弹体，在当前位置触发发射步骤的 expire。未找到时只发 empty。用 expire 组装爆炸或分裂。',
    triggerable: true,
    signals: ['start', 'ended', 'empty'],
    fields: [id('launcher', '发射步骤', 'spawn_projectile')],
  },
  Chain: {
    name: '连锁选敌',
    track: '判定',
    color: '#b38cff',
    hint: '每跳在范围内重新按优先级选取，排除已经访问的目标。',
    triggerable: true,
    signals: ['start', 'hit'],
    fields: [
      anchor(),
      point,
      object,
      n('range', '每跳距离', 4, 0.1, 32, 0.1, 'm'),
      n('count', '最大跳数', 4, 1, 32),
      ...selection,
    ],
  },
  HitEvent: hitEvent,
  Damage: { ...hitEvent, hint: '旧版兼容名称。编译时转换为 HitEvent，新技能请使用 HitEvent。' },
  Heal: {
    name: '回复事件',
    track: '状态',
    color: '#57cb9e',
    hint: '向宿主发送回复请求，由宿主结算并返回实际回复量。',
    triggerable: true,
    signals: ['start', 'applied'],
    fields: [target('self'), ...factor],
  },
  Knockback: {
    name: '击退',
    track: '位移',
    color: '#57abed',
    hint: '沿远离原点的方向推动目标，负数向内拉。以记录位置为中心时可聚怪，拉力不超过与该点的距离。',
    triggerable: true,
    signals: ['start', 'applied', 'blocked'],
    fields: [
      target(),
      choice('anchor', '推拉原点', [
        ['self', '施法者'],
        ['point', '已记录位置'],
      ]),
      point,
      n('force', '击退距离', 0.6, -10, 10, 0.1, 'm'),
    ],
  },
  AddBuff: {
    name: '施加状态',
    track: '状态',
    color: '#4ac5a1',
    hint: '按来源、目标和状态 ID 叠加或刷新。',
    triggerable: true,
    signals: ['start', 'applied', 'blocked'],
    fields: [
      target(),
      ref('buff', '附加状态'),
      n('stacks', '增加层数', 1, 1, 100),
      n('factor', '本次周期伤害倍率', 1, 0, 100, 0.05, '×'),
      {
        ...n('nearMoveScale', '近端移速效果', 1, 0, 1, 0.05, '×'),
        hint: '单层移速状态在波环近端的强度。外缘采用原有强度。',
      },
    ],
  },
  RemoveBuff: {
    name: '移除状态',
    track: '状态',
    color: '#4ac5a1',
    hint: '移除指定目标上当前来源的状态。',
    triggerable: true,
    signals: ['start', 'removed'],
    fields: [target(), ref('buff', '移除状态'), takeStacks, filterSource],
  },
  SettleBuff: {
    name: '提前结算',
    track: '状态',
    color: '#f38858',
    hint: '按状态或标签选中持续伤害，立即结算剩余跳伤并消耗选中的层。0 层表示全部。',
    triggerable: true,
    signals: ['start', 'settled', 'applied', 'blocked', 'kill'],
    fields: [
      target(),
      filterBuff,
      filterTag,
      filterSource,
      takeStacks,
      n('factor', '结算倍率', 1, 0, 100, 0.05, '×'),
    ],
  },
  BeginStage: {
    name: '连段入口',
    track: '连段',
    color: '#8ebcf4',
    hint: '在同帧的其他命令前执行，重新锁定移动和接招。条件不满足时立即收招，后续段不会启动。例如第二段条件填 follow.accept。',
    signals: instant,
    fields: [],
  },
  GuardWindow: {
    name: '格挡窗口',
    track: '状态',
    color: '#64d5bf',
    hint: '网页战斗层挡住窗口内的敌方直接攻击。首次成功时触发 block，事件目标为攻击者。无敌、护盾吸收和持续伤害不触发反击。',
    span: 24,
    signals: ['start', 'block', 'end'],
    fields: [],
  },
  ArmorWindow: {
    name: '霸体窗口',
    track: '状态',
    color: '#daa567',
    hint: '网页战斗层在窗口内保留动作，仍会扣血。可加条件控制起效时机，死亡和强制打断仍有效。',
    span: 12,
    signals: elapsed,
    fields: [],
  },
  AddCancelPoint: {
    name: '取消点',
    track: '连段',
    color: '#6cd2b7',
    hint: '执行后允许用移动或下一招取消剩余动作。不输入就继续，后续取消点可以再关闭。投射物的「主动取消时」决定是否保留。',
    signals: instant,
    triggerable: true,
    fields: [
      { key: 'allowMove', type: 'boolean', title: '移动可取消', default: true },
      { key: 'allowSkill', type: 'boolean', title: '接招可取消', default: true },
    ],
  },
  InputWindow: {
    name: '输入窗口',
    track: '连段',
    color: '#70c78c',
    hint: '按住按连续动作帧累计，按下和松开可缓存提前输入。边沿只消费一次。成功发 accept，窗口自然结束仍未成功则发 miss。',
    span: 12,
    signals: ['start', 'accept', 'miss', 'end'],
    fields: [
      choice('input', '输入', INPUT_LABELS),
      choice('mode', '识别方式', label(['hold', 'press', 'release'], '连续按住|按下|松开')),
      n('holdTicks', '连续按住', 1, 1, 600, 1, '帧'),
      n('bufferTicks', '提前输入', 0, 0, 60, 1, '帧'),
    ],
  },
  Transition: {
    name: '切换阶段',
    track: '连段',
    color: '#a9cf68',
    hint: '下一逻辑帧切换到指定的后续帧。-1 提前结束动作。',
    triggerable: true,
    signals: instant,
    fields: [n('to', '跳转帧', -1, -1, 1799, 1, '帧')],
  },
  SetVariable: {
    name: '修改计数',
    track: '逻辑',
    color: '#c196f0',
    hint: '本次施放内保存计数。条件可写 var:combo>=2。',
    triggerable: true,
    signals: instant,
    fields: [
      id('variable', '变量名', 'combo'),
      choice('change', '操作', label(['add', 'set'], '累加|赋值')),
      n('value', '数值', 1, -99999, 99999),
    ],
  },
  ActionSpeed: {
    name: '动作变速',
    track: '动画',
    color: '#26b7ad',
    hint: '按动作帧设置当前施法的倍率。动作、位移、判定和取消同步变速。重叠时后启动的区间优先，结束后自动恢复。世界时间不变。',
    span: 10,
    signals: elapsed,
    fields: [
      {
        ...n('rate', '动作倍率', 1.5, 0.1, 4, 0.05, '×'),
        hint: '0.5 倍时每两个世界帧走一帧，2 倍时逐一执行跨过的动作帧。需要暂停请使用命中停顿。',
      },
    ],
  },
  HitStop: {
    name: '命中停顿',
    track: '逻辑',
    color: '#c196f0',
    hint: '短暂停止施法者的动作时钟，世界时间仍然推进。',
    triggerable: true,
    signals: instant,
    fields: [ticks(3)],
  },
  PlayCue: {
    name: '播放表现',
    track: '表现',
    color: '#45c3ce',
    hint: '发出画面或音效提示，关闭表现不影响判定。表现日志用 cueX、cueZ 记录创建时的世界坐标。',
    triggerable: true,
    signals: instant,
    fields: [
      art(
        'cue',
        '特效 ID',
        label(
          CUES,
          '弧光斩击|疾行光迹|爆发|火花|蓄力|冲击波|闪电|冰锥|旋风|格挡|治疗|预警圈|坠星|脉冲|仅音效|蓄满辉印|劈落刀光|地裂飞石|穿刺风压|锁定准星|碎晶|毒雾翻涌|回春花瓣|烬印|动作残像|受击裂光|回旋刃光|扇形刃光|悬剑列阵|七锋阵眼|巨剑天降|霜脊裂隙|十字刃痕|牵丝|霜钉|展翼羽光|箭排落区|羽矢入地|日晷|合拍金环|逐日火线|棱镜花冠|星核坍缩|牵引钩索|冰箭镣环|回声声纹|三叠刃线|反挑血月|乌烟遁形|双月飞轮|双刃坠刺|蛇牙淬刃|回镰绞刃|玄羽开扇|竖立霜镜|合拢冰棺|碎镜晶锥|一字拔剑|烈火上挑|列剑成壁|落剑震石|剑锋回旋|重刃地楔|敕令剑印|撩空逆斩|五羽裂箭|强弓准绳|贯星风锥|甲片崩解|伏弩合齿|雷弦蓄电|悬雷放电|连弩装填|聚火涡|烬印初刻|烬印交叠|烬印封合|余焰内收|星火天窗|六角霜花|引流上升|杖尾鸣响|回春新芽|黑羽收割|毒瓶爆裂|弹体出膛光|太阳星盘|日冕瞄线|日冕贯穿|日核喷焰|日冕扩束|破晓飞星',
        ),
      ),
      anchor(),
      point,
      object,
      ...offset,
      element(),
      ticks(16),
      n('scale', '大小', 1, 0.1, 6, 0.05, '×'),
      {
        ...id('endPoint', '特效终点', ''),
        required: false,
        hint: '牵丝等连线表现可填写已记录的终点名。留空时沿用事件来源。',
      },
      bindCast,
      {
        key: 'bindLanding',
        title: '绑定弹体落点',
        type: 'boolean',
        default: false,
        hint: '指定对象填 shot:发射事件ID。发射后在该弹体的落点播放，落地帧后结束，提前销毁时立即收起。',
      },
      positiveOnly,
      { key: 'sound', title: '播放配套音效', default: true, type: 'boolean' },
    ],
  },
  SceneDim: {
    name: '场景暗化',
    track: '表现',
    color: '#a396ef',
    hint: '只压暗场景背景，保留角色、判定、预警和界面。多层取最深值，淡入淡出计入总时长。',
    triggerable: true,
    signals: instant,
    fields: [
      ticks(18),
      n('opacity', '暗化强度', 0.42, 0, 0.85, 0.01),
      n('fadeIn', '淡入', 3, 0, 300, 1, '帧'),
      n('fadeOut', '淡出', 6, 0, 300, 1, '帧'),
      bindCast,
      positiveOnly,
      minGap,
    ],
  },
  CameraShake: {
    name: '震屏',
    track: '表现',
    color: '#eaa360',
    hint: '本地镜头沿指定方向衰减震动，可附带短推近。只改变画面，不移动角色。多人同帧取最强值。',
    triggerable: true,
    signals: instant,
    fields: [
      ticks(10),
      n('strength', '震动强度', DEFAULT_SHAKE_STRENGTH, 0, 1, 0.01),
      choice('axis', '震动方向', [
        ['vertical', '纵向'],
        ['horizontal', '横向'],
        ['both', '双轴'],
      ]),
      n('punch', '推近比例', 0, 0, 0.12, 0.005),
      bindCast,
      positiveOnly,
      minGap,
    ],
  },
  PlaySound: {
    name: '播放音效',
    track: '音效',
    color: '#69c797',
    hint: '按资源 ID 播放一次短音。回拖时静音，同一施放的同一步骤按最小间隔合并。',
    triggerable: true,
    signals: instant,
    fields: [
      {
        key: 'soundId',
        title: '音效 ID',
        type: 'text',
        pattern: ART_ID_PATTERN,
        default: 'impact',
        options: label(
          [
            'impact',
            'slash',
            'hit',
            'dash',
            'cast',
            'charge',
            'flame',
            'thunder',
            'ice',
            'guard',
            'heal',
            'projectile',
            'buff',
          ],
          '重击|挥斩|命中|冲刺|施法|蓄力|火焰|雷击|冰晶|格挡|治疗|发射|状态',
        ),
        hint: '网页可用上列内置短音。项目自定义 ID 由宿主映射，未知 ID 静音。',
      },
      n('gain', '音量', 1, 0, 1, 0.05),
      positiveOnly,
      minGap,
    ],
  },
  EmitSignal: {
    name: '外部信号',
    track: '逻辑',
    color: '#a68ef0',
    hint: '记录自定义玩法消息，宿主可订阅。可在演武场显示本次施法已触发的分支。',
    triggerable: true,
    signals: instant,
    fields: [
      id('signal', '信号名', 'phase_change'),
      {
        key: 'hudText',
        type: 'text',
        title: '演武场提示',
        default: '',
        pattern: '^.{0,12}$',
        hint: '最多 12 字。信号实际发出时在左侧技能窗显示，后续提示会替换上一条。',
      },
    ],
  },
} satisfies Record<BuiltinOp, CoreOperation>

export type FieldKey<O extends BuiltinOp> = (typeof coreCatalog)[O]['fields'][number]['key']
export type SpanOp = {
  [O in BuiltinOp]: (typeof coreCatalog)[O] extends { span: number } ? O : never
}[BuiltinOp]

/** Live metadata only. Executable handlers are kept outside the authoring catalog. */
export const CATALOG: Record<Op, Operation> = Object.assign(operationTable, coreCatalog)

/** The editor prompt and CLI must agree on which steps accept an event instead of a frame. */
export function commandTiming(op: Op) {
  const { span, triggerable } = CATALOG[op]
  return span ? '[start,endExclusive)' : triggerable ? 'start | on' : 'start'
}

/** The projectile editor shares the command descriptors that make sense for a moving object.
 * Character movement, inputs and cast-local variables cannot escape into this scope. */
const only = <O extends BuiltinOp, K extends FieldKey<O>>(op: O, keys: K[]) =>
  CATALOG[op].fields.filter((field): field is Keyed<K> => keys.some((key) => key === field.key))
type LocalOperation = Omit<Operation, 'fields'> & { fields: Keyed<keyof ProjectileStep>[] }
const projectileCatalog = {
  MoveProjectile: {
    name: '飞行控制',
    track: '位移',
    color: '#54bde6',
    span: 12,
    signals: [],
    hint: '只在区间内移动。未设置位移的帧保持原位，回到施法者时自动收起。',
    fields: [
      {
        ...choice(
          'mode',
          '运动方式',
          label(['line', 'hover', 'track', 'return'], '沿当前方向|原地悬停|追踪锁定目标|返回施法者'),
        ),
        required: true,
      },
      n('speed', '速度', 10, 0, 120, 0.5, 'm/s'),
      {
        ...n('degreesPerSecond', '转向速度', 0, 0, 3600, 15, '°/s'),
        hint: '0 直接朝向目标。正数限制每秒转过的角度。',
      },
      {
        key: 'contact',
        title: '接触判定',
        type: 'boolean',
        default: false,
        hint: '追踪时只判定锁定的目标。首次接触触发命中并离开本动作。',
      },
    ],
  },
  FindTarget: {
    ...CATALOG.FindTarget,
    name: '锁定敌人',
    hint: '以投射物为中心，按范围和排序锁定一名敌人。每枚投射物单独保存目标。',
    fields: [
      n('range', '搜索半径', 8, 0.1, 60, 0.1, 'm'),
      ...selection.filter((f) => f.key === 'sort' || f.key === 'targetRule'),
      {
        key: 'reacquire',
        title: '失效时重新索敌',
        type: 'boolean',
        default: true,
        hint: '目标死亡、离开范围或不再可选时重新查询，仍找不到则走失锁出口。',
      },
    ],
  },
  HitEvent: {
    ...CATALOG.HitEvent,
    hint: '接触命中时向宿主发送一次请求，使用原施法者的属性。',
    fields: only('HitEvent', ['power', 'flat', 'element']),
  },
  PlayCue: {
    ...CATALOG.PlayCue,
    hint: '在投射物或命中点播放特效，不绑定角色动作。',
    fields: only('PlayCue', ['cue', 'element', 'ticks', 'scale', 'sound']),
  },
  EmitSignal: {
    ...coreCatalog.EmitSignal,
    fields: only('EmitSignal', ['signal']),
    hint: '可选。用自定义名称把当前位置和目标传给发射步骤的监听器。',
  },
} satisfies Record<ProjectileOp, LocalOperation>
export type ProjectileFieldKey<O extends ProjectileOp> =
  (typeof projectileCatalog)[O]['fields'][number]['key']
export const PROJECTILE_CATALOG: Record<ProjectileOp, Operation> = projectileCatalog
/** Projectile actions have local events and timing rules, even for names shared with character commands. */
export function projectileCommandInfo() {
  const cueTiming = 'start | on=' + PROJECTILE_EVENTS.join(',')
  const timing: Record<ProjectileOp, string> = {
    MoveProjectile: '[start,endExclusive)',
    FindTarget: 'start',
    HitEvent: 'on=hit',
    PlayCue: cueTiming,
    EmitSignal: cueTiming,
  }
  return PROJECTILE_OPS.map((op) => {
    const { name, hint, fields } = PROJECTILE_CATALOG[op]
    return { op, name, hint, timing: timing[op], fields }
  })
}
export const BUFF_FIELDS: Field[] = [
  { key: 'name', title: '状态名称', type: 'text', default: '新状态', required: true },
  {
    ...choice(
      'kind',
      '效果',
      label(STATUSES, '印记 / 持续效果|冻结|无敌|增强攻击|易伤|护盾|眩晕|定身|沉默|霸体|属性变化'),
    ),
    required: true,
  },
  { ...n('duration', '持续时间', 120, 1, 3600, 1, '帧'), required: true },
  n('maxStacks', '层数上限', 3, 1, 100),
  choice('scope', '共享范围', label(['skill', 'caster', 'target'], '技能私有|同一施法者|目标上所有人')),
  choice(
    'refresh',
    '重复施加',
    label(['refresh', 'independent', 'ignore', 'extend'], '叠层并刷新|每层独立计时|保留原状态|叠层并延长'),
  ),
  choice('overflow', '已满层时', label(['refresh', 'ignore'], '刷新或替换最早层|拒绝新增')),
  filterTag,
  { ...id('category', '异常种类', ''), required: false, hint: '同类按一种统计，未填写时用状态 ID。' },
  n('interval', '周期时间', 0, 0, 3600, 1, '帧'),
  choice('timing', '跳伤节拍', label(['shared', 'perLayer'], '共用首跳时间|每层独立跳伤')),
  n('dotPower', '每层周期倍率', 0, 0, 100, 0.01, '×'),
  n('dotFlat', '每层周期固定伤害', 0, 0, 99999),
  art('tickCue', '周期特效 ID', [['none', '无'], ...CUES.map((k) => [k, k] as const)]),
  n('fullPower', '满层一次伤害倍率', 0, 0, 100, 0.05, '×'),
  { key: 'consumeOnFull', type: 'boolean', title: '满层自动消耗', default: false },
  {
    ...n('value', '每层效果值', 0.25, 0, 9999, 0.05),
    hint: '每层效果值。护盾（shield）填每层吸收点数，例如 100 表示单层吸收 100 点伤害。',
  },
  ...[
    ['moveRate', '移动速度', '只作用于行走，不缩放攻击时间轴和技能位移。'],
    ['dealtRate', '造成伤害', '持续伤害在施加时记录。'],
    ['takenRate', '受到伤害', '受到的直接伤害与新施加的持续伤害。'],
    ['healRate', '受到治疗', '只影响治疗，设为 -1 时无法恢复生命。'],
  ].map(([key, title, tip]) => ({
    ...n(key, title, 0, -1, 10, 0.05, '×'),
    hint: '每层增减比例，例如 -0.25 降低 25%，0.3 提高 30%。' + tip,
  })),
  element(),
]
export const PROJECTILE_FIELDS: Field[] = [
  { key: 'name', title: '投射物名称', type: 'text', default: '新投射物', required: true },
  {
    ...choice('motion', '飞行模式', label(FLIGHTS, '直线|追踪|环绕|抛物线|坠落|波环|独立动作')),
    required: true,
  },
  { ...n('lifetime', '生存时间', 60, 1, 1800, 1, '帧'), required: true },
  {
    key: 'contact',
    title: '接触判定',
    default: true,
    type: 'boolean',
    hint: '关闭后跳过碰撞和穿透，适合风暴、浮游炮和治疗区域。',
  },
  {
    ...n('interval', '脉冲间隔', 0, 0, 1800, 1, '帧'),
    hint: '0 关闭。每飞行满此帧数，在当前位置触发发射步骤的 .pulse 信号，接收方用事件位置作为原点。',
  },
  choice('waveMode', '波环方向', label(['return', 'out', 'in'], '扩散后回收|向外扩散|向内收缩')),
  n('waveStart', '内端半径', 0, 0, 30, 0.05, 'm'),
  n('waveEnd', '外端半径', 4.5, 0.05, 40, 0.05, 'm'),
  {
    ...n('turnFrame', '扩散帧数', 0, 0, 1799, 1, '帧'),
    hint: '0 表示寿命对半分。到达外端后，在剩余帧内完整回收。',
  },
  {
    key: 'followCenter',
    title: '中心跟随原点',
    type: 'boolean',
    default: true,
    hint: '跟随施法者、目标或动态对象，保留初始偏移。世界坐标或记录点保持固定。',
  },
  n('speed', '飞行速度', 9, 0, 120, 0.5, 'm/s'),
  n('radius', '判定半径', 0.32, 0.05, 6, 0.05, 'm'),
  n('pierce', '额外穿透', 0, 0, 9999),
  rehit,
  n('orbitRadius', '环绕半径', 2, 0.1, 12, 0.1, 'm'),
  n('degreesPerSecond', '角速度', 240, -1440, 1440, 1, '°/s'),
  {
    ...n('height', '抛物高度', 2, 0.1, 12, 0.1, 'm'),
    hint: '抛物线的附加弧高。坠落模式未指定挂点和高度偏移 Y 时，作为默认生成高度。',
  },
  element(),
  art(
    'appearance',
    '外观 ID',
    label(
      APPEARANCES,
      '剑气|能量球|晶片|雷云|守护法阵|毒雾|雷光环|青玉飞剑|羽箭|飞刀|星芒|荆棘机关|悬雷箭头|贯日巨箭|暗星|天降羽箭|雁阵引导羽|棱镜卫星|折光棱星|星渊黑洞|三刃锁喉|冰锋环刃|垂天长剑|双翼穿甲箭|霜棱钉箭|鸣镝箭|鹰爪凿甲箭|折叠弩匣|追风弩矢|熔岩陨块|毒液瓶|牵引弯钩|聚光日轮|渡光日核',
    ),
  ),
  choice('onInterrupt', '施法被打断', label(['keep', 'destroy'], '继续飞行|立即销毁')),
  choice('onCancel', '主动取消时', label(['inherit', 'keep', 'destroy'], '同打断|继续飞行|立即销毁')),
]
export const BUFF_SIGNALS = ['applied', 'tick', 'full', 'expire', 'remove']
export function defaults(fields: Field[]) {
  return Object.fromEntries(fields.map((f) => [f.key, f.default]))
}
export function track(op: Op, cue?: string) {
  return op === 'PlayCue' && cue === 'sound' ? '音效' : CATALOG[op].track
}
