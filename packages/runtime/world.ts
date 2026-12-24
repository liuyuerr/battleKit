import { acquire, moveAction, validLock } from './projectileActions'
import type { ProjectileCommand } from '../compiler'
import type { ProjectileState } from './model'
import { RAD, clamp, dist2, sweep } from './geometry'
import { waveInbound, waveRadius, sweepWave } from './wave'
import {
  candidates,
  queryFor,
  select,
  TargetLists,
  type TargetOptions,
  type TargetPurpose,
} from './targeting'
import { Actor } from './model'
import type { Cast, Entity, WorldPoint, FlightPath } from './model'
import type { Anchor } from '../schema/model'
import { advancePath, isAirborneMotion, referenceSocket, snapshot } from './flight'
import { projectRules } from './project'
import { Timeline } from './timeline'
import { LocalBattle, type HitEvent } from './combat'
import {
  defaultReaction,
  statusLock,
  statusControl,
  type ActionGate,
  type Control,
  type BattleRules,
  type DamageSource,
} from './rules'
import type { SpawnOptions } from './commands'
import {
  matchesOwner,
  countBuffs,
  eligible,
  grant,
  expireLayers,
  takeLayers,
  remainingDamage,
  tickLayers,
} from './status'
import type {
  Bullet,
  CollisionFrame,
  Context,
  Effect,
  Element,
  InputKey,
  Instruction,
  Point,
  Presentation,
  Program,
  Span,
  Status,
  Trace,
  TraceKind,
  Volume,
  WorldOptions,
} from './model'
import { TICKS } from '../schema/model'

/** Retime the pose, never the cast. Older plans and short clips keep linear sampling. */
function poseProgress(s: Instruction, elapsed: number, duration: number) {
  const last = duration - 1
  if (last <= 0) return 1
  if (!s.accentAt) return elapsed / last
  const peak = Math.min(last, s.accentAt)
  if (elapsed <= peak) return (0.48 * elapsed) / peak
  const release = Math.min(last, peak + (s.poseHold ?? 0))
  if (elapsed <= release) return 0.48
  return 0.48 + (0.52 * (elapsed - release)) / (last - release)
}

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

export const LIMITS = {
  x: 7.2,
  z: 3.4,
  projectiles: 2048,
  entities: 128,
  activeEffects: 480,
  trace: 2500,
  maxTargets: 100,
  maxPlayers: 10,
}
const blank: Context = {}
const zero = { x: 0, y: 0, z: 0 }
const noKeys: readonly InputKey[] = []
const ease = (a: number, c: string) =>
  c === 'out' ? 1 - (1 - a) ** 2 : c === 'in' ? a * a : c === 'smooth' ? a * a * (3 - 2 * a) : a
const num = (v: number | undefined, d: number, lo: number, hi: number) =>
  Number.isFinite(v) ? clamp(v!, lo, hi) : d
function locate(a: Actor, x: number, z: number) {
  a.x = clamp(x, -LIMITS.x, LIMITS.x)
  a.z = clamp(z, -LIMITS.z, LIMITS.z)
}
function prune<T>(list: T[], keep: (i: T) => boolean) {
  let count = 0
  for (const item of list) if (keep(item)) list[count++] = item
  list.length = count
}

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
  readonly traces: Trace[] = []
  readonly effects: Effect[] = []
  readonly areas: Volume[] = []
  readonly inspection?: CollisionFrame
  readonly bullets: Bullet[] = []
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
  private eventSeq = 0
  private fxSeq = 0
  private shotSeq = 0
  /** Merge simultaneous labels for a target. Traces and gameplay callbacks remain one per resolution. */
  private numbers = new Map<number, Effect>()
  private listeners: ((trace: Trace) => void)[] = []
  constructor(o: WorldOptions = {}) {
    super()
    this.rules = Object.freeze({ ...projectRules(), ...o.rules })
    this.battle = new LocalBattle(this.rules, this.absorb.bind(this))
    const targets = Math.round(num(o.targets, 3, 1, LIMITS.maxTargets)),
      players = Math.round(num(o.players, 1, 1, LIMITS.maxPlayers))
    const distance = num(o.distance, 3.7, 0.5, 12)
    this.options = {
      targets,
      players,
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
    const origin = Math.min(-2.9, 6.7 - distance)
    for (let k = 0; k < players; k++) {
      const a = new Actor(
        k + 1,
        'player',
        origin,
        players === 1 ? 0 : (k / (players - 1) - 0.5) * 5,
        this.options.playerHp,
        this.options.attack,
        0,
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
        clamp(x, -6.9, 6.95),
        z,
        this.options.targetHp,
        85,
        this.options.defense,
      )
      this.actors.push(a)
      this.enemies.push(a)
    }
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
      this.bullets.length > 0 ||
      this.actors.some((a) => a.cast?.active || a.statuses.length)
    )
  }
  onTrace(f: (t: Trace) => void) {
    this.listeners.push(f)
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== f)
    }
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
    const voluntary = reason === 'move' || reason === 'skill'
    for (const b of this.bullets) {
      if (b.cast !== cast) continue
      const rule =
        voluntary && b.def.onCancel && b.def.onCancel !== 'inherit' ? b.def.onCancel : b.def.onInterrupt
      if (rule === 'destroy') b.removed = true
    }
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
      locate(a, a.x + (dx / size) * speed, a.z + (dz / size) * speed)
      a.pose = 'run'
    } else a.pose = 'idle'
  }
  step(input: readonly InputKey[] = noKeys, incoming = false, interrupt = false) {
    this.beginFrame(this.options.budget)
    if (this.numbers.size) this.numbers.clear()
    if (interrupt) this.interrupt()
    this.areas.length = 0
    if (this.inspection) {
      this.inspection.hitTargets.clear()
      this.inspection.chains.length = 0
      this.inspection.travelled.length = 0
    }
    if (this.effects.length) prune(this.effects, (e) => this.time - e.t < e.ticks)
    for (const a of this.actors) {
      if (!a.alive) {
        a.pose = 'fall'
        a.progress = clamp((this.time - a.deadAt) / 25, 0, 1)
        if (this.options.respawn && this.time - a.deadAt >= 85) {
          a.hp = a.maxHp
          locate(a, a.origin.x, a.origin.z)
          a.pose = 'idle'
          a.progress = 0
        }
        continue
      }
      if (a.statuses.length) this.processStatuses(a)
      if (!a.alive) continue
      if (Math.abs(a.vx) + Math.abs(a.vz) > 0.0001) {
        locate(a, a.x + a.vx, a.z + a.vz)
        a.vx *= 0.76
        a.vz *= 0.76
      }
      if (a.team === 'enemy' && !a.cast?.active) a.facing = a.x >= this.hero.x ? -1 : 1
    }
    for (const actor of this.casters) {
      const c = actor.cast
      if (!c?.active || !actor.alive) continue
      const locked = this.locked(actor, 'advance')
      if (c.paused > 0 || locked) {
        if (this.options.visuals)
          for (const sp of c.spans) {
            if (sp.step.op === 'HitWindow') this.volume(c, sp.step, blank)
          }
      } else {
        actor.pose = 'idle'
        actor.progress = 0
      }
      this.advance(c, actor.team === 'player' ? input : noKeys, locked)
    }
    if (incoming) this.incoming()
    // Projectiles spawned by projectile callbacks begin moving on the following tick.
    const count = this.bullets.length
    if (count) {
      for (let i = 0; i < count; i++) {
        const bullet = this.bullets[i]
        if (!bullet.removed) this.travel(bullet)
      }
      prune(this.bullets, (b) => !b.removed)
    }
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
    return 0.069 * Math.max(0, k)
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
    if (kind === 'finish' || kind === 'interrupt') {
      if (c.hasBoundCues && this.effects.length) prune(this.effects, (e) => e.boundCast !== c.serial)
      if (c.actor.alive) {
        c.actor.pose = 'idle'
        c.actor.progress = 0
      }
    }
    this.log(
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
      locate(a, a.x + k * s.distance * c.facing, a.z + k * s.depth)
    } else if (s.op === 'HitWindow') this.query(c, s, blank, sp.touched)
  }
  private basePoint(
    c: Cast,
    anchor: Anchor,
    ctx: Context,
    name: string,
    s: Instruction,
    end = false,
  ): Point | undefined {
    if (anchor === 'object') {
      const key = end ? s.endObject : s.object
      let obj: Point | undefined = this.rules.object?.(key, c, s)
      if (!obj && key.startsWith('shot:')) {
        const step = key.slice(5)
        for (let i = this.bullets.length - 1; i >= 0; i--) {
          const b = this.bullets[i]
          if (!b.removed && b.cast === c && b.step.id === step) {
            obj = b
            break
          }
        }
      }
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
  private origin(c: Cast, s: Instruction, ctx: Context): Point | undefined {
    const a = this.basePoint(c, s.anchor, ctx, s.point, s)
    if (!a) return
    return snapshot(a, s.forward ?? 0, s.offsetZ ?? 0, s.anchor === 'world' ? 1 : c.facing)
  }

  /** Resolve a socket once, then offset in the cast's facing basis. Z is always world depth. */
  private sourcePoint(c: Cast, s: Instruction, ctx: Context) {
    const a = this.basePoint(c, s.anchor, ctx, s.point, s)
    if (!a) return
    const owner = a instanceof Actor ? a : s.anchor === 'hit' ? ctx.target : undefined
    let base: Point & { y?: number } = a
    if (s.socket && s.anchor !== 'point' && s.anchor !== 'world') {
      const mounted =
        owner && (this.rules.socket?.(owner, s.socket, c, s) ?? referenceSocket(owner, s.socket))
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
    }
    const from: WorldPoint = {
      x: base.x + s.forward * (s.anchor === 'world' ? 1 : c.facing),
      y: (base.y ?? 0) + (s.offsetY ?? 0),
      z: base.z + s.offsetZ,
    }
    return { base, from, owner, center: owner ?? (s.anchor === 'object' ? a : undefined) }
  }
  protected command(c: Cast, s: Instruction, ctx: Context) {
    const a = c.actor
    const target = this.target(c, s.target, ctx, s)
    if (s.handler) {
      this.extension(c, s, ctx, target)
      return
    }
    switch (s.op) {
      case 'HitEvent':
      case 'Heal':
        if (target?.alive) this.requestHit(c, s, target, ctx)
        break
      case 'Knockback':
        if (target?.alive) {
          const reason = this.resists(s.force < 0 ? 'pull' : 'push', target, c, s)
          if (reason) return this.rejected(c, s, target, reason)
          const d = Math.hypot(target.x - a.x, target.z - a.z)
          target.vx += (d ? (target.x - a.x) / d : c.facing) * s.force * 0.24
          target.vz += (d ? (target.z - a.z) / d : 0) * s.force * 0.24
          this.log(c, 'knockback', s.id, target, '击退', s.force)
          this.raise(c, s.id + '.applied', { target })
        }
        break
      case 'AddBuff':
        if (target?.alive) this.applyStatus(c, s, target, ctx.rangeRatio)
        break
      case 'RemoveBuff':
      case 'SettleBuff':
        if (target?.alive) this.consume(c, s, target)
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
        this.log(c, 'point', s.id, owner ?? a, s.slot, 0, c.program.element, { from })
        this.raise(c, s.id + '.captured', { point: from, target: owner })
        break
      }
      case 'SpawnProjectile':
        this.spawn(c, s, ctx)
        break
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
        if (target) {
          a.facing = target.x < a.x ? -1 : 1
          c.facing = a.facing
        }
        break
      case 'Teleport':
        if (this.locked(a, 'walk', c.program)) break
        locate(a, a.x + c.facing * s.distance, a.z + s.depth)
        this.log(c, 'move', s.id, a, '瞬移', s.distance)
        break
      case 'EmitSignal':
        this.log(c, 'signal', s.id, target ?? a, s.signal)
        break
      case 'SceneDim':
      case 'CameraShake':
      case 'PlaySound':
        if (!s.positiveOnly || (ctx.amount ?? 0) > 0) this.present(c, s, ctx)
        break
      case 'PlayCue': {
        if (s.positiveOnly && (ctx.amount ?? 0) <= 0) break
        const p = this.origin(c, s, ctx)
        if (p) this.playCue(c, s, p, ctx.target ?? a, ctx.emitter)
        break
      }
    }
  }

  private extension(c: Cast, s: Instruction, ctx: Context, target?: Actor) {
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
          this.fx(c, cue, ctx.point ?? target ?? c.actor, s.element, ticks, scale)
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
  private entityEvent(c: Cast, s: Instruction, name: string, target?: Actor, point?: Point) {
    const signal = s.id + '.' + name
    this.log(c, 'signal', s.id, target ?? c.actor, signal)
    this.raise(c, signal, { target, point: point ?? target ?? c.actor })
  }
  private createEntity(c: Cast, step: Instruction, target: Actor | undefined, opts: SpawnOptions) {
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
      x: clamp(c.actor.x + offset * c.facing, -LIMITS.x, LIMITS.x),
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
        original?.alive &&
        (!this.rules.target ||
          this.rules.target(original, queryFor(this, 'entity', { origin: ent, maxTargets: 1 }, c, s)))
          ? original
          : this.nearest(ent, 'entity', c, s)
      if (!expired && target) this.fx(c, 'arc', ent, s.element, 10, 0.65, 0, target)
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
    if (
      this.rules.candidates ||
      this.rules.target ||
      this.rules.compareTargets ||
      (purpose === 'chain' && ((s?.side && s.side !== 'enemy') || (s?.sort && s.sort !== 'nearest')))
    ) {
      const chain = purpose === 'chain'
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
            side: chain ? s?.side : undefined,
            sort: chain ? s?.sort : undefined,
            excludeSelf: chain && s?.excludeSelf,
            targetRule: s?.targetRule,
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
  private hit(c: Cast, s: Instruction, a: Actor, emitter?: Context['emitter'], rangeRatio?: number) {
    this.stats.hits++
    this.inspection?.hitTargets.add(a.id)
    this.log(c, 'hit', s.id, a, s.label)
    this.raise(c, s.id + '.hit', { target: a, point: a, emitter, rangeRatio })
  }
  /** Project the live XZ bounds without resolving any hits or advancing a cast. */
  projectArea(c: Cast, s: Instruction, ctx: Context = blank) {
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
    if (s.op === 'FindTarget') v.selection = true
    if (c.actor.team === 'enemy') v.hostile = true
    return v
  }
  private volume(c: Cast, s: Instruction, ctx: Context) {
    const v = this.projectArea(c, s, ctx)
    if (v) this.areas.push(v)
    return v
  }
  private inVolume(
    c: Cast,
    s: Instruction,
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
      filter: s.onlyEventTarget
        ? (a) => a === eventTarget
        : touched
          ? (a) => {
              const last = touched.get(a.id)
              return last === undefined || (!!s.rehit && c.frame - last >= s.rehit)
            }
          : undefined,
    })
  }
  private query(c: Cast, s: Instruction, ctx: Context, touched?: Map<number, number>) {
    const volume = this.volume(c, s, ctx)
    if (!volume) return
    for (const a of this.inVolume(c, s, volume, touched, ctx.target)) {
      if (this.exhausted) break
      if (!a.alive) continue
      touched?.set(a.id, c.frame)
      this.hit(c, s, a, ctx.emitter)
    }
  }
  private dispatchTargets(c: Cast, s: Instruction, targets: Actor[], emitter?: Context['emitter']) {
    this.log(c, 'targets', s.id, targets[0] ?? c.actor, s.list, targets.length, c.program.element, {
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
  private chain(c: Cast, s: Instruction, ctx: Context) {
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
      this.fx(c, 'arc', from, c.program.element, 14 + i * 3, 1, i, to, true)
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
      this.log(c, 'shield', step, target, '护盾吸收', absorbed)
      this.fx(c, 'shieldNumber', target, 'ice', 32, 1, absorbed)
      if (!b.shield) this.drop(b, 'remove', 'shield')
    }
    return amount
  }
  private rejected(c: Cast, s: Instruction, target: Actor, reason: string) {
    this.stats.blocked++
    this.log(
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

  private requestHit(c: Cast, s: Instruction, target: Actor, ctx: Context, shot?: Bullet) {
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
          !heal && ctx.rangeRatio !== undefined
            ? Math.max(0, s.power + (s.edgePower ?? 0) * ctx.rangeRatio)
            : s.power,
        rangeRatio: ctx.rangeRatio,
        flat: s.flat,
        scale,
        buff: ctx.buff,
      },
      heal ? '治疗' : (ctx.buff?.def.name ?? '伤害'),
      true,
    )
  }

  /** Dispatch once to the host and convert its outcome to skill-local events.
   * Automatic ticks have no right to raise a last skill's identically named instruction. */
  private resolveHit(event: HitEvent, label: string, signal: boolean) {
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
      this.log(c, 'blocked', id, target, msg, 0, element, buff ?? event, reason ?? result.reason)
      if (guard && defender && !guard.accepted) {
        guard.accepted = true
        this.raise(defender, guard.step.id + '.block', { target: caster, point: caster, reason: 'guard' })
      }
      if (incoming || guard || immune) {
        const block = this.fx(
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
      this.log(c, 'heal', id, target, label, effective)
      if (effective > 0) this.fx(c, 'healNumber', target, element, 40, 1, effective)
      this.raise(c, id + '.applied', { target, amount: effective })
      return
    }
    const victim = target.cast?.active ? target.cast : undefined
    const armored = this.armored(target)
    const reaction = this.feedback(source, target, caster, c, id, armored)
    if (!incoming && c.actor !== target) this.stats.damage += effective
    this.log(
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
    const number = this.fx(c, 'damage', target, element, 38, 1, effective, undefined, reaction === 'hit')
    if (number) number.source = caster.id
    if (incoming && c.active) this.raise(c, 'combat.damaged', { target, amount: effective })
    if (signal)
      this.raise(c, id + '.applied', {
        target,
        point: target,
        amount: effective,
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
      this.log(b.cast, 'remove', b.id, target, b.def.name, b.stacks, b.def.element, b, 'death', true)
    target.statuses.length = 0
    target.vx = target.vz = 0
    target.hp = 0
    target.pose = 'fall'
    target.progress = 0
    this.stopCast(target, 'death')
    this.log(c, 'death', id, target, '击倒', 0, element, event)
    if (target.team === 'enemy') this.stats.kills++
    this.fx(c, 'death', target, element, 28)
  }
  /** Simple deterministic counter drill, independent of server protocols. */
  private incoming() {
    const core = this.hero,
      c = core.cast
    if (!core.alive || !c) return
    const from = this.nearest(core, 'incoming', c)
    if (!from || this.locked(from, 'advance')) return
    const strike = this.fx(c, 'incoming', core, 'fire', 15, 1, 0, from, true)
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
  private applyStatus(c: Cast, s: Instruction, target: Actor, rangeRatio?: number) {
    const id = s.buff,
      def = c.program.buffs[id]
    const control = statusControl(def)
    const reason = (control && this.resists(control, target, c, s)) || this.rules.buff?.(def, target, c, s)
    if (reason) return this.rejected(c, s, target, reason)
    let state = target.statuses.find((b) => matchesOwner(b, c, id))
    if (
      (target.team !== c.actor.team && target.has('invulnerable')) ||
      (state && (def.refresh === 'ignore' || (state.stacks === def.maxStacks && def.overflow === 'ignore')))
    ) {
      this.log(c, 'blocked', s.id, target, '状态未生效')
      this.raise(c, s.id + '.blocked', { target })
      return
    }
    if (!state) {
      if (target.statuses.length >= 96) {
        this.warn(c, '目标状态数量超限')
        return
      }
      state = {
        id,
        owner: target,
        cast: c,
        def,
        stacks: 0,
        expires: 0,
        nextTick: def.interval ? this.time + def.interval : Infinity,
        layers: [],
        amount: 0,
        shield: 0,
      }
      target.statuses.push(state)
    }
    const prev = state.stacks
    grant(state, c, s, this.time, this.battle.snapshot(c, s, target, def))
    if (def.moveRate && def.maxStacks === 1)
      state.moveScale =
        rangeRatio !== undefined && s.nearMoveScale !== undefined
          ? s.nearMoveScale + (1 - s.nearMoveScale) * rangeRatio
          : 1
    const crossed = prev < def.maxStacks && state.stacks === def.maxStacks
    this.log(c, 'add', s.id, target, def.name, state.stacks, def.element, state)
    if (def.kind === 'stun' || def.kind === 'freeze') target.vx = target.vz = 0
    if (def.kind === 'stun' && target.cast?.active) this.stopCast(target, 'interrupt')
    if ((def.kind === 'root' || def.kind === 'stun' || def.kind === 'freeze') && target.pose === 'run')
      target.pose = 'idle'
    const context = { target, buff: state }
    this.raise(c, s.id + '.applied', context)
    this.raise(c, 'buff.' + id + '.applied', context)
    if (!crossed || state.stacks !== def.maxStacks || !target.statuses.includes(state)) return
    if (def.scope === 'skill') this.raise(c, 'buff.' + id + '.full', context)
    if (!target.statuses.includes(state)) return
    if (def.consumeOnFull) this.drop(state, 'remove', 'full')
    if (def.fullPower)
      this.resolveHit(
        {
          time: this.time,
          cast: c,
          step: s,
          stepId: 'full',
          target,
          caster: c.actor,
          element: def.element,
          source: 'full',
          power: def.fullPower,
          flat: 0,
          scale: 1,
          buff: state,
        },
        def.name + '满层',
        false,
      )
  }

  private processStatuses(a: Actor) {
    // Timers normally have no work. Copy only the potentially due suffix before callbacks mutate it.
    let first = 0
    while (first < a.statuses.length) {
      const b = a.statuses[first]
      if (this.time >= b.expires || this.time >= b.nextTick) break
      first++
    }
    if (first === a.statuses.length) return
    for (const b of a.statuses.slice(first)) {
      if (!a.statuses.includes(b)) continue
      const d = b.def
      if (this.time >= b.expires) {
        const previous = b.stacks
        const count = expireLayers(b, this.time)
        if (count === previous) {
          this.drop(b, 'expire')
          continue
        }
        if (d.scope !== 'skill') this.log(b.cast, 'expire', b.id, a, d.name, count, d.element, b, 'partial')
      }
      if (this.time < b.nextTick) continue
      for (const hit of tickLayers(b, this.time)) {
        if (!a.alive || !a.statuses.includes(b)) break
        this.log(hit.cast, 'tick', b.id, a, d.name, hit.count, d.element, b, 'tick')
        if (d.tickCue !== 'none') this.fx(hit.cast, d.tickCue, a, d.element, 13, 0.4)
        if (d.dotPower || d.dotFlat)
          this.resolveHit(
            {
              time: this.time,
              cast: hit.cast,
              stepId: 'dot',
              caster: hit.cast.actor,
              target: a,
              element: d.element,
              source: 'tick',
              power: d.dotPower,
              flat: d.dotFlat,
              scale: hit.count,
              amount: hit.damage,
              buff: b,
            },
            d.name,
            false,
          )
        if (d.scope === 'skill' && a.statuses.includes(b))
          this.raise(b.cast, 'buff.' + b.id + '.tick', { target: a, point: a, buff: b, source: 'tick' })
      }
    }
  }

  private consume(c: Cast, s: Instruction, target: Actor) {
    const settle = s.op === 'SettleBuff'
    if (settle && target.has('invulnerable')) {
      this.log(c, 'blocked', s.id, target, '无敌')
      this.raise(c, s.id + '.blocked', { target })
      return
    }
    const changes: Array<{ b: Status; count: number; removed: boolean }> = []
    let damage = 0,
      count = 0
    const max = s.stacks || Infinity
    // Reserve every selected layer before calling any external listener, including remove callbacks.
    for (const b of target.statuses.slice()) {
      if (!eligible(b, c, s) || (settle && !b.def.dotPower && !b.def.dotFlat)) continue
      const part = takeLayers(b, c, max - count, s.source === 'all')
      if (!part.count) continue
      if (part.removed) target.statuses.splice(target.statuses.indexOf(b), 1)
      damage += part.damage
      count += part.count
      changes.push({ b, ...part })
      if (count === max) break
    }
    if (!count) return
    for (const { b, count: n, removed } of changes) {
      this.log(
        c,
        'remove',
        b.id,
        target,
        b.def.name,
        n,
        b.def.element,
        b,
        settle ? 'settle' : s.stacks ? 'consume' : 'remove',
        removed,
      )
    }
    if (settle) {
      damage = Math.round(damage * s.factor)
      const first = changes[0].b
      this.log(
        c,
        'settle',
        s.id,
        target,
        '提前结算',
        damage,
        first.def.element,
        first,
        'settle',
        changes[0].removed,
        count,
      )
      if (damage > 0)
        this.resolveHit(
          {
            time: this.time,
            cast: c,
            step: s,
            stepId: s.id,
            caster: c.actor,
            target,
            element: first.def.element,
            source: 'settle',
            power: 0,
            flat: 0,
            scale: 1,
            amount: damage,
            buff: first,
          },
          '提前结算',
          true,
        )
      this.raise(c, s.id + '.settled', { target, point: target })
    }
    for (const { b, removed } of changes) {
      if (removed && b.def.scope === 'skill')
        this.raise(b.cast, 'buff.' + b.id + '.remove', { target, buff: b })
    }
    if (!settle) this.raise(c, s.id + '.removed', { target })
  }
  private drop(b: Status, kind: 'expire' | 'remove', reason: string = kind) {
    const index = b.owner.statuses.indexOf(b)
    if (index < 0) return
    b.owner.statuses.splice(index, 1)
    this.log(b.cast, kind, b.id, b.owner, b.def.name, b.stacks, b.def.element, b, reason, true)
    if (b.def.scope === 'skill') this.raise(b.cast, 'buff.' + b.id + '.' + kind, { target: b.owner, buff: b })
  }

  private spawn(c: Cast, s: Instruction, ctx: Context) {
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
    let n = 0
    for (let i = 0; i < s.count; i++) {
      if (this.bullets.length >= this.options.spawnLimit) {
        this.warn(c, '投射物总数超限')
        break
      }
      const frac = s.count === 1 ? 0 : s.spread === 360 ? i / s.count : i / (s.count - 1) - 0.5
      const angle = (c.facing < 0 ? Math.PI : 0) + frac * s.spread * RAD
      const b: Bullet = {
        id: ++this.shotSeq,
        cast: c,
        def,
        step: s,
        x: p.x,
        z: p.z,
        angle,
        start: this.time,
        age: 0,
        dx: (Math.cos(angle) * def.speed) / TICKS,
        dz: (Math.sin(angle) * def.speed) / TICKS,
        x0: p.x,
        z0: p.z,
        hits: 0,
        last: new Map(),
        removed: false,
      }
      if (path) {
        b.path = path
        b.y = p.y
        b.dx = 0
        b.dz = 0
      } else if (p.y !== 0 || (s.socket && s.anchor !== 'point' && s.anchor !== 'world')) b.y = p.y
      if (def.motion === 'wave') {
        const radius = waveRadius(def, 0)
        b.wave = { radius, previous: radius, inbound: waveInbound(def, 0), relative: new Map() }
        if (center && def.followCenter) b.orbit = { owner: center, x: p.x - center.x, z: p.z - center.z }
        b.dx = b.dz = 0
      }
      if (def.motion === 'orbit') {
        if (center) b.orbit = { owner: center, x: p.x - center.x, z: p.z - center.z }
        b.x = p.x + Math.cos(angle) * def.orbitRadius
        b.z = p.z + Math.sin(angle) * def.orbitRadius
      }
      if (def.actions) b.action = { id: def.startAction!, frame: -1 }
      this.bullets.push(b)
      n++
    }
    this.stats.projectiles += n
    this.stats.peakProjectiles = Math.max(this.stats.peakProjectiles, this.bullets.length)
    this.log(c, 'spawn', s.id, c.actor, def.name, n, def.element, path ?? { from: p })
  }
  private travelWave(b: Bullet, wave: NonNullable<Bullet['wave']>) {
    const { cast: c, def, orbit } = b
    if (orbit) {
      b.dx = orbit.owner.x + orbit.x - b.x
      b.dz = orbit.owner.z + orbit.z - b.z
    }
    wave.previous = wave.radius
    wave.radius = waveRadius(def, b.age)
    wave.inbound = waveInbound(def, b.age)
    if (def.contact === false) return
    const leg = wave.inbound ? 1 : 0,
      cx = b.x + b.dx,
      cz = b.z + b.dz
    const query =
      this.rules.target || this.rules.candidates
        ? queryFor(this, 'projectile', { origin: { x: cx, z: cz } }, c, b.step)
        : undefined
    let hits: { e: Actor; t: number; ratio: number }[] | undefined
    const sweep = this.rules.waveSweep ?? sweepWave
    for (const e of query ? candidates(this, query) : this.opponents(c.actor)) {
      if (!e.alive || (this.rules.target && !this.rules.target(e, query!))) continue
      const x = e.x - cx,
        z = e.z - cz
      const prev = wave.relative.get(e.id)
      const consecutive = prev && prev.age === b.age - 1
      const x0 = consecutive ? prev.x : x,
        z0 = consecutive ? prev.z : z
      if (!prev) wave.relative.set(e.id, { x, z, age: b.age })
      else {
        prev.x = x
        prev.z = z
        prev.age = b.age
      }
      // Even a target that was hit outbound needs its last position on the turnaround tick.
      if (b.last.get(e.id) === leg) continue
      const dx = x - x0,
        dz = z - z0
      const t = sweep(x0, z0, dx, dz, wave.previous, wave.radius, def.radius + e.radius)
      if (!(t >= 0 && t <= 1)) continue
      const ratio = clamp(
        (Math.hypot(x0 + dx * t, z0 + dz * t) - def.waveStart) / (def.waveEnd - def.waveStart),
        0,
        1,
      )
      ;(hits ??= []).push({ e, t, ratio })
    }
    if (!hits) return
    hits.sort((a, d) => a.t - d.t || a.e.id - d.e.id)
    for (const { e, ratio } of hits) {
      if (b.removed || this.exhausted) break
      if (!e.alive || b.last.get(e.id) === leg) continue
      b.last.set(e.id, leg)
      b.hits++
      this.hit(c, b.step, e, { x: cx, z: cz }, ratio)
    }
  }

  private lockProjectile(b: Bullet, state: ProjectileState) {
    const target = acquire(this, b, state)
    if (this.options.trace || this.listeners.length)
      this.log(
        b.cast,
        'targets',
        b.step.id,
        target ?? b.cast.actor,
        target ? '投射物锁定' : '投射物未找到目标',
        Number(!!target),
        b.def.element,
        { targets: target ? [target] : [], shot: b },
      )
  }

  private projectileCommands(b: Bullet, state: ProjectileState, rows?: ProjectileCommand[]) {
    if (!rows) return
    const c = b.cast
    for (const s of rows) {
      if (b.removed || !this.spend(c)) return
      switch (s.op) {
        case 'FindTarget':
          state.search = s
          this.lockProjectile(b, state)
          break
        case 'MoveProjectile':
          state.move = s
          if (s.mode === 'return') {
            state.target = undefined
            state.search = undefined
          }
          break
        case 'HitEvent':
          if (state.target?.alive)
            this.requestHit(c, s, state.target, { target: state.target, point: state.target, emitter: b }, b)
          break
        case 'PlayCue': {
          const at = state.event === 'hit' && state.target ? state.target : b
          this.playCue(c, s, at, state.target ?? c.actor, undefined, b)
          break
        }
        case 'EmitSignal': {
          const signal = b.step.id + '.' + s.signal
          this.log(c, 'signal', b.step.id, state.target ?? c.actor, signal, 0, b.def.element, {
            from: b,
            shot: b,
          })
          this.raise(c, signal, { point: b, emitter: b, target: state.target })
          break
        }
      }
    }
  }
  private advanceProjectile(b: Bullet, state: ProjectileState) {
    const owner = b.cast.actor
    if (state.pending) {
      state.id = state.pending
      state.pending = undefined
      state.frame = -1
      state.move = undefined
    }
    state.frame++
    state.event = undefined
    const a = b.def.actions![state.id]
    if (!owner.alive || this.getActor(owner.id) !== owner) {
      state.event = 'ownerLost'
      b.removed = true
      b.dx = b.dz = 0
      return
    }
    if (!state.frame)
      this.log(b.cast, 'projectileAction', b.step.id, owner, a.name, a.duration, b.def.element, {
        from: b,
        shot: b,
      })
    if (state.move && state.frame >= state.move.endExclusive) state.move = undefined
    const rows = a.schedule[state.frame]
    this.projectileCommands(b, state, rows)
    if (state.move?.mode === 'track' && !validLock(this, b, state)) {
      state.target = undefined
      // Don't issue a second identical search on the acquisition tick.
      if (state.search?.reacquire && !rows?.includes(state.search)) this.lockProjectile(b, state)
    }
    moveAction(b, state, owner)
  }
  private exitProjectile(b: Bullet, state: ProjectileState) {
    const a = b.def.actions![state.id]
    if (!state.event && state.frame + 1 >= a.duration) state.event = 'end'
    const event = state.event
    if (!event || event === 'ownerLost') return
    this.projectileCommands(b, state, a.schedule[event])
    state.pending =
      event === 'hit' ? a.onHit : event === 'lost' ? a.onLost : event === 'arrive' ? a.onArrive : a.next
    if (!state.pending) b.removed = true
  }

  private travel(b: Bullet) {
    const { def, cast: c } = b
    const dt = def.speed / TICKS
    const state = b.action
    if (state) this.advanceProjectile(b, state)
    else if (b.path) advancePath(b, b.path)
    else if (def.motion === 'homing') {
      const nearest = this.nearest(b, 'homing', c, b.step)
      if (nearest) {
        const desired = Math.atan2(nearest.z - b.z, nearest.x - b.x)
        const turn = (Math.abs(def.degreesPerSecond) * RAD) / TICKS
        b.angle += clamp(Math.atan2(Math.sin(desired - b.angle), Math.cos(desired - b.angle)), -turn, turn)
        b.dx = Math.cos(b.angle) * dt
        b.dz = Math.sin(b.angle) * dt
      }
    } else if (def.motion === 'orbit') {
      b.angle += (def.degreesPerSecond * RAD) / TICKS
      const anchor = b.orbit
      b.dx = (anchor ? anchor.owner.x + anchor.x : b.x0) + Math.cos(b.angle) * def.orbitRadius - b.x
      b.dz = (anchor ? anchor.owner.z + anchor.z : b.z0) + Math.sin(b.angle) * def.orbitRadius - b.z
    }
    b.age++
    // Airborne projectiles contact the ground only at landing.
    const landing = isAirborneMotion(def.motion)
    if (b.wave) this.travelWave(b, b.wave)
    else if (
      def.contact !== false &&
      (!state || (state.move?.contact && !state.event && !b.removed)) &&
      (!landing || b.age === def.lifetime)
    ) {
      let list: { e: Actor; t: number }[] | undefined
      // Conservative swept bounds. Keep custom collision providers in control of their own geometry.
      const filter = this.rules.target,
        custom = this.rules.sweep
      const cx = b.x + b.dx * 0.5,
        cz = b.z + b.dz * 0.5
      const halfX = Math.abs(b.dx) * 0.5 + def.radius + 0.00002,
        halfZ = Math.abs(b.dz) * 0.5 + def.radius + 0.00002
      const query =
        filter || this.rules.candidates ? queryFor(this, 'projectile', { origin: b }, c, b.step) : undefined
      const lock = state?.move?.mode === 'track' ? state.target : undefined
      const pool = query ? candidates(this, query) : this.opponents(c.actor)
      const size = lock ? (!this.rules.candidates || pool.includes(lock) ? 1 : 0) : pool.length
      for (let i = 0; i < size; i++) {
        const e = lock ?? pool[i]
        if (!e.alive || (filter && !filter(e, query!))) continue
        if (!custom && (Math.abs(e.x - cx) > halfX + e.radius || Math.abs(e.z - cz) > halfZ + e.radius))
          continue
        const prior = b.last.get(e.id)
        if (!state && prior !== undefined && (!def.rehit || this.time - prior < def.rehit)) continue
        const t = landing
          ? dist2(e, { x: b.x + b.dx, z: b.z + b.dz }) <= (e.radius + def.radius) ** 2
            ? 1
            : Infinity
          : (custom ?? sweep)(b.x, b.z, b.dx, b.dz, e, e.radius + def.radius)
        if (t >= 0 && t <= 1) (list ??= []).push({ e, t })
      }
      if (list) {
        list.sort((a, d) => a.t - d.t || a.e.id - d.e.id)
        for (const { e, t } of list) {
          if (!e.alive || this.exhausted) continue
          b.hits++
          if (state) {
            state.event = 'hit'
            state.target = e
            state.targetLife = e.deadAt
            b.dx *= t
            b.dz *= t
            this.hit(c, b.step, e, { x: b.x + b.dx, z: b.z + b.dz })
            break
          }
          b.last.set(e.id, this.time)
          this.hit(c, b.step, e)
          if (b.hits > def.pierce) {
            b.removed = true
            b.dx *= t
            b.dz *= t
            break
          }
        }
      }
    }
    b.x += b.dx
    b.z += b.dz
    // Moving pulses carry a point, never a stale target. Do not tick on destructive contact.
    if (!b.removed && def.interval && b.age % def.interval === 0) {
      this.raise(c, b.step.id + '.pulse', { point: b, emitter: b })
    }
    // F0 is this projectile's first travel tick. Use its own position even when
    // the original action has already finished. Expiration follows the last tick.
    const events = def.frames?.[b.age - 1]
    if (events && !b.removed) {
      for (const name of events) {
        if (b.removed) break
        const signal = b.step.id + '.' + name
        this.log(c, 'signal', b.step.id, c.actor, signal, 0, def.element, { from: b })
        this.raise(c, signal, { point: b, emitter: b })
      }
    }
    if (state && !b.removed) this.exitProjectile(b, state)
    // Include the final swept segment, even if a hit removes the shot on this tick.
    this.inspection?.travelled.push(b)
    if (b.age >= def.lifetime || (!b.path && (Math.abs(b.x) > 28 || Math.abs(b.z) > 22))) b.removed = true
    if (b.removed) {
      const reason =
        state &&
        (!state.pending && state.event ? state.event : b.age >= def.lifetime ? 'lifetime' : 'boundary')
      this.log(
        c,
        'projectileEnd',
        b.step.id,
        c.actor,
        def.name,
        b.hits,
        def.element,
        { from: b, shot: b },
        reason,
      )
      this.raise(c, b.step.id + '.expire', { point: b })
    }
  }

  private present(c: Cast, s: Instruction, ctx: Context) {
    if (!this.options.visuals || (s.bindCast && !c.active)) return
    const times = (c.presentationAt ??= new Map())
    if (this.time - (times.get(s.index) ?? -Infinity) < s.minGap) return
    const at = ctx.point ?? ctx.target ?? c.actor
    const sound = s.op === 'PlaySound'
    const effect = this.fx(c, s.op, at, s.element, sound ? 6 : s.ticks, 1, 0, undefined, sound, s.bindCast)
    if (!effect) return
    times.set(s.index, this.time)
    const params: Presentation =
      s.op === 'SceneDim'
        ? { op: 'SceneDim', opacity: s.opacity, fadeIn: s.fadeIn, fadeOut: s.fadeOut }
        : s.op === 'CameraShake'
          ? { op: 'CameraShake', axis: s.axis, strength: s.strength, punch: s.punch }
          : { op: 'PlaySound', soundId: s.soundId, gain: s.gain }
    effect.presentation = params
    effect.cast = c.serial
    effect.step = s.id
    if (this.options.trace || this.listeners.length) {
      const note =
        params.op === 'PlaySound'
          ? '音效 ' + params.soundId
          : params.op === 'SceneDim'
            ? '场景暗化 ' + params.opacity
            : '震屏 ' + params.strength
      this.log(c, 'cue', s.id, ctx.target ?? c.actor, note, 0, s.element, { from: at, effect })
    }
  }

  private playCue(c: Cast, s: Instruction, at: Point, target: Actor, emitter?: Point, shot?: Bullet) {
    if (!this.options.visuals || (s.bindCast && !c.active)) return
    const effect = this.fx(c, s.cue, at, s.element, s.ticks, s.scale, 0, emitter, s.sound, s.bindCast)
    if (effect) {
      effect.cast = c.serial
      effect.step = s.id
    }
    if (effect && s.cue === 'afterimage') {
      // Scheduled commands run before the motor phase. Sample the pose at this tick, then leave it in place.
      // The motor applies poses in order, so the last active pose wins.
      let pose: Span | undefined
      for (let i = c.spans.length - 1; i >= 0; i--) {
        if (c.spans[i].step.op === 'Pose') {
          pose = c.spans[i]
          break
        }
      }
      effect.afterimage = {
        team: c.actor.team,
        pose: pose?.step.pose ?? c.actor.pose,
        progress: pose
          ? poseProgress(pose.step, c.frame - pose.start, pose.step.endExclusive - pose.start)
          : c.actor.progress,
      }
    }
    if (this.options.trace || this.listeners.length) {
      // Preserve the original trace coordinates even when the cue uses a different anchor.
      this.log(c, 'cue', s.id, target, s.cue, 0, s.element, { from: shot ? at : target, shot, effect })
    }
  }

  private log(
    c: Cast,
    kind: TraceKind,
    step: string,
    a: Actor,
    note: string,
    amount = 0,
    element = c.program.element,
    detail?:
      | Status
      | HitEvent
      | { from: Point & { y?: number }; to?: Point; shot?: Bullet; effect?: Effect }
      | { targets: Actor[]; shot?: Bullet },
    reason?: string,
    gone = false,
    consumed?: number,
  ) {
    if (!this.options.trace && !this.listeners.length) return
    const t: Trace = {
      seq: ++this.eventSeq,
      skill: c.program.id,
      t: this.time,
      frame: c.frame,
      caster: detail && 'caster' in detail ? detail.caster.id : c.actor.id,
      target: a.id,
      x: a.x,
      z: a.z,
      hp: a.hp,
      kind,
      step,
      note,
      amount,
      element,
    }
    const shot = detail && 'shot' in detail ? detail.shot : undefined
    if (detail && 'projectile' in detail && detail.projectile) {
      const p = detail.projectile
      t.launcher = p.launcher
      t.shot = p.shot
      t.action = p.action
      t.localFrame = p.localFrame
      t.projectile = p.id
    } else if (shot?.action) {
      t.launcher = shot.step.id
      t.projectile = shot.step.projectile
      t.action = shot.action.id
      t.shot = shot.id
      t.localFrame = shot.action.frame
    }
    if (detail && 'targets' in detail) t.targets = detail.targets.map((a) => a.id)
    if (detail && 'from' in detail) {
      const location = detail
      t.x = location.from.x
      t.z = location.from.z
      if (location.from.y !== undefined) t.y = location.from.y
      if (location.to) {
        t.endX = location.to.x
        t.endZ = location.to.z
      }
      if (location.effect) {
        const origin = this.effectOrigin(location.effect)
        t.cueX = origin.x
        t.cueZ = origin.z
      }
    }
    if (reason) t.reason = reason
    if (consumed !== undefined) t.consumed = consumed
    if (detail && 'owner' in detail) {
      const status = detail
      t.buff = status.id
      t.stacks = gone ? 0 : status.stacks
      t.expires = gone ? this.time : status.expires
      if (!gone && status.nextTick < status.expires) t.nextTick = status.nextTick
      t.remaining = gone ? 0 : remainingDamage(status)
    }
    if (this.options.trace) {
      if (this.traces.length >= LIMITS.trace) this.traces.splice(0, 500)
      this.traces.push(t)
    }
    for (const f of this.listeners) f(t)
  }
  private fx(
    c: Cast,
    cue: Effect['cue'],
    p: Point,
    element: Element,
    ticks: number,
    scale = 1,
    value = 0,
    to?: Point,
    sound = false,
    bindCast = false,
  ) {
    if (!this.options.visuals) return
    const numeric =
      cue === 'damage' ? 1 : cue === 'healNumber' ? 2 : cue === 'shieldNumber' ? 3 : cue === 'blocked' ? 4 : 0
    const target = p instanceof Actor ? p.id : undefined
    const key = target && numeric ? target * 8 + numeric : 0
    if (key) {
      const old = this.numbers.get(key)
      if (old) {
        old.value += value
        return
      }
    }
    if (this.effects.length >= LIMITS.activeEffects) return
    if (bindCast) c.hasBoundCues = true
    const e: Effect = {
      seq: ++this.fxSeq,
      boundCast: bindCast ? c.serial : undefined,
      t: this.time,
      target,
      cue,
      x: p.x,
      z: p.z,
      x2: to?.x ?? p.x,
      y2: to && 'y' in to && typeof to.y === 'number' ? to.y : undefined,
      z2: to?.z ?? p.z,
      facing: c.facing,
      source: c.actor.id,
      element,
      ticks,
      scale,
      value,
      sound,
    }
    if (key) this.numbers.set(key, e)
    this.effects.push(e)
    return e
  }
}
