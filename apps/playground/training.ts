import { skills } from '../../content'
import jobKits from '../../content/jobs.json'
import { defaultLayout, demoRoute } from './shortcuts'
import { castGuide } from './cast-state'
import { hasFollowPress } from '../skill-input'
import {
  createOpponents,
  sparringRules,
  type EnemyMode,
  type OpponentFactory,
  type Opponents,
  type ProtectionMode,
} from './enemy-ai'
import {
  TICKS,
  World,
  compile,
  validate,
  type Buff,
  type InputKey,
  JOBS,
  type Job,
  type Program,
  type Skill,
  type Status,
  type Trace,
} from '../../packages/runtime'

type Entry = ReturnType<typeof prepare>
export type Setup = { targets: number; distance: number; targetHp: number; defense: number }
export type Motion = { x: number; z: number }

/** One requested slot per frame. Held slots only feed the action that owns them. */
export type SkillButtons = { pressed?: number; held: Set<number> }

function prepare(skill: Skill, slot: number) {
  const program = compile(skill)
  const stages = program.ops
    .filter((op) => !op.signals && op.op === 'BeginStage')
    .sort((a, b) => a.start - b.start)
  const windows = program.ops
    .filter((i) => !i.signals && i.op === 'InputWindow')
    .sort((a, b) => a.start - b.start)
  return {
    skill,
    slot,
    program,
    windows,
    followPress: hasFollowPress(skill),
    guide: castGuide(skill, windows),
    legacyCharge: windows.some((w) => w.input === 'charge'),
    finalStage: stages.length > 1 ? stages.at(-1) : undefined,
    guard: program.ops.find((op) => !op.signals && op.op === 'GuardWindow'),
  }
}

const shared = (buff?: Buff) => buff?.scope === 'caster' || buff?.scope === 'target'
class ConflictingBuff extends Error {}

// A single exported skill brings its linked definitions. Rebind only shared references,
// leaving legacy inline states and the built-in library untouched.
function withOverrides(base: Skill, edit: Skill): Skill {
  if (base.id === edit.id) return edit
  let buffs: Skill['buffs']
  for (const [id, def] of Object.entries(edit.buffs ?? {})) {
    if (!shared(def) || !shared(base.buffs?.[id])) continue
    buffs ??= { ...base.buffs }
    buffs[id] = def
  }
  return buffs ? { ...base, buffs } : base
}

function linkedBook(hash: string) {
  if (hash.length > 600000) throw new Error()
  const payload: unknown = JSON.parse(decodeURIComponent(hash.slice(6)))
  if (!payload || typeof payload !== 'object' || !('id' in payload) || !('list' in payload)) throw new Error()
  const { id, list } = payload
  if (!Array.isArray(list) || !list.length || list.length > 120 || typeof id !== 'string') throw new Error()
  const ids = new Set<string>()
  const definitions = new Map<string, string>()
  const entries = list.map((item: unknown, slot) => {
    validate(item)
    if (ids.has(item.id)) throw new Error()
    ids.add(item.id)
    const entry = prepare(item, slot)
    // Compare compiled forms (including defaults) before the first cast can enter the world.
    for (const [key, def] of Object.entries(entry.program.buffs)) {
      if (!shared(def)) continue
      const value = JSON.stringify(def)
      if (definitions.has(key) && definitions.get(key) !== value)
        throw new ConflictingBuff('公共状态 ' + key + ' 定义冲突')
      definitions.set(key, value)
    }
    return entry
  })
  const index = entries.findIndex((e) => e.skill.id === id)
  if (index === -1) throw new Error()
  const previewMotion =
    'previewMotion' in payload && typeof payload.previewMotion === 'boolean'
      ? payload.previewMotion
      : undefined
  return { entries, index, edited: index, linked: true, warning: '', previewMotion }
}

function book(hash: string) {
  let warning = ''
  if (hash.startsWith('#book=')) {
    try {
      return linkedBook(hash)
    } catch (error) {
      warning =
        (error instanceof ConflictingBuff ? error.message : '编辑器传来的技能库无效') + '，已恢复内置技能'
    }
  }
  let index = 0
  if (hash.startsWith('#skill=')) {
    try {
      const data: unknown = JSON.parse(decodeURIComponent(hash.slice(7)))
      validate(data)
      const match = skills.findIndex((s) => s.id === data.id)
      const list = skills.map((s) => withOverrides(s, data))
      if (match < 0) list.unshift(data)
      const entries = list.map(prepare)
      index = Math.max(match, 0)
      return { entries, index, edited: index, linked: false, warning }
    } catch {
      warning = '编辑器传来的技能格式无效，已载入' + skills[0].name
    }
  } else if (hash.startsWith('#id=')) {
    try {
      const id = decodeURIComponent(hash.slice(4))
      const found = skills.findIndex((s) => s.id === (id === 'meteor' ? 'meteor_rain' : id))
      if (found < 0) throw new Error()
      index = found
    } catch {
      warning = '未找到指定技能，已载入' + skills[0].name
    }
  }
  return { entries: skills.map(prepare), index, edited: -1, linked: false, warning }
}

// Free dodge is a local skill using the same movement, cooldown and buff rules as any other.
function dodge(distance: number, depth: number) {
  return compile({
    version: 1,
    id: 'training_dodge',
    actionType: 'dodge',
    icon: 'counter',
    element: 'shadow',
    name: '闪避',
    duration: 17,
    cooldown: 35,
    steps: {
      run: { op: 'Pose', pose: 'dash', start: 0, endExclusive: 13 },
      dash: { op: 'Move', start: 0, endExclusive: 13, distance, depth, curve: 'out' },
      trail: { op: 'PlayCue', start: 0, cue: 'dash', ticks: 14 },
      evade: { op: 'AddBuff', start: 0, buff: 'training_evade', target: 'self' },
    },
    buffs: { training_evade: { kind: 'invulnerable', name: '闪避', duration: 11 } },
  })
}
const dash = dodge(1.8, 0)

type Detonation = {
  direct: number
  settlement: number
  targets: Set<number>
  layers: number
}

export class Training {
  readonly book: ReturnType<typeof book>
  /** Editor scenarios are opt-in for real-time play. A skill cannot schedule a hit on its owner. */
  autoIncoming = false
  private readonly mappedKeys: InputKey[] = []
  private difficulty: EnemyMode = 'off'
  aiProtection: ProtectionMode = 'first'
  private opponents?: Opponents
  private engaged = false
  readonly score = { hits: 0, damage: 0 }
  combo: number[] = []
  readonly counter: Entry
  private readonly basics = new Map<Job, Entry>()
  profile?: Job
  comboStep = -1
  castHint = ''
  detonation?: Detonation
  world!: World
  settings?: Setup
  streak = 0
  private hitAt = -Infinity
  private incomingAt?: number
  private hitPending = false
  private casting?: Entry
  private followUntil = -1

  constructor(
    hash: string,
    private notice: (message: string, untilRelease?: boolean) => void,
    private readonly createEnemies: OpponentFactory = createOpponents,
  ) {
    this.book = book(hash)
    // Exported single-skill books can omit host actions. Give fallbacks distinct input slots.
    this.counter =
      this.book.entries.find((e) => e.program.id === 'counter') ??
      prepare(
        skills.find((s) => s.id === 'counter')!,
        this.book.entries.length,
      )
    for (const job of JOBS) {
      const id = jobKits[job].basic
      this.basics.set(
        job,
        this.book.entries.find((e) => e.program.id === id) ??
          prepare(
            skills.find((s) => s.id === id)!,
            this.book.entries.length + 1 + this.basics.size,
          ),
      )
    }
    this.setCombo(demoRoute(defaultLayout(this.book.entries)))
    this.reset()
    if (this.book.warning) notice(this.book.warning)
  }

  get cancelMove() {
    return !this.world.locked(this.world.hero, 'walk') && this.world.canCancel(this.world.hero, 'move')
  }
  private canChain(program: Program) {
    return (
      !this.world.locked(this.world.hero, 'cast', program) &&
      this.world.canCancel(this.world.hero, 'skill', program)
    )
  }
  /** Test the next frame's cooldown, status locks and the target skill's cancel restrictions. */
  canStart(program: Program) {
    const { hero } = this.world
    return (
      hero.alive &&
      !this.cooldown(program) &&
      (hero.cast?.active ? this.canChain(program) : !this.world.locked(hero, 'cast', program))
    )
  }
  get cancelSkill() {
    return this.canChain(this.current.program)
  }
  get current() {
    return this.book.entries[this.book.index]
  }
  get job() {
    return this.profile ?? this.world.hero.job ?? this.current.skill.job ?? 'swordsman'
  }
  get basic() {
    return this.basics.get(this.job)!
  }
  get active() {
    return this.world.hero.cast?.active ? this.casting : undefined
  }
  /** The most recent successful cast, still available while its description is on screen. */
  get lastCast() {
    return this.casting
  }
  /** A short cast can release its projectile and finish between two rendered frames. */
  get followSource() {
    return this.active ?? (this.world.time < this.followUntil ? this.casting : undefined)
  }
  get recommended(): Setup {
    const { demo } = this.current.skill
    return { targets: demo?.targets ?? 3, distance: demo?.distance ?? 3.7, targetHp: 1000, defense: 0 }
  }

  get enemyMode() {
    return this.difficulty
  }
  get warnings() {
    return this.opponents?.warnings()
  }
  setEnemyMode(mode: EnemyMode) {
    if (mode === this.difficulty) return
    this.opponents?.stop()
    this.hitPending = false
    this.incomingAt = undefined
    this.difficulty = mode
    this.opponents = mode === 'off' ? undefined : this.createEnemies(this.world, mode)
    if (this.opponents) this.engaged = true
  }
  reset() {
    this.opponents?.stop()
    this.world = new World({
      ...(this.settings ?? this.recommended),
      respawn: true,
      trace: false,
      enemyCasts: true,
      rules: sparringRules(
        () => (this.difficulty === 'off' ? 'none' : this.aiProtection),
        (amount) =>
          this.notice((this.aiProtection === 'practice' ? '练招保护' : '稳住招式') + '  −' + amount),
      ),
    })
    this.world.hero.job = this.profile ?? this.current.skill.job ?? 'swordsman'
    this.opponents = this.difficulty === 'off' ? undefined : this.createEnemies(this.world, this.difficulty)
    this.engaged = !!this.opponents
    this.score.hits = this.score.damage = 0
    this.world.onTrace((t) => this.feedback(t))
    this.streak = 0
    this.hitPending = false
    this.hitAt = -Infinity
    this.casting = undefined
    this.castHint = ''
    this.followUntil = -1
    this.incomingAt = undefined
    this.comboStep = -1
    this.detonation = undefined
  }

  pick(index: number) {
    if (!this.book.entries[index]) return
    this.comboStep = -1
    if (this.book.index === index) return
    this.book.index = index
    this.followUntil = -1
    const { hero, stats } = this.world
    // Only stage a fresh drill before the player has moved or attacked.
    if (
      !this.engaged &&
      !this.settings &&
      !stats.casts &&
      hero.x === hero.origin.x &&
      hero.z === hero.origin.z
    )
      this.reset()
  }

  cooldown(program: Program = dash) {
    return Math.max(0, (this.world.hero.cooldowns.get(program.id) ?? 0) - this.world.time - 1)
  }

  /** Follow the strongest burn on screen. Match the actual Status, including refreshes or removals. */
  get burn() {
    let focus: Status | undefined
    for (const enemy of this.world.enemies) {
      if (!enemy.alive) continue
      for (const b of enemy.statuses) {
        if ((b.id === 'burn' || b.def.category === 'burn') && (!focus || b.stacks > focus.stacks)) focus = b
      }
    }
    return focus
  }

  setCombo(ids: string[]) {
    const slots = ids.map((id) => this.book.entries.findIndex((e) => e.program.id === id))
    if (slots.length === this.combo.length && slots.every((s, i) => s === this.combo[i])) return
    this.comboStep = -1
    this.combo = slots.includes(-1) ? [] : slots
  }

  toggleCombo() {
    if (!this.combo.length) return
    if (this.comboStep >= 0) {
      this.comboStep = -1
      this.notice('已取消后续连招')
    } else if (this.world.hero.cast?.active) this.notice('请等待当前动作结束')
    else if (
      !this.world.hero.alive ||
      this.world.locked(this.world.hero, 'cast', this.book.entries[this.combo[0]].program)
    )
      this.notice('当前无法施放')
    else this.comboStep = 0
  }

  private feedback(t: Trace) {
    if (t.kind === 'interrupt' && t.caster === this.world.hero.id) {
      this.comboStep = -1
      if (t.reason === 'hit') this.notice('受击打断 · ' + t.note)
    }
    const player = t.caster === this.world.hero.id
    if (t.kind === 'cast' && player) {
      this.detonation = undefined
      this.followUntil = -1
    }
    if (t.kind === 'damage' && t.target === this.world.hero.id) this.followUntil = -1
    if (t.kind === 'damage' && player && t.target !== this.world.hero.id) this.score.damage += t.amount
    if (
      player &&
      t.skill === 'detonate' &&
      t.target !== this.world.hero.id &&
      t.reason !== 'tick' &&
      (t.kind === 'damage' || t.kind === 'settle' || t.kind === 'blocked')
    ) {
      const result = (this.detonation ??= { direct: 0, settlement: 0, targets: new Set<number>(), layers: 0 })
      if (t.kind === 'settle') result.layers += t.consumed ?? 0
      else if (t.kind === 'damage') {
        if (t.reason === 'settle') result.settlement += t.amount
        else if (!t.reason) result.direct += t.amount
      }
      result.targets.add(t.target)
    }
    if (player && t.kind === 'hit') {
      this.score.hits++
      this.hitAt = t.t
      this.streak++
    } else if (player && t.kind === 'input' && this.casting?.guide?.hold?.id === t.step)
      this.notice(this.casting.guide.mode === 'channel' ? '引导完成' : '蓄力完成', true)
    else if (
      player &&
      t.kind === 'input' &&
      t.note === 'attack' &&
      this.casting !== this.basic &&
      this.casting?.windows.some((w) => w.id === t.step && w.mode === 'press')
    )
      this.notice('已接续')
    else if (t.kind === 'blocked' && !player && t.target === this.world.hero.id && t.reason !== 'guard')
      this.notice(t.note)
    else if (t.kind === 'damage' && !player && t.target === this.world.hero.id)
      this.notice('受到攻击  −' + t.amount)
    else if (t.kind === 'signal' && t.note === 'perfect_counter') this.notice('完美反击')
    else if (t.kind === 'warn') this.notice(t.note)
  }

  private cast(entry: Entry) {
    const c = this.world.cast(entry.program)
    if (c) {
      this.casting = entry
      this.castHint = ''
      // A shot or status from a previous cast can still emit a signal after a follow-up.
      if (entry.program.ops.some((step) => !step.signals && step.op === 'EmitSignal' && step.hudText))
        c.observeStep = (step) => {
          if (c === this.world.hero.cast && !step.signals && step.op === 'EmitSignal' && step.hudText)
            this.castHint = step.hudText
        }
      const incoming = entry.skill.demo?.incomingAt
      this.incomingAt =
        this.opponents || !this.autoIncoming || incoming === undefined ? undefined : c.started + incoming
    }
    return c
  }

  private evade({ x, z }: Motion) {
    if (this.cooldown() || !this.world.hero.alive || this.world.locked(this.world.hero, 'cast', dash)) return
    if (this.active?.windows.some((w) => w.input === 'dodge')) return
    const hero = this.world.hero
    if (hero.cast?.active && !this.world.canCancel(hero, 'skill', dash)) return
    if (x) hero.facing = x < 0 ? -1 : 1
    const size = Math.hypot(x, z)
    if (!this.world.cast(!z ? dash : dodge((1.8 * Math.abs(x)) / size, (1.8 * z) / size))) return
    this.casting = undefined
    this.incomingAt = undefined
  }

  /** Inject an ordinary incoming strike after the next action frame, exactly like the editor. */
  attackHero() {
    if (this.opponents) return this.notice('敌方 AI 已开启，切回木桩即可模拟受击')
    this.hitPending = true
  }

  /** Inputs are physical button states. Demo inputs never auto-complete a combo. */
  tick(motion: Motion, down: InputKey[], pressed: Set<InputKey>, buttons?: SkillButtons) {
    const w = this.world
    this.opponents?.tick()
    const basic = this.basic
    const repeat = buttons?.held.has(basic.slot) && !w.hero.cast?.active && !pressed.size && w.hero.alive
    const slot = buttons?.pressed ?? (repeat ? basic.slot : undefined)
    const requested =
      slot === undefined
        ? undefined
        : slot === basic.slot
          ? basic
          : slot === this.counter.slot
            ? this.counter
            : this.book.entries[slot]
    if (pressed.size || requested || !w.hero.alive) this.comboStep = -1
    const cast = w.hero.cast
    // A direct shortcut keeps the inspected skill and the current drill in place.
    const current = requested ?? this.current
    const same = this.active === current
    const attack = !!requested || pressed.has('attack')
    const continuing =
      attack &&
      same &&
      cast &&
      current.windows.some(
        (win) =>
          win.input === 'attack' &&
          win.mode === 'press' &&
          cast.next >= win.start - win.bufferTicks &&
          cast.next < win.endExclusive,
      )
    // A valid command takes this tick, including the buffered edge. Do not take a walk step too.
    let consumed = !!continuing
    if (
      attack &&
      !continuing &&
      !(same && current.finalStage) &&
      (!cast?.active || this.canChain(current.program))
    ) {
      const next = this.cast(current)
      // A shortcut can cancel recovery and turn on the same tick. Never rotate
      // the previous cast (its arrows and summons may still be active).
      if (next && motion.x) next.facing = w.hero.facing = motion.x < 0 ? -1 : 1
      consumed = !!next
    } else if (pressed.has('dodge')) {
      this.evade(motion)
      consumed = w.hero.cast !== cast
    }
    if (!consumed) w.walk(motion.x, motion.z)
    // Queue only the next cast. Preserve the world, current facing, hit-stop, HP and cooldowns.
    if (this.comboStep >= 0 && !w.hero.cast?.active) {
      const index = this.combo[this.comboStep]
      const entry = this.book.entries[index]
      if (!this.cast(entry)) {
        this.comboStep = -1
        this.notice(entry.skill.name + (this.cooldown(entry.program) ? '冷却中' : '暂时无法施放'))
      }
    }
    const hit = this.hitPending
    this.hitPending = false
    if (hit && (!w.hero.cast || !w.hero.alive)) this.notice('先施放技能，再测试受击')
    // Other skill keys must not confirm an open combo window or keep a charge held.
    let ticks = down
    const active = this.active
    const held = active && (buttons?.pressed === active.slot || buttons?.held.has(active.slot))
    const legacy = active?.legacyCharge && (held || down.includes('attack')) && !down.includes('charge')
    if (held || legacy) {
      this.mappedKeys.length = 0
      this.mappedKeys.push(...down)
      if (held && !down.includes('attack')) this.mappedKeys.push('attack')
      if (legacy) this.mappedKeys.push('charge')
      ticks = this.mappedKeys
    }
    w.step(ticks, hit || w.time + 1 === this.incomingAt)
    if (this.profile && !w.hero.cast?.active) w.hero.job = this.profile
    const ended = w.hero.cast
    if (active && ended?.endReason === 'finish' && ended.frame === active.program.duration - 1) {
      // Display only. Missed stages and interrupted actions never advance the guide.
      this.followUntil = w.time + 45
    }
    if (this.comboStep >= 0 && !w.hero.cast?.active) {
      this.comboStep = this.comboStep + 1 < this.combo.length ? this.comboStep + 1 : -1
    }
    if (w.time - this.hitAt > 1.6 * TICKS) this.streak = 0
  }
}
