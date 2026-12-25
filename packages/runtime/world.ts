import type { ProjectileCommand } from '../compiler'
import { LIMITS, prune } from './arena'
import { BattleOutput, poseProgress } from './output'
import { ProjectileSystem } from './projectiles'
import { StatusSystem } from './statusSystem'
import { clamp, dist2 } from './geometry'
export { LIMITS } from './arena'
import { queryFor, select, TargetLists, type TargetOptions, type TargetPurpose } from './targeting'
import { Actor, DEFAULT_RADII } from './model'
import type { Cast, Entity, WorldPoint, FlightPath } from './model'
import type { Anchor } from '../schema/model'
import { isAirborneMotion, referenceSocket, snapshot } from './flight'
import { projectRules } from './project'
import { Timeline } from './timeline'
import { LocalBattle, type HitEvent } from './combat'
import {
  defaultReaction,
  statusLock,
  type ActionGate,
  type Control,
  type BattleRules,
  type DamageSource,
} from './rules'
import type { SpawnOptions } from './commands'
import { matchesOwner, countBuffs } from './status'
import type {
  Bullet,
  CollisionFrame,
  Context,
  Effect,
  InputKey,
  Instruction,
  Command,
  ExtensionInstruction,
  Point,
  Program,
  Span,
  Status,
  Trace,
  TraceKind,
  Volume,
  WorldOptions,
} from './model'

// Earlier precompiled plans omit neutral modifiers. Compare once per program, outside the tick loop.
function statusDefinitionKey(def: Status['def']) {
  const data = {
    ...def,
    moveRate: def.moveRate ?? 0,
    dealtRate: def.dealtRate ?? 0,
    takenRate: def.takenRate ?? 0,
    healRate: def.healRate ?? 0,
  }
  return JSON.stringify(data, Object.keys(data).sort())
}

const blank: Context = {}
const zero = { x: 0, y: 0, z: 0 }
const noKeys: readonly InputKey[] = []
const ease = (a: number, c: string) =>
  c === 'out' ? 1 - (1 - a) ** 2 : c === 'in' ? a * a : c === 'smooth' ? a * a * (3 - 2 * a) : a
const num = (v: number | undefined, d: number, lo: number, hi: number) =>
  Number.isFinite(v) ? clamp(v!, lo, hi) : d
/** Fixed-tick local simulation. The public surface has no dependency on a renderer, DOM or clock. */
export class World extends Timeline {
  readonly entities: Entity[] = []
  readonly battle: LocalBattle
  readonly rules: Readonly<BattleRules>
  readonly actors: Actor[] = []
  readonly enemies: Actor[] = []
  readonly players: Actor[] = []
  // Keep passive drills on the player-only fast path until another team actually casts.
  private casters = this.players
  private readonly output = new BattleOutput(this)
  readonly traces = this.output.traces
  readonly effects = this.output.effects
  private readonly statuses = new StatusSystem(this, this.output, {
    resists: this.resists.bind(this),
    rejected: this.rejected.bind(this),
    resolveHit: this.resolveHit.bind(this),
    stopCast: this.stopCast.bind(this),
    warn: this.warn.bind(this),
  })
  readonly areas: Volume[] = []
  readonly inspection?: CollisionFrame
  private readonly projectiles = new ProjectileSystem(this, this.output, {
    exhausted: () => this.exhausted,
    spend: this.spend.bind(this),
    warn: this.warn.bind(this),
    opponents: this.opponents.bind(this),
    nearest: this.nearest.bind(this),
    hit: (shot, a, emitter, ratio) => this.hit(shot.cast, shot.step, a, emitter, ratio, shot),
    requestHit: this.requestHit.bind(this),
  })
  readonly bullets = this.projectiles.pool.items
  get activeProjectiles() {
    return this.projectiles.pool.size
  }
  readonly stats = {
    casts: 0,
    hits: 0,
    damage: 0,
    healed: 0,
    kills: 0,
    projectiles: 0,
    peakProjectiles: 0,
    blocked: 0,
    warnings: 0,
  }
  readonly options: Required<Omit<WorldOptions, 'rules'>>
  private readonly targetLists = new TargetLists()
  private actorIndex?: Map<number, Actor>
  private definitions = new Map<string, string>()
  private checked = new WeakSet<Program>()
  constructor(o: WorldOptions = {}) {
    super()
    this.rules = Object.freeze({ ...projectRules(), ...o.rules })
    this.battle = new LocalBattle(this.rules, this.absorb.bind(this))
    const targets = Math.round(num(o.targets, 3, 1, LIMITS.maxTargets)),
      players = Math.round(num(o.players, 1, 1, LIMITS.maxPlayers))
    const bounds = Object.freeze({
      x: num(o.bounds?.x, LIMITS.x, 0.1, 1e5),
      z: num(o.bounds?.z, LIMITS.z, 0.1, 1e5),
    })
    const distance = num(o.distance, 3.7, 0.5, 12)
    this.options = {
      targets,
      players,
      bounds,
      walkSpeed: num(o.walkSpeed, 0.069, 0, 1e5),
      knockbackDecay: num(o.knockbackDecay, 0.76, 0, 0.9999),
      respawnTicks: Math.round(num(o.respawnTicks, 85, 1, 1e5)),
      playerRadius: num(o.playerRadius, DEFAULT_RADII.player, 0, 1e5),
      targetRadius: num(o.targetRadius, DEFAULT_RADII.enemy, 0, 1e5),
      enemyAttack: num(o.enemyAttack, 85, 0, 1e5),
      enemyCasts: !!o.enemyCasts,
      distance,
      targetHp: Math.round(num(o.targetHp, 1000, 1, 1e8)),
      playerHp: Math.round(num(o.playerHp, 1000, 1, 1e8)),
      attack: num(o.attack, 100, 0, 1e5),
      defense: num(o.defense, 0, 0, 1e5),
      trace: o.trace !== false,
      visuals: o.visuals !== false,
      inspectCollisions: !!o.inspectCollisions,
      respawn: !!o.respawn,
      budget: num(o.budget, 4096, 1, 1e5),
      spawnLimit: Math.round(num(o.spawnLimit, LIMITS.projectiles, 1, 1e4)),
    }
    if (this.options.inspectCollisions) this.inspection = { hitTargets: new Set(), chains: [], travelled: [] }
    const origin = Math.max(-bounds.x, Math.min(-2.9, bounds.x - 0.5 - distance))
    for (let k = 0; k < players; k++) {
      const a = new Actor(
        k + 1,
        'player',
        origin,
        players === 1 ? 0 : (k / (players - 1) - 0.5) * Math.min(5, bounds.z * 2),
        this.options.playerHp,
        this.options.attack,
        0,
        this.options.playerRadius,
      )
      this.actors.push(a)
      this.players.push(a)
    }
    for (let k = 0; k < targets; k++) {
      const row = k % 3
      const x =
        targets <= 5
          ? origin + distance + k * (targets <= 3 ? 1.48 : 1.18)
          : origin + distance + (k % 7) * 0.75
      const z =
        targets <= 5
          ? k === 0
            ? 0
            : row === 1
              ? -0.88
              : row === 2
                ? 0.76
                : 0
          : k === 0
            ? 0
            : (((k * 11) % 17) / 16 - 0.5) * 5
      const a = new Actor(
        100 + k,
        'enemy',
        clamp(x, -bounds.x + Math.min(0.3, bounds.x * 0.1), bounds.x - Math.min(0.25, bounds.x * 0.1)),
        clamp(z, -bounds.z, bounds.z),
        this.options.targetHp,
        this.options.enemyAttack,
        this.options.defense,
        this.options.targetRadius,
      )
      this.actors.push(a)
      this.enemies.push(a)
    }
  }
  private locate(a: Actor, x: number, z: number) {
    const bounds = this.options.bounds
    a.x = clamp(x, -bounds.x, bounds.x)
    a.z = clamp(z, -bounds.z, bounds.z)
  }
  /** Actor identities are stable for the lifetime of this training arena. */
  getActor(id: number) {
    this.actorIndex ??= new Map(this.actors.map((a) => [a.id, a]))
    return this.actorIndex.get(id)
  }
  /** Vortices follow the caster. All other effects keep their original world anchor. */
  effectOrigin(e: Effect): Point {
    return e.cue === 'vortex' ? (this.getActor(e.source) ?? e) : e
  }
  get hero() {
    return this.players[0]
  }
  /** Gameplay still scheduled. Visual effects and idle cooldowns do not keep a drill alive. */
  get pending() {
    return (
      this.entities.length > 0 ||
      this.activeProjectiles > 0 ||
      this.actors.some((a) => a.cast?.active || a.statuses.length)
    )
  }
  onTrace(f: (t: Trace) => void) {
    return this.output.onTrace(f)
  }
  /** Pure input permission query. The actual request still checks cooldown and status locks. */
  canCancel(actor: Actor, input: 'move' | 'skill', next?: Program) {
    const cast = actor.cast
    if (!cast?.active || cast.paused) return false
    const granted = !!cast.cancelPoint?.[input === 'move' ? 'allowMove' : 'allowSkill']
    return this.rules.cancel?.(cast, input, next, granted) ?? granted
  }
  private opponents(a: Actor) {
    return a.team === 'player' ? this.enemies : this.players
  }
  /** Schedule one of our actors on the next tick. Enemy actors require opt-in. */
  cast(program: Program, actor = this.hero, replace = false) {
    const guest = !this.players.includes(actor)
    if (
      (guest && (!this.options.enemyCasts || this.getActor(actor.id) !== actor)) ||
      !actor.alive ||
      this.locked(actor, 'cast', program) ||
      ((actor.cooldowns.get(program.id) ?? 0) > this.time + 1 && !replace)
    )
      return
    if (actor.cast?.active && !replace && !this.canCancel(actor, 'skill', program)) return
    if (!this.checked.has(program)) {
      for (const step of program.ops) {
        if (step.signals && !step.handler)
          throw new Error('时间轴计划缺少项目执行器，请用 compile() 加载作者数据 ' + step.op)
      }
      const pending = new Map<string, string>()
      for (const [id, def] of Object.entries(program.buffs)) {
        if (def.scope === 'skill') continue
        const known = this.definitions.get(id)
        const key = statusDefinitionKey(def)
        if (known && known !== key) throw new Error('同一场战斗的公共状态定义冲突 ' + id)
        if (!known) pending.set(id, key)
      }
      for (const [id, key] of pending) this.definitions.set(id, key)
      this.checked.add(program)
    }
    if (actor.cast?.active) this.stopCast(actor, replace ? 'interrupt' : 'skill')
    const c = this.createCast(program, actor)
    if (program.job) actor.job = program.job
    if (guest) this.casters = this.actors
    this.stats.casts++
    actor.cast = c
    actor.cooldowns.set(program.id, this.time + 1 + program.cooldown)
    return c
  }
  /** A project-authorized priority action uses voluntary cleanup. Normal dodge requests go through cast(). */
  cancelForSkill(actor = this.hero) {
    this.stopCast(actor, 'skill')
  }
  interrupt(actor = this.hero) {
    this.stopCast(actor, 'interrupt')
  }
  private stopCast(actor: Actor, reason: Exclude<Cast['endReason'], 'finish' | undefined>) {
    const cast = actor.cast
    if (!cast?.active) return
    this.cancel(cast, reason)
  }
  /** Fraction of ordinary walk speed, after status and project modifiers. */
  walk(dx: number, dz: number, a = this.hero, pace = 1) {
    if (!a.alive || this.locked(a, 'walk')) return
    const size = Math.hypot(dx, dz)
    const speed = size ? this.walkSpeed(a) * num(pace, 0, 0, 1) : 0
    if (size && !speed) return
    if (a.cast?.active) {
      if (!size || !this.canCancel(a, 'move')) return
      this.stopCast(a, 'move')
    }
    if (size > 0) {
      if (dx) a.facing = dx < 0 ? -1 : 1
      this.locate(a, a.x + (dx / size) * speed, a.z + (dz / size) * speed)
      a.pose = 'run'
    } else a.pose = 'idle'
  }
  step(input: readonly InputKey[] = noKeys, incoming = false, interrupt = false) {
    this.beginFrame(this.options.budget)
    this.output.beginFrame()
    if (interrupt) this.interrupt()
    this.areas.length = 0
    if (this.inspection) {
      this.inspection.hitTargets.clear()
      this.inspection.chains.length = 0
      this.inspection.travelled.length = 0
    }
    for (const a of this.actors) {
      if (!a.alive) {
        a.pose = 'fall'
        a.progress = clamp((this.time - a.deadAt) / 25, 0, 1)
        if (this.options.respawn && this.time - a.deadAt >= this.options.respawnTicks) {
          a.hp = a.maxHp
          this.locate(a, a.origin.x, a.origin.z)
          a.pose = 'idle'
          a.progress = 0
        }
        continue
      }
      if (a.statuses.length) this.statuses.update(a)
      if (!a.alive) continue
      if (Math.abs(a.vx) + Math.abs(a.vz) > 0.0001) {
        this.locate(a, a.x + a.vx, a.z + a.vz)
        a.vx *= this.options.knockbackDecay
        a.vz *= this.options.knockbackDecay
      }
      if (a.team === 'enemy' && !a.cast?.active) a.facing = a.x >= this.hero.x ? -1 : 1
    }
    for (const actor of this.casters) {
      const c = actor.cast
      if (!c?.active || !actor.alive) continue
      const locked = this.locked(actor, 'advance')
      const previous = c.frame
      this.advance(c, actor.team === 'player' ? input : noKeys, locked)
      if (c.active && (c.phase || c.frame === previous)) {
        for (const sp of c.spans) {
          const s = sp.step
          if (s.op === 'HitWindow' && c.frame === previous && this.options.visuals) this.volume(c, s, blank)
          if (s.op === 'Pose' && c.phase) {
            const duration = s.endExclusive - sp.start
            actor.progress = poseProgress(s, Math.min(duration - 1, c.frame - sp.start + c.phase), duration)
          }
        }
      }
    }
    if (incoming) this.incoming()
    this.projectiles.advance()
    if (this.entities.length) this.updateEntities()
    // Resolve branches after incoming attacks and projectile callbacks too. No extra old-phase tick.
    for (const actor of this.casters) {
      const c = actor.cast
      if (c?.jump !== undefined) this.commit(c)
    }
    return this
  }

  locked(actor: Actor, action: ActionGate, program?: Program) {
    return (this.rules.locked ?? statusLock)(actor, action, program)
  }
  walkSpeed(a: Actor) {
    const scale = a.statuses.length ? Math.max(0, 1 + a.rate('moveRate')) : 1
    const k = this.rules.moveSpeed?.(a, scale) ?? scale
    if (!Number.isFinite(k)) throw new RangeError('移动倍率必须是有限值')
    return this.options.walkSpeed * Math.max(0, k)
  }
  private armored(a: Actor) {
    return a.has('armor') || (!!a.cast?.active && a.cast.spans.some((sp) => sp.step.op === 'ArmorWindow'))
  }
  private resists(kind: Control, target: Actor, c: Cast, s: Instruction) {
    const reason = this.rules.control?.(kind, target, c, s)
    if (reason) return reason
    if (this.armored(target)) return 'control_immune'
    if ((kind === 'push' || kind === 'pull') && (target.has('freeze') || target.has('stun')))
      return 'immobilized'
  }
  protected stacks(c: Cast, actor: Actor, id: string) {
    return actor.statuses.find((b) => matchesOwner(b, c, id))?.stacks ?? 0
  }
  protected target(c: Cast, by: string, ctx: Context, step?: Instruction) {
    return by === 'self' ? c.actor : by === 'nearest' ? this.nearest(c.actor, 'nearest', c, step) : ctx.target
  }
  protected notice(c: Cast, kind: TraceKind, id: string, note: string, amount?: number) {
    if (kind === 'warn') this.stats.warnings++
    // All cancellation paths, including Timeline.cancel(), reach this point once.
    if (kind === 'interrupt' && c.endReason && c.endReason !== 'finish')
      this.projectiles.pool.cancel(c, c.endReason)
    if (kind === 'finish' || kind === 'interrupt') {
      this.output.endCast(c)
      if (c.actor.alive) {
        c.actor.pose = 'idle'
        c.actor.progress = 0
      }
    }
    this.output.log(
      c,
      kind,
      id,
      c.actor,
      note,
      amount,
      c.program.element,
      undefined,
      kind === 'interrupt' ? c.endReason : undefined,
    )
  }
  protected beginActionFrame(c: Cast) {
    c.actor.pose = 'idle'
    c.actor.progress = 0
  }
  protected span(c: Cast, sp: Span) {
    const s = sp.step,
      elapsed = c.frame - sp.start,
      duration = s.endExclusive - sp.start,
      a = c.actor
    if (s.op === 'Pose') {
      a.pose = s.pose
      a.progress = poseProgress(s, elapsed, duration)
    } else if (s.op === 'Move') {
      if (this.locked(a, 'walk', c.program)) return
      const k = ease((elapsed + 1) / duration, s.curve) - ease(elapsed / duration, s.curve)
      this.locate(a, a.x + k * s.distance * c.facing, a.z + k * s.depth)
    } else if (s.op === 'HitWindow') this.query(c, s, blank, sp.touched)
  }
  private latestShot(c: Cast, key: string) {
    if (!key.startsWith('shot:')) return
    const step = key.slice(5)
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]
      if (!b.removed && b.cast === c && b.step.id === step) return b
    }
  }
  private basePoint(
    c: Cast,
    anchor: Anchor,
    ctx: Context,
    name: string,
    s: Command<
      | 'HitWindow'
      | 'AreaQuery'
      | 'FindTarget'
      | 'CapturePoint'
      | 'SpawnProjectile'
      | 'Chain'
      | 'PlayCue'
      | 'Teleport'
    >,
    end = false,
  ): (Point & Pick<Bullet, 'y' | 'mount'>) | undefined {
    if (anchor === 'object') {
      const key = end && s.op === 'SpawnProjectile' ? s.endObject : s.object
      const contact = ctx.shot && key === 'shot:' + ctx.shot.step.id ? ctx.shot : undefined
      let obj: Point | undefined = this.rules.object?.(key, c, s) ?? contact ?? this.latestShot(c, key)
      if (!obj && /^\d+$/.test(key)) obj = this.getActor(Number(key))
      if (
        obj &&
        Number.isFinite(obj.x) &&
        Number.isFinite(obj.z) &&
        (!('y' in obj) || obj.y === undefined || Number.isFinite(obj.y)) &&
        (!(obj instanceof Actor) || obj.alive)
      )
        return obj
      return
    }
    if (anchor === 'world') return zero
    if (anchor === 'point') return c.points?.get(name)
    return anchor === 'hit' ? (ctx.point ?? ctx.target) : this.target(c, anchor, ctx, s)
  }
  private origin(
    c: Cast,
    s: Command<'HitWindow' | 'AreaQuery' | 'FindTarget' | 'Chain' | 'PlayCue'>,
    ctx: Context,
  ): Point | undefined {
    const a = this.basePoint(c, s.anchor, ctx, s.point, s)
    if (!a) return
    const p = snapshot(
      a,
      'forward' in s ? s.forward : 0,
      'offsetZ' in s ? s.offsetZ : 0,
      s.anchor === 'world' ? 1 : c.facing,
    )
    if (s.op === 'PlayCue' && s.anchor === 'object' && a.y !== undefined)
      return Object.assign(p, { y: a.y, mount: a.mount })
    return p
  }

  /** Resolve a socket once, then offset in the cast's facing basis. Z is always world depth. */
  private sourcePoint(c: Cast, s: Command<'SpawnProjectile' | 'CapturePoint'>, ctx: Context) {
    const a = this.basePoint(c, s.anchor, ctx, s.point, s)
    if (!a) return
    const owner = a instanceof Actor ? a : s.anchor === 'hit' ? ctx.target : undefined
    let base: Point & { y?: number } = a
    let mount: Bullet['mount']
    if (s.socket && s.anchor !== 'point' && s.anchor !== 'world') {
      const custom = owner && this.rules.socket?.(owner, s.socket, c, s)
      const mounted = custom ?? (owner && referenceSocket(owner, s.socket))
      if (
        !mounted ||
        !Number.isFinite(mounted.x) ||
        !Number.isFinite(mounted.y) ||
        !Number.isFinite(mounted.z)
      ) {
        this.notice(c, 'warn', s.id, '挂点不可用 ' + s.socket)
        return
      }
      base = mounted
      if (!custom && owner) mount = { offsetX: mounted.x - owner.x + s.forward * c.facing, depth: owner.z }
    } else if (s.anchor === 'hit' && 'kind' in a && a.kind === 'ballista') mount = { offsetX: 0, depth: 0 }
    const from: WorldPoint = {
      x: base.x + s.forward * (s.anchor === 'world' ? 1 : c.facing),
      y: (base.y ?? 0) + (s.offsetY ?? 0),
      z: base.z + s.offsetZ,
    }
    return { base, from, owner, center: owner ?? (s.anchor === 'object' ? a : undefined), mount }
  }
  protected command(c: Cast, s: Instruction, ctx: Context) {
    const a = c.actor
    const target = this.target(c, 'target' in s ? (s.target ?? 'hit') : 'hit', ctx, s)
    if (s.signals) {
      if (s.handler) this.extension(c, s, ctx, target)
      return
    }
    switch (s.op) {
      case 'HitEvent':
      case 'Heal':
        if (target?.alive) this.requestHit(c, s, target, ctx)
        break
      case 'Knockback':
        if (target?.alive) {
          const pivot = s.anchor === 'point' ? c.points?.get(s.point) : a
          if (!pivot) break
          const reason = this.resists(s.force < 0 ? 'pull' : 'push', target, c, s)
          if (reason) return this.rejected(c, s, target, reason)
          const d = Math.hypot(target.x - pivot.x, target.z - pivot.z)
          const force = s.anchor === 'point' ? Math.max(-d, s.force) : s.force
          const impulse = force * (1 - this.options.knockbackDecay)
          target.vx += (d ? (target.x - pivot.x) / d : c.facing) * impulse
          target.vz += (d ? (target.z - pivot.z) / d : 0) * impulse
          this.output.log(c, 'knockback', s.id, target, '击退', force)
          this.raise(c, s.id + '.applied', { target })
        }
        break
      case 'AddBuff':
        if (target?.alive) this.statuses.apply(c, s, target, ctx.rangeRatio)
        break
      case 'RemoveBuff':
      case 'SettleBuff':
        if (target?.alive) this.statuses.consume(c, s, target)
        break
      case 'CapturePoint': {
        const value = this.sourcePoint(c, s, ctx)
        if (!value) break
        const { from, owner } = value
        ;(c.points ??= new Map()).set(s.slot, {
          ...from,
          stepId: s.id,
          facing: s.anchor === 'world' ? 1 : c.facing,
        })
        this.output.log(c, 'point', s.id, owner ?? a, s.slot, 0, c.program.element, { from })
        this.raise(c, s.id + '.captured', { point: from, target: owner })
        break
      }
      case 'SpawnProjectile':
        this.spawn(c, s, ctx)
        break
      case 'EndProjectile': {
        const shot = this.latestShot(c, 'shot:' + s.launcher)
        if (!shot) this.raise(c, s.id + '.empty')
        else {
          this.projectiles.pool.detonate(shot)
          this.raise(c, s.id + '.ended', { point: shot })
        }
        break
      }
      case 'FindTarget': {
        const volume = this.volume(c, s, ctx)
        const selected = volume ? this.inVolume(c, s, volume) : []
        this.targetLists.save(c, s, selected)
        this.dispatchTargets(c, s, selected, ctx.emitter)
        break
      }
      case 'TargetOperation':
        this.dispatchTargets(c, s, this.targetLists.read(this, c, s.list, s))
        break
      case 'AreaQuery':
        this.query(c, s, ctx)
        break
      case 'Chain':
        this.chain(c, s, ctx)
        break
      case 'FaceTarget':
        if (target && target.x !== a.x) {
          a.facing = target.x < a.x ? -1 : 1
          c.facing = a.facing
        }
        break
      case 'Teleport': {
        if (this.locked(a, 'walk', c.program)) break
        // Older plans were always relative to the caster.
        const origin = this.basePoint(c, s.anchor ?? 'self', ctx, s.point, s)
        if (!origin) break
        this.locate(a, origin.x + (s.anchor === 'world' ? 1 : c.facing) * s.distance, origin.z + s.depth)
        this.output.log(c, 'move', s.id, a, '瞬移', s.distance)
        break
      }
      case 'EmitSignal':
        this.output.log(c, 'signal', s.id, target ?? a, s.signal)
        break
      case 'SceneDim':
      case 'CameraShake':
      case 'PlaySound':
        if (!s.positiveOnly || (ctx.amount ?? 0) > 0) this.output.present(c, s, ctx)
        break
      case 'PlayCue': {
        if (s.positiveOnly && (ctx.amount ?? 0) <= 0) break
        if (s.bindLanding) {
          const shot = s.anchor === 'object' && this.latestShot(c, s.object)
          if (!shot || !shot.path) break
          const at = snapshot(shot.path.to, s.forward, s.offsetZ, c.facing)
          this.output.playCue(c, s, at, ctx.target ?? a, ctx.emitter, shot)
          break
        }
        const p = this.origin(c, s, ctx)
        const end = s.endPoint ? c.points?.get(s.endPoint) : ctx.emitter
        if (p && (!s.endPoint || end)) {
          // Named endpoints use the same ground projection as the origin.
          this.output.playCue(c, s, p, ctx.target ?? a, s.endPoint && end ? { x: end.x, z: end.z } : end)
        }
        break
      }
    }
  }

  private extension(c: Cast, s: ExtensionInstruction, ctx: Context, target?: Actor) {
    const { time } = this
    let active = true
    const check = () => {
      if (!active) throw new Error('命令上下文已结束 ' + s.id)
    }
    try {
      s.handler!({
        cast: c,
        step: s,
        caster: c.actor,
        target,
        point: ctx.point,
        emitter: ctx.emitter,
        time,
        selectTargets: (options = {}) => {
          check()
          return select(this, queryFor(this, 'select', options, c, s))
        },
        getTargetList: (list = 'targets') => {
          check()
          return this.targetLists.read(this, c, list, s)
        },
        emit: (signal) => {
          check()
          if (signal === 'start' || !s.signals?.includes(signal)) throw new Error('命令未声明信号 ' + signal)
          this.entityEvent(c, s, signal, target, ctx.point)
        },
        cue: (cue, ticks, scale) => {
          check()
          this.output.fx(c, cue, ctx.point ?? target ?? c.actor, s.element, ticks, scale)
        },
        spawn: (opts) => {
          check()
          return this.createEntity(c, s, target, opts)
        },
      })
    } finally {
      active = false
    }
  }
  private entityEvent(c: Cast, s: ExtensionInstruction, name: string, target?: Actor, point?: Point) {
    const signal = s.id + '.' + name
    this.output.log(c, 'signal', s.id, target ?? c.actor, signal)
    this.raise(c, signal, { target, point: point ?? target ?? c.actor })
  }
  private createEntity(c: Cast, step: ExtensionInstruction, target: Actor | undefined, opts: SpawnOptions) {
    const { kind, interval, offset, ticks } = opts
    if (
      this.entities.length >= LIMITS.entities ||
      !Number.isSafeInteger(ticks) ||
      ticks < 1 ||
      ticks > 3600 ||
      !Number.isSafeInteger(interval) ||
      interval < 1 ||
      !Number.isFinite(offset)
    )
      return false
    this.entities.push({
      kind,
      cast: c,
      step,
      target,
      x: clamp(c.actor.x + offset * c.facing, -this.options.bounds.x, this.options.bounds.x),
      z: c.actor.z,
      start: this.time,
      expires: this.time + ticks,
      interval,
    })
    return true
  }
  /** New instances created by a pulse start on the next world tick. */
  private updateEntities() {
    const count = this.entities.length
    for (let i = 0; i < count; i++) {
      const ent = this.entities[i],
        age = this.time - ent.start
      if (age === 0) continue
      const expired = this.time >= ent.expires
      if (!expired && age % ent.interval !== 0) continue
      const { cast: c, step: s } = ent
      const name = expired ? 'expire' : 'pulse'
      if (!s.signals?.includes(name)) continue
      const original = ent.target
      const target =
        ent.kind !== 'ballista' &&
        original?.alive &&
        (!this.rules.target ||
          this.rules.target(original, queryFor(this, 'entity', { origin: ent, maxTargets: 1 }, c, s)))
          ? original
          : this.nearest(ent, 'entity', c, s)
      if (ent.kind === 'ballista') ent.target = target
      else if (!expired && target) this.output.fx(c, 'arc', ent, s.element, 10, 0.65, 0, target)
      this.entityEvent(c, s, name, target, ent)
    }
    prune(this.entities, (ent) => ent.expires > this.time)
  }

  /** A fresh ordered result. The actors themselves remain owned by this World. */
  selectTargets(options: TargetOptions = {}) {
    return select(this, queryFor(this, 'select', options))
  }
  getTargetList(cast: Cast, list = 'targets') {
    return this.targetLists.read(this, cast, list)
  }
  private nearest(
    from: Point,
    purpose: TargetPurpose,
    c: Cast,
    s?: Instruction,
    skip?: Set<number>,
    maxDist = Infinity,
  ) {
    const chain = purpose === 'chain' && s && 'side' in s ? s : undefined
    if (
      this.rules.candidates ||
      this.rules.target ||
      this.rules.compareTargets ||
      (chain && (chain.side !== 'enemy' || chain.sort !== 'nearest'))
    ) {
      return select(
        this,
        queryFor(
          this,
          purpose,
          {
            origin: from,
            maxTargets: 1,
            exclude: skip,
            range: maxDist,
            side: chain?.side,
            sort: chain?.sort,
            excludeSelf: chain?.excludeSelf,
            targetRule: s && 'targetRule' in s ? s.targetRule : undefined,
          },
          c,
          s,
        ),
      )[0]
    }
    // No temporary query or result for default homing updates.
    let winner: Actor | undefined,
      best = maxDist * maxDist
    for (const a of this.opponents(c.actor)) {
      if (!a.alive || skip?.has(a.id)) continue
      const d = dist2(a, from)
      if (d < best || (d === best && (!winner || a.id < winner.id))) {
        winner = a
        best = d
      }
    }
    return winner
  }
  private hit(
    c: Cast,
    s: Instruction,
    a: Actor,
    emitter?: Context['emitter'],
    rangeRatio?: number,
    shot?: Bullet,
  ) {
    this.stats.hits++
    this.inspection?.hitTargets.add(a.id)
    this.output.log(c, 'hit', s.id, a, s.label)
    if (shot?.removed) return
    this.raise(c, s.id + '.hit', { target: a, point: a, emitter, rangeRatio, shot })
  }
  /** Project the live XZ bounds without resolving any hits or advancing a cast. */
  projectArea(c: Cast, s: Command<'HitWindow' | 'AreaQuery' | 'FindTarget'>, ctx: Context = blank) {
    const p = this.origin(c, s, ctx)
    if (!p) return
    const v: Volume = {
      ...p,
      id: s.id,
      shape: s.shape,
      width: s.width,
      depth: s.depth,
      radius: s.radius,
      angle: s.angle,
      facing: c.facing,
    }
    if (s.shape === 'segment') {
      const end = c.points?.get(s.endPoint)
      if (!end) return
      v.end = { x: end.x, z: end.z }
    }
    if (s.op === 'FindTarget') v.selection = true
    if (c.actor.team === 'enemy') v.hostile = true
    return v
  }
  private volume(c: Cast, s: Command<'HitWindow' | 'AreaQuery' | 'FindTarget'>, ctx: Context) {
    const v = this.projectArea(c, s, ctx)
    if (v) this.areas.push(v)
    return v
  }
  private inVolume(
    c: Cast,
    s: Command<'HitWindow' | 'AreaQuery' | 'FindTarget'>,
    volume: Volume,
    touched?: Map<number, number>,
    eventTarget?: Actor,
  ) {
    return select(this, {
      purpose: s.op === 'FindTarget' ? 'find' : 'area',
      origin: volume,
      volume,
      caster: c.actor,
      cast: c,
      step: s,
      side: s.side ?? 'enemy',
      sort: s.sort ?? 'nearest',
      maxTargets: s.maxTargets,
      excludeSelf: s.excludeSelf,
      targetRule: s.targetRule,
      filter:
        s.op === 'AreaQuery' && s.onlyEventTarget
          ? (a) => a === eventTarget
          : touched
            ? (a) => {
                const last = touched.get(a.id)
                return last === undefined || (s.op === 'HitWindow' && !!s.rehit && c.frame - last >= s.rehit)
              }
            : undefined,
    })
  }
  private query(c: Cast, s: Command<'HitWindow' | 'AreaQuery'>, ctx: Context, touched?: Map<number, number>) {
    const volume = this.volume(c, s, ctx)
    if (!volume) return
    for (const a of this.inVolume(c, s, volume, touched, ctx.target)) {
      if (this.exhausted) break
      if (!a.alive) continue
      touched?.set(a.id, c.frame)
      this.hit(c, s, a, ctx.emitter)
    }
  }
  private dispatchTargets(
    c: Cast,
    s: Command<'FindTarget' | 'TargetOperation'>,
    targets: Actor[],
    emitter?: Context['emitter'],
  ) {
    this.output.log(c, 'targets', s.id, targets[0] ?? c.actor, s.list, targets.length, c.program.element, {
      targets,
    })
    if (!targets.length) return this.raise(c, s.id + '.empty')
    if (s.op === 'FindTarget')
      this.raise(c, s.id + '.found', { target: targets[0], point: targets[0], emitter })
    for (let i = 0; i < targets.length && !this.exhausted; i++) {
      const target = targets[i]
      if (target.alive)
        this.raise(c, s.id + (i < s.maxTargets ? '.each' : '.rest'), { target, point: target, emitter })
    }
  }
  private chain(c: Cast, s: Command<'Chain'>, ctx: Context) {
    let from = this.origin(c, s, ctx)
    if (!from) return
    const skip = new Set<number>()
    if (s.anchor === 'hit' && ctx.target) skip.add(ctx.target.id)
    for (let i = 0; i < s.count && !this.exhausted; i++) {
      const to = this.nearest(from, 'chain', c, s, skip, s.range)
      this.inspection?.chains.push({
        id: s.id,
        from: { x: from.x, z: from.z },
        to: to && { x: to.x, z: to.z },
        range: s.range,
      })
      if (!to) break
      skip.add(to.id)
      this.output.fx(c, 'arc', from, c.program.element, 14 + i * 3, 1, i, to, true)
      this.hit(c, s, to)
      from = to
    }
  }

  private absorb(c: Cast, step: string, target: Actor, amount: number) {
    // Most hits have no shields. Snapshot only from the first shield because
    // depletion can trigger nested removal callbacks.
    let first = 0
    while (first < target.statuses.length && target.statuses[first].shield <= 0) first++
    if (first === target.statuses.length) return amount
    for (const b of target.statuses.slice(first)) {
      if (b.shield <= 0 || !amount) continue
      const absorbed = Math.min(b.shield, amount)
      amount -= absorbed
      b.shield -= absorbed
      this.output.log(c, 'shield', step, target, '护盾吸收', absorbed)
      this.output.fx(c, 'shieldNumber', target, 'ice', 32, 1, absorbed)
      if (!b.shield) this.statuses.drop(b, 'remove', 'shield')
    }
    return amount
  }
  private rejected(c: Cast, s: Instruction, target: Actor, reason: string) {
    this.stats.blocked++
    this.output.log(
      c,
      'blocked',
      s.id,
      target,
      reason === 'control_immune' ? '霸体免控' : reason,
      0,
      s.element,
      undefined,
      reason,
    )
    this.raise(c, s.id + '.blocked', { target, reason })
  }

  private requestHit(
    c: Cast,
    s: Command<'HitEvent' | 'Heal'> | ProjectileCommand<'HitEvent'>,
    target: Actor,
    ctx: Context,
    shot?: Bullet,
  ) {
    const heal = s.op === 'Heal'
    const scale = heal
      ? 1
      : s.metric === 'none'
        ? (ctx.buff?.stacks ?? 1)
        : 1 + Math.min(s.cap, countBuffs(c, target, s)) * s.perUnit
    this.resolveHit(
      {
        time: this.time,
        cast: c,
        stepId: s.id,
        step: s,
        caster: c.actor,
        target,
        ...(shot?.action
          ? {
              projectile: {
                id: shot.step.projectile,
                shot: shot.id,
                launcher: shot.step.id,
                action: shot.action.id,
                localFrame: shot.action.frame,
                x: shot.x,
                z: shot.z,
              },
            }
          : {}),
        element: heal ? 'wind' : s.element,
        source: heal ? 'heal' : (ctx.source ?? 'direct'),
        power:
          !heal && 'edgePower' in s && ctx.rangeRatio !== undefined
            ? Math.max(0, s.power + (s.edgePower ?? 0) * ctx.rangeRatio)
            : s.power,
        rangeRatio: ctx.rangeRatio,
        flat: s.flat,
        scale,
        buff: ctx.buff,
      },
      heal ? '治疗' : (ctx.buff?.def.name ?? '伤害'),
      true,
      shot ?? ctx.shot,
    )
  }

  /** Dispatch once to the host and convert its outcome to skill-local events.
   * Automatic ticks have no right to raise a last skill's identically named instruction. */
  private resolveHit(event: HitEvent, label: string, signal: boolean, shot?: Bullet) {
    const { target, cast: c, stepId: id, element, buff, source, caster } = event
    if (!target.alive) return
    const result = this.battle.resolve(event)
    if (result.status === 'ignored') return
    const incoming = source === 'incoming'
    const reason = source === 'tick' || source === 'settle' || source === 'full' ? source : undefined
    if (result.status === 'blocked') {
      this.stats.blocked++
      const immune = result.reason === 'invulnerable'
      const defender = target.cast
      const guard =
        result.reason === 'guard' &&
        (incoming || source === 'direct') &&
        caster.team !== target.team &&
        defender?.active
          ? defender.spans.find((sp) => sp.step.op === 'GuardWindow')
          : undefined
      const msg = guard
        ? '格挡成功'
        : immune
          ? incoming
            ? '闪避成功'
            : '无敌'
          : result.reason === 'absorbed'
            ? '全额吸收'
            : result.reason
      this.output.log(c, 'blocked', id, target, msg, 0, element, buff ?? event, reason ?? result.reason)
      if (guard && defender && !guard.accepted) {
        guard.accepted = true
        this.raise(defender, guard.step.id + '.block', { target: caster, point: caster, reason: 'guard' })
      }
      if (incoming || guard || immune) {
        const block = this.output.fx(
          c,
          'blocked',
          target,
          incoming || guard ? 'shadow' : 'physical',
          incoming || guard ? 30 : 26,
        )
        if (block) {
          block.source = caster.id
          block.defense = guard
            ? 'guard'
            : immune
              ? 'invulnerable'
              : result.reason === 'absorbed'
                ? 'absorbed'
                : undefined
        }
      }
      if (incoming && c.active) this.raise(c, 'combat.blocked', { target: caster, reason: result.reason })
      else if (signal) this.raise(c, id + '.blocked', { target, reason: result.reason })
      return
    }
    const effective = result.amount
    if (source === 'heal') {
      this.stats.healed += effective
      this.output.log(c, 'heal', id, target, label, effective)
      if (effective > 0) this.output.fx(c, 'healNumber', target, element, 40, 1, effective)
      this.raise(c, id + '.applied', { target, amount: effective })
      return
    }
    const victim = target.cast?.active ? target.cast : undefined
    const armored = this.armored(target)
    const reaction = this.feedback(source, target, caster, c, id, armored)
    if (!incoming && c.actor !== target) this.stats.damage += effective
    this.output.log(
      c,
      'damage',
      id,
      target,
      label,
      effective,
      element,
      buff ?? event,
      reason,
      !!buff && !target.statuses.includes(buff),
    )
    const number = this.output.fx(
      c,
      'damage',
      target,
      element,
      38,
      1,
      effective,
      undefined,
      reaction === 'hit',
    )
    if (number) number.source = caster.id
    if (incoming && c.active) this.raise(c, 'combat.damaged', { target, amount: effective })
    if (signal)
      this.raise(c, id + '.applied', {
        target,
        point: target,
        amount: effective,
        shot,
        rangeRatio: event.rangeRatio,
      })
    if (target.alive && victim?.active && target.cast === victim && effective > 0) {
      const suggested = !armored && caster !== target && (source === 'incoming' || source === 'direct')
      if (this.rules.interrupt?.(victim, event, effective, suggested) ?? suggested)
        this.stopCast(target, 'hit')
    }
    if (!target.alive && target.deadAt !== this.time) {
      this.kill(event)
      if (signal) this.raise(c, id + '.kill', { target })
    }
  }

  private feedback(
    source: DamageSource,
    target: Actor,
    caster: Actor,
    c: Cast,
    id: string,
    armored: boolean,
  ) {
    const reaction =
      this.rules.reaction?.(source, target, caster, c, id) ??
      (armored && (source === 'direct' || source === 'incoming') ? 'flash' : defaultReaction(source))
    target.damagedAt = this.time
    if (reaction === 'hit') target.hurtAt = this.time
    if (reaction !== 'none') target.flashAt = this.time
    return reaction
  }
  private kill(event: HitEvent) {
    const { cast: c, target, stepId: id, element } = event
    target.deadAt = this.time
    for (const b of target.statuses)
      this.output.log(b.cast, 'remove', b.id, target, b.def.name, b.stacks, b.def.element, b, 'death', true)
    target.statuses.length = 0
    target.vx = target.vz = 0
    target.hp = 0
    target.pose = 'fall'
    target.progress = 0
    this.stopCast(target, 'death')
    this.output.log(c, 'death', id, target, '击倒', 0, element, event)
    if (target.team === 'enemy') this.stats.kills++
    this.output.fx(c, 'death', target, element, 28)
  }
  /** Simple deterministic counter drill, independent of server protocols. */
  private incoming() {
    const core = this.hero,
      c = core.cast
    if (!core.alive || !c) return
    const from = this.nearest(core, 'incoming', c)
    if (!from || this.locked(from, 'advance')) return
    const strike = this.output.fx(c, 'incoming', core, 'fire', 15, 1, 0, from, true)
    if (strike) strike.source = from.id
    if (c.active) this.raise(c, 'combat.incoming', { target: from })
    this.resolveHit(
      {
        time: this.time,
        cast: c,
        stepId: 'incoming',
        target: core,
        caster: from,
        element: 'fire',
        source: 'incoming',
        power: 1,
        flat: 0,
        scale: 1,
      },
      '受到攻击',
      false,
    )
  }
  private spawn(c: Cast, s: Command<'SpawnProjectile'>, ctx: Context) {
    if (s.aim === 'event' && !ctx.target?.alive) return
    const src = this.sourcePoint(c, s, ctx)
    if (!src) return
    const { from: p, center, base } = src
    const def = c.program.projectiles[s.projectile]
    let path: FlightPath | undefined
    // Old plans predate endAnchor. Unpinned arcs use speed, and falls land beneath the source.
    const end = s.endAnchor ?? 'auto'
    if (isAirborneMotion(def.motion) && (end !== 'auto' || def.motion === 'fall')) {
      const dest =
        end === 'auto' ? p : end === 'origin' ? base : this.basePoint(c, end, ctx, s.endPoint, s, true)
      if (!dest) return
      const sign = end === 'world' || (end === 'origin' && s.anchor === 'world') ? 1 : c.facing
      const to = end === 'auto' ? { x: p.x, z: p.z } : snapshot(dest, s.endForward, s.endOffsetZ, sign)
      const lock = end === 'point' ? c.points?.get(s.endPoint) : undefined
      path = {
        from: p,
        to,
        forwardSign: s.anchor === 'world' ? 1 : c.facing,
        auto: end === 'auto',
        landingStep: lock?.stepId,
        landingSign: lock?.facing ?? sign,
      }
    }
    const aim =
      s.aim === 'event' ? ctx.target : s.aim === 'nearest' ? this.nearest(p, 'nearest', c, s) : undefined
    this.projectiles.launch(c, s, p, center, path, aim, src.mount)
  }
}
