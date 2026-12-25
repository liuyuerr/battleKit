/** Portable scheduler shared by the reference World and game-owned hosts.
 * Runtime imports are limited to the input names and two small data holders. */
import { INPUTS } from '../schema/model'
import { Cast } from './model'
import type { Actor, Condition, Context, InputKey, Instruction, Program, Span, TraceKind } from './model'
export { Cast } from './model'
export type { Context, InputKey, Instruction, Program, Span, TraceKind } from './model'

const blank: Context<never> = Object.freeze({})
const noKeys: readonly InputKey[] = []

/** Call beginFrame once per world tick, advance each active cast, deliver any external
 * contacts, then commit each branch. A host may keep emitting events for detached effects. */
export abstract class Timeline<T extends { facing: 1 | -1 } = Actor> {
  time = -1
  private budget = 0
  protected exhausted = false
  private depth = 0
  private sequence = 0

  beginFrame(budget = 4096) {
    this.time++
    this.budget = budget
    this.exhausted = false
  }

  createCast(program: Program, actor: T) {
    return new Cast(program, actor, this.time + 1, actor.facing, ++this.sequence)
  }

  protected abstract command(cast: Cast<T>, step: Instruction, context: Context<T>): void
  protected abstract span(cast: Cast<T>, span: Span): void
  protected abstract stacks(cast: Cast<T>, actor: T, id: string): number
  protected abstract target(cast: Cast<T>, by: string, context: Context<T>, step: Instruction): T | undefined
  protected abstract notice(cast: Cast<T>, kind: TraceKind, id: string, note: string, amount?: number): void

  private matches(c: Condition, cast: Cast<T>, target: () => T | undefined): boolean {
    if ('items' in c) {
      const matches = (item: Condition) => this.matches(item, cast, target)
      const result = c.kind === 'all' ? c.items.every(matches) : c.items.some(matches)
      return c.negated ? !result : result
    }
    let value = 0
    if (c.kind === 'signal') value = Number(cast.flagged.has(c.name))
    else if (c.kind === 'var') value = cast.vars.get(c.name) ?? 0
    else {
      const a = c.kind === 'self' ? cast.actor : target()
      value = a ? this.stacks(cast, a, c.name) : 0
    }
    const result =
      c.compare === '=='
        ? value === c.value
        : c.compare === '>'
          ? value > c.value
          : c.compare === '<='
            ? value <= c.value
            : c.compare === '<'
              ? value < c.value
              : value >= c.value
    return c.negated ? !result : result
  }

  /** An interrupt cancels interval end events. */
  cancel(c: Cast<T>, reason: Exclude<Cast['endReason'], 'finish' | undefined> = 'interrupt') {
    if (!c.active) return
    c.endReason = reason
    c.interrupted = true
    this.end(c)
  }
  commit(c: Cast<T>) {
    if (c.active && c.jump !== undefined) {
      c.next = c.jump < 0 ? c.program.duration : c.jump
      c.spans.length = 0
      c.phase = 0
      c.rate = 1
      c.jump = undefined
    }
  }
  private recordKeys(c: Cast<T>, keys: readonly InputKey[]) {
    for (let i = 0; i < INPUTS.length; i++) {
      const key = INPUTS[i],
        bit = 1 << i
      const down = keys.includes(key)
      if (down === !!(c.heldMask & bit)) continue
      c.heldMask ^= bit
      if (down) c.pressed[key] = this.time
      else c.released[key] = this.time
    }
  }
  advance(c: Cast<T>, keys: readonly InputKey[] = noKeys, locked = false) {
    if (!c.active) return
    if (c.program.hasInput) this.recordKeys(c, keys)
    if (c.paused > 0 || locked) {
      if (c.paused > 0) c.paused--
      return
    }
    // Consume one world tick in pieces. Recompute the cost after every boundary:
    // a fast interval can end halfway through this tick. F0 always starts at W0.
    if (c.frame < 0) {
      this.actionFrame(c, keys)
      return
    }
    let remaining = 1
    while (c.active && remaining > 1e-9) {
      const cost = (1 - c.phase) / c.rate
      if (remaining + 1e-9 < cost) {
        c.phase += remaining * c.rate
        // A short press or release during a slow frame still belongs to its open window.
        if (remaining === 1 && c.program.hasInput)
          for (const sp of c.spans) if (sp.step.op === 'InputWindow') this.input(c, sp, keys, false)
        break
      }
      c.phase = 0
      remaining -= cost
      this.actionFrame(c, keys)
      // Never advance past a contact freeze or into a branch queued for commit.
      if (c.paused || c.jump !== undefined) break
    }
  }
  protected beginActionFrame(_c: Cast<T>) {}
  private actionFrame(c: Cast<T>, keys: readonly InputKey[]) {
    if (c.next >= c.program.duration) {
      this.end(c)
      return
    }
    c.frame = c.next++
    this.beginActionFrame(c)
    c.observeFrame?.(c.frame)
    if (c.frame === 0) this.notice(c, 'cast', '', c.program.name)
    for (let ix = c.spans.length - 1; ix >= 0; ix--) {
      const sp = c.spans[ix]
      if (c.frame >= sp.step.endExclusive) {
        c.spans.splice(ix, 1)
        this.spanEnd(c, sp)
      }
    }
    const incoming = c.program.schedule.get(c.frame)
    if (incoming)
      for (const s of incoming) {
        this.execute(c, s, blank)
        if (!c.active) return
      }
    // Motor and input phases precede contact evaluation, independently of track order.
    c.rate = 1
    for (const sp of c.spans) {
      const s = sp.step
      switch (s.op) {
        case 'ActionSpeed':
          c.rate = s.rate
          break
        case 'Pose':
        case 'Move':
          this.span(c, sp)
          break
        case 'InputWindow':
          this.input(c, sp, keys, true)
          break
      }
    }
    for (const sp of c.spans) if (sp.step.op === 'HitWindow') this.span(c, sp)
  }
  private input(c: Cast<T>, sp: Span, keys: readonly InputKey[], advancing: boolean) {
    const s = sp.step
    if (s.op !== 'InputWindow' || sp.accepted) return
    if (s.mode === 'hold') {
      if (!keys.includes(s.input)) sp.hold = 0
      else if (advancing) sp.hold++
      if (sp.hold < s.holdTicks) return
    } else {
      const edges = s.mode === 'press' ? c.pressed : c.released
      if (this.time - edges[s.input] > s.bufferTicks) return
      edges[s.input] = -Infinity
    }
    sp.accepted = true
    this.notice(c, 'input', s.id, s.input)
    this.raise(c, s.id + '.accept', { target: c.actor })
  }
  private spanEnd(c: Cast<T>, sp: Span) {
    if (sp.step.op === 'InputWindow' && !sp.accepted) {
      this.notice(c, 'miss', sp.step.id, '未接续')
      this.raise(c, sp.step.id + '.miss', blank)
    }
    this.raise(c, sp.step.id + '.end', blank)
  }
  private end(c: Cast<T>) {
    if (!c.active) return
    c.active = false
    c.rate = 1
    c.phase = 0
    c.endReason ??= 'finish'
    if (!c.interrupted) for (const sp of c.spans) this.spanEnd(c, sp)
    c.spans.length = 0
    this.notice(c, c.interrupted ? 'interrupt' : 'finish', '', c.program.name)
  }
  protected warn(c: Cast<T>, note: string) {
    if (this.exhausted) return
    this.exhausted = true
    this.notice(c, 'warn', '', note)
  }
  raise(c: Cast<T>, signal: string, ctx: Context<T> = blank) {
    if (this.exhausted) return
    c.flagged.add(signal)
    const ops = c.program.listeners.get(signal)
    if (!ops) return
    if (this.depth >= 40) {
      this.warn(c, '触发深度超限')
      return
    }
    this.depth++
    try {
      for (const s of ops) this.execute(c, s, ctx)
    } finally {
      this.depth--
    }
  }
  protected spend(c: Cast<T>) {
    if (this.exhausted) return false
    if (--this.budget >= 0) return true
    this.warn(c, '超出每帧执行预算')
    return false
  }
  private execute(c: Cast<T>, s: Instruction, ctx: Context<T>) {
    if (this.exhausted) return
    if (s.condition) {
      // A short-circuited branch never asks the host to resolve a target.
      let resolved = !!ctx.target
      let target = ctx.target
      const check = () => {
        if (!resolved) {
          resolved = true
          target = this.target(c, 'target' in s ? (s.target ?? 'hit') : 'hit', ctx, s)
        }
        return target
      }
      if (!this.matches(s.condition, c, check)) {
        if (s.op === 'BeginStage') this.end(c)
        return
      }
    }
    if (!this.spend(c)) return
    c.observeStep?.(s)
    const a = c.actor
    if (s.endExclusive !== undefined) {
      c.spans.push({
        step: s,
        start: c.frame,
        hold: 0,
        accepted: false,
        touched: s.op === 'HitWindow' ? new Map() : undefined,
      })
      if (s.op === 'Move') this.notice(c, 'move', s.id, '位移', s.distance)
      this.raise(c, s.id + '.start', { target: a })
      return
    }
    if (s.signals) {
      this.raise(c, s.id + '.start', ctx)
      this.command(c, s, ctx)
      return
    }
    if (s.op === 'BeginStage') {
      c.stage = s
      c.cancelPoint = undefined
      this.raise(c, s.id + '.start', ctx)
      return
    }
    this.raise(c, s.id + '.start', ctx)
    switch (s.op) {
      case 'SetVariable':
        c.vars.set(s.variable, (s.change === 'add' ? (c.vars.get(s.variable) ?? 0) : 0) + s.value)
        this.notice(c, 'counter', s.id, s.variable, c.vars.get(s.variable))
        break
      case 'AddCancelPoint':
        if (c.active) c.cancelPoint = s
        break
      case 'Transition':
        if (c.active && (s.to < 0 || s.to > c.frame)) {
          c.jump = s.to
          this.notice(c, 'branch', s.id, s.to < 0 ? '提前结束' : '跳转到 ' + s.to + ' 帧', s.to)
        } else if (c.active) {
          this.notice(c, 'warn', s.id, '跳转帧已过去')
        }
        break
      case 'HitStop':
        if (c.active) c.paused = Math.max(c.paused, s.ticks)
        break
      default:
        this.command(c, s, ctx)
    }
  }
}

/** Build artifact for a game that already implements command handlers. Only exchange validated
 * author JSON with tools. Compiled plans are trusted, versioned, build-time data. */
export interface TimelinePlan extends Omit<Program, 'ops' | 'schedule' | 'listeners'> {
  format: 1 | 2 | 3
  ops: Instruction[]
  schedule: [number, number[]][]
  listeners: [string, number[]][]
}

function indices<K>(table: ReadonlyMap<K, Instruction[]>): [K, number[]][] {
  return Array.from(table, ([k, list]) => [k, list.map((s) => s.index)])
}
export function makePlan(p: Program): TimelinePlan {
  return {
    ...p,
    // Keep simpler plans portable and make older schedulers reject unsupported timing or conditions.
    format: p.ops.some((s) => s.op === 'ActionSpeed')
      ? 3
      : p.ops.some((s) => s.condition && 'items' in s.condition)
        ? 2
        : 1,
    ops: p.ops.map(({ handler: _ignored, ...op }) => op),
    schedule: indices(p.schedule),
    listeners: indices(p.listeners),
  }
}

/** Fail at load time if a gameplay capability has not been implemented in this host. */
export function loadPlan(plan: TimelinePlan, supported: Iterable<string>): Program {
  const { format, ops, schedule, listeners, ...rest } = plan
  if (format !== 1 && format !== 2 && format !== 3) throw new Error('不支持的时间轴版本')
  for (const s of ops)
    if (
      !s.signals &&
      s.op === 'ActionSpeed' &&
      (format !== 3 || !Number.isFinite(s.rate) || s.rate < 0.1 || s.rate > 4)
    )
      throw new Error('无效的动作变速计划')
  const allowed = new Set(supported)
  for (const op of [
    'InputWindow',
    'HitStop',
    'ActionSpeed',
    'Transition',
    'SetVariable',
    'AddCancelPoint',
    'BeginStage',
    'ArmorWindow',
    'GuardWindow',
  ])
    allowed.add(op)
  for (const s of ops) if (!allowed.has(s.op)) throw new Error('宿主缺少命令 ' + s.op + ' / ' + s.id)
  for (const def of Object.values(rest.projectiles ?? {}))
    for (const action of Object.values(def.actions ?? {}))
      for (const list of Object.values(action.schedule))
        for (const cmd of list)
          if (!allowed.has(cmd.op)) throw new Error('宿主缺少投射物命令 ' + cmd.op + ' / ' + cmd.id)
  function restore<K>(rows: [K, number[]][]) {
    const table = new Map<K, Instruction[]>()
    for (const [key, ids] of rows)
      table.set(
        key,
        ids.map((i) => {
          if (!Number.isInteger(i) || !ops[i]) throw new Error('时间轴步骤索引无效')
          return ops[i]
        }),
      )
    return table
  }
  return { ...rest, ops, schedule: restore(schedule), listeners: restore(listeners) }
}
