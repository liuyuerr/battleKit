import type { ProjectileCommand } from '../compiler'
import {
  Actor,
  type Bullet,
  type Cast,
  type Command,
  type Context,
  type Effect,
  type Element,
  type Point,
  type Presentation,
  type Span,
  type Status,
  type Trace,
  type TraceKind,
} from './model'
import type { HitEvent } from './combat'
import type { World } from './world'
import { remainingDamage } from './status'
import { LIMITS, prune } from './arena'

/** Retime the pose, never the cast. Older plans and short clips keep linear sampling. */
export function poseProgress(s: Command<'Pose'>, elapsed: number, duration: number) {
  const last = duration - 1
  if (last <= 0) return 1
  if (!s.accentAt) return elapsed / last
  const peak = Math.min(last, s.accentAt)
  if (elapsed <= peak) return (0.48 * elapsed) / peak
  const release = Math.min(last, peak + (s.poseHold ?? 0))
  if (elapsed <= release) return 0.48
  return 0.48 + (0.52 * (elapsed - release)) / (last - release)
}

/** Owns transient effects and optional trace collection. No renderer is required. */
export class BattleOutput {
  constructor(private readonly world: World) {}
  readonly traces: Trace[] = []
  readonly effects: Effect[] = []
  private eventSeq = 0
  private fxSeq = 0
  /** Merge simultaneous labels for a target. Traces and gameplay callbacks remain one per resolution. */
  private numbers = new Map<number, Effect>()
  private listeners: ((trace: Trace) => void)[] = []
  onTrace(f: (t: Trace) => void) {
    this.listeners.push(f)
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== f)
    }
  }

  get observed() {
    return this.world.options.trace || this.listeners.length > 0
  }
  beginFrame() {
    if (this.numbers.size) this.numbers.clear()
    if (this.effects.length) prune(this.effects, (e) => this.world.time - e.t < e.ticks)
  }
  endCast(c: Cast) {
    if (c.hasBoundCues && this.effects.length) prune(this.effects, (e) => e.boundCast !== c.serial)
  }
  endProjectile(shot: Bullet, forced: boolean) {
    if (!shot.hasBoundCues) return
    // A normal landing is still visible on the impact tick. Destruction has no impact.
    if (forced) prune(this.effects, (e) => e.boundProjectile !== shot.id)
    else
      for (const e of this.effects)
        if (e.boundProjectile === shot.id) e.ticks = Math.min(e.ticks, this.world.time - e.t + 1)
  }
  present(c: Cast, s: Command<'SceneDim' | 'CameraShake' | 'PlaySound'>, ctx: Context) {
    const bound = 'bindCast' in s && s.bindCast
    if (!this.world.options.visuals || (bound && !c.active)) return
    const times = (c.presentationAt ??= new Map())
    if (this.world.time - (times.get(s.index) ?? -Infinity) < s.minGap) return
    const at = ctx.point ?? ctx.target ?? c.actor
    const sound = s.op === 'PlaySound'
    const effect = this.fx(c, s.op, at, s.element, sound ? 6 : s.ticks, 1, 0, undefined, sound, bound)
    if (!effect) return
    times.set(s.index, this.world.time)
    const params: Presentation =
      s.op === 'SceneDim'
        ? { op: 'SceneDim', opacity: s.opacity, fadeIn: s.fadeIn, fadeOut: s.fadeOut }
        : s.op === 'CameraShake'
          ? { op: 'CameraShake', axis: s.axis, strength: s.strength, punch: s.punch }
          : { op: 'PlaySound', soundId: s.soundId, gain: s.gain }
    effect.presentation = params
    effect.cast = c.serial
    effect.step = s.id
    if (this.observed) {
      const note =
        params.op === 'PlaySound'
          ? '音效 ' + params.soundId
          : params.op === 'SceneDim'
            ? '场景暗化 ' + params.opacity
            : '震屏 ' + params.strength
      this.log(c, 'cue', s.id, ctx.target ?? c.actor, note, 0, s.element, { from: at, effect })
    }
  }

  playCue(
    c: Cast,
    s: Command<'PlayCue'> | ProjectileCommand<'PlayCue'>,
    at: Point & Pick<Bullet, 'y' | 'mount'>,
    target: Actor,
    emitter?: Point,
    shot?: Bullet,
  ) {
    const bound = 'bindCast' in s && s.bindCast
    if (!this.world.options.visuals || (bound && !c.active)) return
    const effect = this.fx(c, s.cue, at, s.element, s.ticks, s.scale, 0, emitter, s.sound, bound)
    if (effect) {
      effect.cast = c.serial
      effect.step = s.id
      if ('anchor' in s && s.anchor === 'object' && at.y !== undefined) {
        effect.y = at.y
        effect.mount = at.mount
      }
      if (s.cue === 'grapple') effect.target = target.id
      if (shot && 'bindLanding' in s && s.bindLanding) {
        effect.boundProjectile = shot.id
        shot.hasBoundCues = true
      }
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
        job: c.actor.job,
        pose: pose?.step.op === 'Pose' ? pose.step.pose : c.actor.pose,
        progress:
          pose?.step.op === 'Pose'
            ? poseProgress(pose.step, c.frame - pose.start, pose.step.endExclusive - pose.start)
            : c.actor.progress,
      }
    }
    if (this.observed) {
      // Preserve the original trace coordinates even when the cue uses a different anchor.
      this.log(c, 'cue', s.id, target, s.cue, 0, s.element, { from: shot ? at : target, shot, effect })
    }
  }

  log(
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
      | { from: Point & { y?: number }; to?: Point; shot?: Bullet; effect?: Effect; forced?: boolean }
      | { targets: Actor[]; shot?: Bullet },
    reason?: string,
    gone = false,
    consumed?: number,
  ) {
    if (!this.observed) return
    const t: Trace = {
      seq: ++this.eventSeq,
      skill: c.program.id,
      t: this.world.time,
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
    } else if (shot && (shot.action || kind === 'projectileEnd' || kind === 'cue')) {
      t.launcher = shot.step.id
      t.projectile = shot.step.projectile
      t.shot = shot.id
      if (shot.action) {
        t.action = shot.action.id
        t.localFrame = shot.action.frame
      }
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
        const origin = this.world.effectOrigin(location.effect)
        t.cueX = origin.x
        t.cueZ = origin.z
      }
    }
    if (reason) t.reason = reason
    if (detail && 'forced' in detail && detail.forced) t.forced = true
    if (consumed !== undefined) t.consumed = consumed
    if (detail && 'owner' in detail) {
      const status = detail
      t.buff = status.id
      t.stacks = gone ? 0 : status.stacks
      t.expires = gone ? this.world.time : status.expires
      if (!gone && status.nextTick < status.expires) t.nextTick = status.nextTick
      t.remaining = gone ? 0 : remainingDamage(status)
    }
    if (this.world.options.trace) {
      if (this.traces.length >= LIMITS.trace) this.traces.splice(0, 500)
      this.traces.push(t)
    }
    for (const f of this.listeners) f(t)
  }
  fx(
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
    if (!this.world.options.visuals) return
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
      t: this.world.time,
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
