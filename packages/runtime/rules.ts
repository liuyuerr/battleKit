import type { Actor, Cast, Element, Instruction, Status, WorldPoint, Program } from './model'
import type { sweep, touches } from './geometry'
import { adjustedDamage } from './attributes'
import type { HitEvent, HitResolver } from './combat'
import type { TargetQuery } from './targeting'

/** The amount for a timed effect is evaluated once per grant. Settlement consumes that snapshot. */
export type DamageSource = 'direct' | 'tick' | 'full' | 'incoming' | 'settle'
export type Control = 'push' | 'pull' | 'freeze' | 'stun' | 'root' | 'silence' | 'slow'
export type ActionGate = 'cast' | 'walk' | 'advance'
export type Reaction = 'hit' | 'flash' | 'none'
export type DamageFormula = (
  from: Actor,
  target: Actor,
  raw: number,
  source: Exclude<DamageSource, 'settle'>,
  element: Element,
  cast: Cast,
  step: HitEvent['step'],
) => number

/** Trusted synchronous project code. These function references are bound once per World.
 * A positive numeric result is rounded before shields. The reference World owns HP and death.
 * Return a nonempty reason to reject a control / buff, undefined to continue local checks. */
export interface BattleRules {
  /** Complete host ownership or middleware. Only calling local(event) applies the reference rules. */
  hit?: HitResolver
  /** Look up a named object. Return a live point for orbiting or a snapshot for a fixed anchor. */
  object?: (key: string, cast: Cast, step: Instruction) => Actor | WorldPoint | undefined
  /** Return a world-space mount position at this tick. Undefined falls back to the web rig. */
  socket?: (actor: Actor, name: string, cast: Cast, step: Instruction) => WorldPoint | undefined
  /** A host may apply its own transition priorities and permission lists. */
  cancel?: (cast: Cast, input: 'move' | 'skill', next: Program | undefined, granted: boolean) => boolean
  /** Called only on positive damage to an active actor, after mitigation. Death and explicit interrupts win. */
  interrupt?: (victim: Cast, event: HitEvent, amount: number, suggested: boolean) => boolean
  damage?: DamageFormula
  control?: (kind: Control, target: Actor, cast: Cast, step: Instruction) => string | undefined
  buff?: (definition: Status['def'], target: Actor, cast: Cast, step: Instruction) => string | undefined
  /** Return undefined to keep the default hit / armor response. */
  reaction?: (
    source: DamageSource,
    target: Actor,
    from: Actor,
    cast: Cast,
    stepId: string,
  ) => Reaction | undefined
  /** Borrow a project-provided actor list. Undefined uses the default team, [] explicitly finds nothing. */
  candidates?: (query: Readonly<TargetQuery>, defaults: readonly Actor[]) => readonly Actor[] | undefined
  /** Restrict eligibility, also when reusing a previously saved list. */
  target?: (candidate: Actor, query: Readonly<TargetQuery>) => boolean
  /** Negative puts a first. Undefined uses authored ordering. Swept contacts always use impact time. */
  compareTargets?: (a: Actor, b: Actor, query: Readonly<TargetQuery>) => number | undefined
  overlaps?: typeof touches
  waveSweep?: typeof import('./wave').sweepWave
  sweep?: typeof sweep
  /** Optional project lock policy, e.g. silence on cast only. Local death and cooldown checks still run. */
  locked?: (actor: Actor, action: ActionGate, program?: Program) => boolean
  moveSpeed?: (actor: Actor, defaultRate: number) => number
}

/** The reference host separates input permission from already running actions. */
export function statusLock(actor: Actor, action: ActionGate, program?: Program) {
  if (!actor.statuses.length) return false
  if (actor.has('freeze') || actor.has('stun')) return true
  if (action === 'walk' || (action === 'cast' && program?.actionType === 'dodge')) return actor.has('root')
  return action === 'cast' && (program?.actionType ?? 'skill') === 'skill' && actor.has('silence')
}
export function statusControl(def: Status['def']): Control | undefined {
  switch (def.kind) {
    case 'freeze':
    case 'stun':
    case 'root':
    case 'silence':
      return def.kind
    default:
      return def.moveRate < 0 ? 'slow' : undefined
  }
}

export function defaultReaction(source: DamageSource): Reaction {
  return source === 'tick' ? 'none' : 'hit'
}

/** One possible game policy, not a new status kind. Adjusts only training enemies. */
export function rulesForTraining({ armor = false, multiplier = 1 } = {}): BattleRules {
  if (!Number.isFinite(multiplier) || multiplier < 0 || multiplier > 10)
    throw new RangeError('训练倍率应在 0～10 之间')
  const rules: BattleRules = {}
  if (armor) {
    rules.control = (_kind, target) => (target.team === 'enemy' ? 'control_immune' : undefined)
    rules.reaction = (source, target) => (target.team === 'enemy' ? 'none' : defaultReaction(source))
  }
  if (multiplier !== 1)
    rules.damage = (from, target, raw) =>
      adjustedDamage(from, target, target.team === 'enemy' ? raw * multiplier : raw)
  return rules
}
export { adjustedDamage }
