import type { ProjectileCommand } from '../compiler'
import { adjustedDamage, changeHealth } from './attributes'
import type { Actor, Cast, Command, Element, Instruction, Status } from './model'
import type { BattleRules, DamageSource } from './rules'

/** A request, independent of whether a target actually loses HP.
 * An explicit amount is already valued (periodic snapshot / settlement).
 * Fields are borrowed for the duration of this synchronous call. */
export interface HitEvent {
  /** Contact context for a projectile-local request. x/z are the actual projectile
   * center on contact. The caster and cast remain the original owner. */
  readonly projectile?: Readonly<{
    id: string
    shot: number
    launcher: string
    action: string
    localFrame: number
    x: number
    z: number
  }>
  readonly time: number
  readonly cast: Cast
  readonly stepId: string
  readonly step?: Instruction | ProjectileCommand<'HitEvent'>
  readonly caster: Actor
  readonly target: Actor
  readonly element: Element
  readonly source: DamageSource | 'heal'
  readonly power: number
  readonly flat: number
  /** Normalized distance along the emission radius, available for wave contacts. */
  readonly rangeRatio?: number
  readonly scale: number
  readonly amount?: number
  readonly buff?: Status
}
export type HitResult =
  { status: 'applied'; amount: number } | { status: 'blocked'; reason: string } | { status: 'ignored' }

export type HitResolver = (event: HitEvent, local: (event: HitEvent) => HitResult) => HitResult
export type Absorb = (cast: Cast, id: string, target: Actor, amount: number) => number

/** Small, replaceable local game. The scheduler never reads or modifies HP.
 * Both the editor and the standalone playground use this same implementation. */
export class LocalBattle {
  private readonly formula: BattleRules['damage']
  private readonly handler: BattleRules['hit']
  constructor(
    rules: BattleRules = {},
    private readonly absorb?: Absorb,
  ) {
    this.formula = rules.damage
    this.handler = rules.hit
  }

  private value(
    from: Actor,
    target: Actor,
    raw: number,
    source: Exclude<DamageSource, 'settle'>,
    element: Element,
    c: Cast,
    s?: HitEvent['step'],
  ) {
    if (!this.formula) return adjustedDamage(from, target, raw)
    const n = this.formula(from, target, raw, source, element, c, s)
    if (!Number.isFinite(n)) throw new RangeError('伤害公式必须返回有限值')
    return Math.max(0, Math.round(n))
  }

  /** Grant-time snapshot. Never reapply attack, defense or a project multiplier to settlement. */
  snapshot(c: Cast, s: Command<'AddBuff'>, target: Actor, d: Status['def']) {
    if (!d.dotPower && !d.dotFlat) return 0
    const raw = (c.actor.attack * d.dotPower + d.dotFlat) * s.factor
    return this.value(c.actor, target, raw, 'tick', d.element, c, s)
  }

  resolve(event: HitEvent): HitResult {
    if (!this.handler) return this.local(event)
    const result = this.handler(event, this.local)
    if (result?.status === 'applied' && Number.isFinite(result.amount) && result.amount >= 0) {
      if (event.source !== 'heal' && result.amount === 0) return { status: 'blocked', reason: 'zero_damage' }
      return result
    }
    if (result?.status === 'ignored' || (result?.status === 'blocked' && result.reason)) return result
    throw new TypeError('命中事件必须同步返回有效的 applied / blocked / ignored 结果')
  }

  private readonly local = (e: HitEvent): HitResult => {
    const { target, caster, source } = e
    if (!target.alive) return { status: 'ignored' }
    const raw = (caster.attack * e.power + e.flat) * e.scale
    if (source === 'heal')
      return {
        status: 'applied',
        amount: changeHealth(target, Math.max(0, raw) * Math.max(0, 1 + target.rate('healRate'))),
      }
    if (target.has('invulnerable')) return { status: 'blocked', reason: 'invulnerable' }
    const amount =
      e.amount ??
      this.value(caster, target, raw, source === 'settle' ? 'direct' : source, e.element, e.cast, e.step)
    // The defender owns this window. Self damage, periodic effects and unrelated immunity cannot parry.
    if (
      amount > 0 &&
      (source === 'direct' || source === 'incoming') &&
      caster.team !== target.team &&
      target.cast?.active &&
      target.cast.spans.some((sp) => sp.step.op === 'GuardWindow')
    )
      return { status: 'blocked', reason: 'guard' }
    const left = this.absorb ? this.absorb(e.cast, e.stepId, target, amount) : amount
    if (left <= 0) return { status: 'blocked', reason: 'absorbed' }
    return { status: 'applied', amount: -changeHealth(target, -left) }
  }
}
