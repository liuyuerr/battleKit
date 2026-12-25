import type { JsonPrimitive, Skill } from '../../packages/schema/model'
import { CATALOG } from '../../packages/schema/catalog'
import { Preview, type Drill } from '../../packages/runtime/preview'

export interface Lesson {
  topic: string
  path: string[]
  step: string
  field: string
  value: JsonPrimitive
  prediction: string
}

function lesson(
  topic: string,
  path: string,
  step: string,
  field: string,
  value: JsonPrimitive,
  prediction: string,
): Lesson {
  return { topic, path: path.split(' '), step, field, value, prediction }
}

// Paths are reading order. The signal or frame on each chip is the real execution condition.
export const lessons: Record<string, Lesson> = {
  sword_basic: lesson(
    '用长按串起三段普攻',
    'open edge link two point close three snap cut',
    'link',
    'mode',
    'press',
    '把连续按住换成再次按下。一直按住普攻时，连段会停在哪里？',
  ),
  ember_dash: lesson(
    '先位移，再从新位置挥刀',
    'step cut strike push scorch',
    'step',
    'distance',
    0.15,
    '保留原来的剑长，缩短突进。观察站位如何影响命中和后续灼烧。',
  ),
  triple_slash: lesson(
    '用两次独立输入衔接三式',
    'a follow thrust b finish finisher c launch',
    'finish',
    'endExclusive',
    40,
    '提早关闭第二个接招窗口。原来的第三次按键来晚了，连段会停在哪里？',
  ),
  heavy_strike: lesson(
    '同一落刀时刻，按蓄力结果换判定',
    'hold count heavy light massive less swing_thaw',
    'hold',
    'holdTicks',
    34,
    '蓄力门槛超过示例按住时长，震地会换成小扇面。',
  ),
  wind_draw: lesson(
    '慢起手与快拔刀共用一条动作轴',
    'quiet quick advance edge damage expose stop',
    'quiet',
    'rate',
    1,
    '取消蓄势慢放，比较第一刀命中的世界帧。刀锋的动作帧保持不变。',
  ),
  whirlwind: lesson(
    '让持续判定跟着剑士走',
    'travel circle slash pull',
    'circle',
    'rehit',
    36,
    '拉长同一目标再次受击的间隔，观察旋转一整圈能打几次。',
  ),
  orbit_blades: lesson(
    '一条发射指令均分整圈',
    'cast orbit slash drain lock crystal',
    'orbit',
    'count',
    2,
    '保持整圈展开，改为两把对向飞剑。比较经过同一敌人的频率。',
  ),
  returning_sword: lesson(
    '让飞剑自己完成悬停、追刺和回收',
    'cast release',
    'release',
    'count',
    3,
    '同时放出三把归锋。点下方飞行物卡片，查看每把剑独立运行的行为。',
  ),
  aegis_cut: lesson(
    '把格挡次数留给松手的回斩',
    'parry store release exit edge retort repel',
    'parry',
    'start',
    18,
    '把格挡推迟到模拟来袭之后。看护盾和强化反斩能否触发。',
  ),
  skyfall: lesson(
    '落地同时做近身硬控与扩散衰减',
    'site jump hang fall core wave damage',
    'damage',
    'edgePower',
    0,
    '取消向外衰减。内外圈的伤害差会怎样变化？',
  ),
  blade_fan: lesson(
    '等七道回锋都抵达才落下巨剑',
    'center fan recall charge_n gather finale blast',
    'fan',
    'count',
    6,
    '少发一剑，逐剑回收仍会造成伤害，计数却始终到不了七。',
  ),
  sword_echo: lesson(
    '把实际伤害次数换成另一套收招',
    'wave small count ready frost_ready release base tip ridge full',
    'wave',
    'repeat',
    1,
    '把五轮挥砍减成一轮。未攒够五次伤害时，只出短突刺。',
  ),

  knife_basic: lesson(
    '用短步调整双刀的攻击距离',
    'step swipe link step_b stab cross flash wound',
    'step',
    'distance',
    -0.72,
    '第一步改成后撤。观察两把短刀是否还能碰到前排。',
  ),
  twin_fang: lesson(
    '三次判定，分别安排流血和伤口',
    'foot first edge blood rush cross back scar',
    'edge',
    'radius',
    0.32,
    '缩短第一刀半径，观察后两刀能否继续命中，比较伤害与流血。',
  ),
  shadow_pass: lesson(
    '缓存敌人，穿身后转向再验一次',
    'pick touch follow shift recall turn cross',
    'shift',
    'distance',
    5.8,
    '把穿身距离拉长。锁住的敌人还在名单里，回刺却可能够不着。',
  ),
  veil_step: lesson(
    '自动翻身，可用闪避提前离开烟幕',
    'touch dodge pass veil retreat knife end',
    'knife',
    'count',
    1,
    '把三把飞刀改成一把，比较命中数。再按闪避，观察翻身时机和落地加速。',
  ),
  hook_blade: lesson(
    '倒钩拉人，再接一次近身判定',
    'fly pull reel catch slice break',
    'pull',
    'force',
    1.8,
    '把负力改成正力，比较首敌落点和横切命中数。勾选霸体免控可测试断钩。',
  ),
  last_light: lesson(
    '先选血量最低者，再回读并确认击杀',
    'pick launch face step read test kill reward alive debuff',
    'pick',
    'radius',
    0.6,
    '缩小初选半径。即使后续范围还够大，空名单也不会击中任何人。',
  ),
  venom_edge: lesson(
    '把伤口当作向四周传毒的起点',
    'cut apply drain spray spread',
    'apply',
    'stacks',
    3,
    '改变单次下毒层数，观察持续伤害。先用折刃三闪留下流血，还能触发扩散。',
  ),
  venom_burst: lesson(
    '为每个受击者独立判断种毒或抽毒',
    'area blast clear check draw pay seed',
    'seed',
    'stacks',
    2,
    '让新中毒者留下两层毒。再次施放只抽走一层，其余层继续生效。',
  ),
  shade_mark: lesson(
    '扇面封喉，悬空影刃独立计时',
    'aim blade seal mark echo blast',
    'echo',
    'radius',
    0.45,
    '缩小合刃范围。对比原处和旁边的目标，观察飞刀沉默和影刃伤害的差别。',
  ),
  night_rush: lesson(
    '空中复击和落地一刀分开判定',
    'step rise fast dash shadow hang hit land end wound',
    'shadow',
    'rehit',
    0,
    '关闭复击。同一个人空中只中一刀，观察落地伤害和流血是否还在。',
  ),
  falling_knives: lesson(
    '用三个端点围出会叠加的霜线',
    'base left right side_a side_b close etch freeze',
    'left',
    'offsetZ',
    -4.4,
    '向外移左侧刀钉。两条相连的边会一起变化，观察交点附近的冻结。',
  ),
  phantom_dance: lesson(
    '每次从名单取走一人，回身统一结算',
    'base take next leap ring cuts count imprint return strike duel finish consume bonus',
    'next',
    'consumeTargets',
    false,
    '保留已读目标，四次闪身都会刺同一人。只记一个影契，收刀改为单体重创，无法触发狂暴。',
  ),

  bow_basic: lesson(
    '把第二箭接在第一箭的离弦之后',
    'first again fast second pierce',
    'again',
    'mode',
    'release',
    '把续射改为松手触发。默认一直按到窗口结束，试试提前松开能否射出第二箭。',
  ),
  split_shot: lesson(
    '从首个触点分流扇射与冰钉折射',
    'loose damage fork secondary post marks fanout touch slow',
    'fork',
    'spread',
    19,
    '收窄子箭夹角。同样五支箭会更容易集中在中路。',
  ),
  full_draw: lesson(
    '区分松手和蓄满，用两种箭体结算',
    'charge release skip light solid strong',
    'charge',
    'holdTicks',
    34,
    '在相同松手时刻提高蓄力门槛。观察箭体、首次命中和贯穿人数。',
  ),
  vault_shot: lesson(
    '在退跃过程中发射，命中再拉开身位',
    'retreat float loose push speed',
    'retreat',
    'distance',
    -0.3,
    '保留箭的击退，缩短自己的后跃。比较命中时刻与双方间距。',
  ),
  pinning_arrow: lesson(
    '只在伤害生效后钉住目标',
    'loose damage root',
    'loose',
    'offsetZ',
    2.8,
    '把出箭点平移到侧方。箭擦身而过时，目标脚下还会结冰吗？',
  ),
  echo_arrow: lesson(
    '让箭体的自定义信号触发回声',
    'flight circle hit',
    'circle',
    'radius',
    0.68,
    '只缩小回声波。保留悬停追踪，比较爆发波及的邻近目标。',
  ),
  hawk_eye: lesson(
    '按距离排序来决定弧射的落点',
    'lock pick launch weak',
    'lock',
    'maxTargets',
    3,
    '把最远一人改为前三人。每个有效目标都会单独发箭并施加易伤。',
  ),
  firing_line: lesson(
    '以动作帧排箭，用逐段提速缩短间隔',
    'sustain pair quick faster steel release exit',
    'faster',
    'rate',
    0.65,
    '把穿甲段改成慢放。同样的按住时间，还能放完后四箭吗？',
  ),
  thorn_trap: lesson(
    '小圈侦测踩踏，大圈只引爆一次',
    'site arc trap tread spring snare bind',
    'snare',
    'radius',
    0.58,
    '保留触发距离，缩小定身范围。对照踩中者和旁人的结果。',
  ),
  spiral_shot: lesson(
    '手动结束箭体，复用自然到期的爆炸',
    'fly zap remote detonate burst electric',
    'remote',
    'endExclusive',
    40,
    '让示例的第二次按键错过窗口。观察雷矢飞到哪里才爆。',
  ),
  gale_quiver: lesson(
    '让箭台按自己的时钟寻找目标',
    'loose summon echo follow',
    'summon',
    'interval',
    38,
    '保持箭台寿命不变，拉长补射间隔。前两支手射箭不受影响。',
  ),
  star_rain: lesson(
    '移动的领箭沿途分批投下三路落箭',
    'site guide rain left right area_rain hit_rain',
    'guide',
    'forward',
    2.8,
    '把领箭起点前移。三路箭雨会一起越过前排，整排落点随之改变。',
  ),
  sun_arrow: lesson(
    '一次合拍输入，为箭路追加线段灼伤',
    'perfect origin loose burn fire end burnline after',
    'perfect',
    'endExclusive',
    34,
    '缩短亮金窗口。贯穿箭与火种照常发射，随后沿途的追焰消失。',
  ),

  staff_basic: lesson(
    '用夹角发出成对收束的星弹',
    'orb again wand_b echo second',
    'echo',
    'count',
    4,
    '不改初次挥杖，在第二次挥杖时增加两颗星弹，观察追踪弹如何收束。',
  ),
  fireball: lesson(
    '让接触与飞尽共用一个爆点',
    'throw blast sear scorch push',
    'blast',
    'radius',
    0.64,
    '只缩小爆炸半径。比较被追踪者与身旁敌人受到的灼烧。',
  ),
  chain_lightning: lesson(
    '每跳从上一个受击者重新向外找人',
    'chain strike electrify',
    'chain',
    'count',
    2,
    '限制可访问的敌人数。观察连锁停在谁身上，以及哪些敌人随后还会受到感电伤害。',
  ),
  meteor_rain: lesson(
    '冻结地面落点，把预警和斜坠绑在一起',
    'aim rock impact hit push',
    'aim',
    'offsetZ',
    2.8,
    '把锁定点往侧面移。预警圈和爆炸会一起偏移，陨石仍沿原角度坠落。',
  ),
  frost_nova: lesson(
    '让冻结自然到期时再结算碎冰',
    'frost chill ice break',
    'frost',
    'maxTargets',
    1,
    '只冻结一人。看看碎冰伤害会跟着哪一个目标结算。',
  ),
  ignition: lesson(
    '三次施印共用一套满层引爆条件',
    'mark burn tick explode cleanse',
    'mark',
    'repeat',
    2,
    '去掉第三次施印。剩余两层会继续灼烧，满层爆炸与清除都不会触发。',
  ),
  detonate: lesson(
    '按自己的灼烧层数增伤，再清算余量',
    'blast strike settle',
    'blast',
    'radius',
    2.85,
    '收窄引爆范围，观察边缘敌人。先用追焰火球点燃它，还能对照留在身上的灼烧。',
  ),
  frost_step: lesson(
    '先留镜再后撤，冰锥从原处扇形飞出',
    'site jump depart freeze land wave',
    'jump',
    'distance',
    -5,
    '拉长退距。比较自身横坐标和伤害，冻足、扇面判定都留在施放前的位置。',
  ),
  lightning_storm: lesson(
    '每次脉冲都从移动雷云重新找人',
    'cloud scan strike',
    'scan',
    'maxTargets',
    1,
    '每跳只打最近一人。观察雷云前移时，雷击何时转到下一个目标。',
  ),
  sanctuary: lesson(
    '护盾跟人，治疗留在地上',
    'ward field friends heal',
    'heal',
    'power',
    0.01,
    '降低单跳治疗，观察来袭被护盾阻挡后，余下的损伤能否在结界结束前补满。',
  ),
  star_familiar: lesson(
    '让光束、日核和判定共用两端',
    'place mark beam sweep convert blast final strike',
    'mark',
    'forward',
    4.3,
    '缩短远端位置。观察光束与灼烧判定同时收短，日核仍按时抵达，火环改在新终点放出。',
  ),
  astral_gate: lesson(
    '共用黑洞中心，按引导与伤害双条件坠星',
    'place pull drag count ready star_ready collapse after end',
    'ready',
    'holdTicks',
    95,
    '提高引导门槛。即使侵蚀次数够了，松手也只会坍缩一次。',
  ),

  counter: lesson(
    '用迎击事件转向并跳到反斩段',
    'parry turn surprise cut retaliate signal',
    'parry',
    'endExclusive',
    12,
    '提前收起格挡。默认来袭落在窗口外，反斩和成功信号都不会出现。',
  ),
  poison_mist: lesson(
    '把抛物线落点交给持续毒雾',
    'lob fog search toxin',
    'lob',
    'endForward',
    0.6,
    '把投掷落点拉回脚边，观察多少敌人还能在毒雾里叠层。',
  ),
  marked_blades: lesson(
    '选人和落剑分开，出手再取坐标',
    'find release drop cut',
    'find',
    'maxTargets',
    1,
    '只保留最后排一名敌人。比较发射数量，观察分散的剑雨如何变成单点狙击。',
  ),
  pulse_ring: lesson(
    '按离圆心距离改变伤害和减速',
    'ring zap slow',
    'zap',
    'edgePower',
    0,
    '取消伤害的距离加成，保留外扩、回收两次命中和随距离变化的减速。',
  ),
}

export function experiment(skill: Skill, plan: Lesson) {
  skill.steps[plan.step][plan.field] = plan.value
}

export const comparisonEnd = 240

function measure(skill: Skill, drill: Drill) {
  const world = new Preview(skill, { ...drill, visuals: false, trace: true }).seek(comparisonEnd).world
  const hits = world.traces.filter((t) => t.kind === 'hit')
  return {
    命中: world.stats.hits,
    目标数: new Set(hits.map((t) => t.target)).size,
    伤害: world.stats.damage,
    发射: world.stats.projectiles,
    格挡: world.stats.blocked,
    治疗: world.stats.healed,
    首击: hits.length ? 'W' + hits[0].t : '无',
    自身横坐标: world.hero.x.toFixed(1),
    首敌横坐标: world.actors.find((a) => a.id === 100)?.x.toFixed(1) ?? '无',
  }
}

// Use two isolated worlds so that neither seeking nor changing the trial mutates playback.
export function compareLesson(skill: Skill, plan: Lesson, drill: Drill = {}) {
  const trial = structuredClone(skill)
  experiment(trial, plan)
  const before = measure(skill, drill)
  const after = measure(trial, drill)
  return (Object.keys(before) as (keyof typeof before)[])
    .filter((key) => before[key] !== after[key])
    .map((key) => ({ key, from: before[key], to: after[key] }))
}

export function parameter(skill: Skill, plan: Lesson) {
  const step = skill.steps[plan.step]
  const field = CATALOG[step.op].fields.find((f) => f.key === plan.field)
  const label =
    field?.title ??
    ({ start: '开始帧', endExclusive: '结束帧（不含）', repeat: '重复次数' } as Record<string, string>)[
      plan.field
    ] ??
    plan.field
  const asText = (v: JsonPrimitive | undefined) =>
    typeof v === 'boolean'
      ? v
        ? '开启'
        : '关闭'
      : (field?.options?.find(([id]) => id === v)?.[1] ?? String(v))
  return label + ' ' + asText(step[plan.field] ?? field?.default) + ' → ' + asText(plan.value)
}
