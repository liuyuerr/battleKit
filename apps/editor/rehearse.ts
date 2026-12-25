import { Preview, type Trace, type Program } from '../../packages/runtime'
import { CATALOG, isExtension } from '../../packages/schema/catalog'
import type { Skill } from '../../packages/schema/model'
import type { TimelineItem } from './timeline'
import type { TriggerPoint } from './timeline/layout'
import { TimelineClock } from './timeline/clock'
import type { DrillSetup } from './doc'
import { runtimeDrill } from './training'
import { recordRanges, type Samples } from './collision'

/** The editable portion uses action frames. Append world ticks for effects that outlive the action. */
export function rehearse(s: Skill, drill: DrillSetup, program: Program) {
  const frames = new Int32Array(s.duration).fill(-1)
  const clock = new TimelineClock()
  const results: TimelineItem[] = []
  const first = new Map<string, number>()
  const cues = new Map<string, Trace>()
  const triggers = new Map<string, TriggerPoint[]>()
  const limited = new Set<string>()
  const ranges: Samples = new Map()
  const flights = new Map<
    string,
    { start: number; end: number; shot?: number; actions?: { id: string; frame: number }[] }
  >()
  const basic = {
    clock,
    frames,
    results,
    first,
    cues,
    triggers,
    limited,
    ranges,
    flights,
    length: s.duration,
    incomplete: false,
    finishedAt: undefined as number | undefined,
    tail: undefined as { worldStart: number; length: number } | undefined,
  }
  if (
    program.ops.some(
      (op) =>
        !op.signals &&
        op.op === 'SpawnProjectile' &&
        op.count * (op.repeat ?? 1) * (drill.targets ?? s.demo?.targets ?? 3) > 12500,
    )
  ) {
    return { ...basic, incomplete: true }
  }
  const p = new Preview(
    s,
    { ...runtimeDrill(drill), visuals: true, trace: false, inspectCollisions: true },
    program,
  )
  const w = p.world,
    cast = w.hero.cast!
  const groups = new Map<string, { column: number; sum: number; count: number; x: Trace }>()
  const markers = new Map<string, { item: TimelineItem; count: number }>()
  const statuses = new Map<string, { first: Trace; start: number; targets: Set<number> }>()
  const changesSpeed = program.ops.some((step) => step.op === 'ActionSpeed')
  let meaningfulLength = changesSpeed ? 1 : s.duration
  cast.observeFrame = (frame) => {
    frames[frame] = w.time
    // A fast final pose and finish can share the same world tick.
    meaningfulLength = Math.max(meaningfulLength, w.time + 1)
  }
  let finishedAt: number | undefined
  let lastEffect = -1
  function closeStatus(k: string, end: number, target?: number) {
    const state = statuses.get(k)
    if (!state) return
    if (target !== undefined) {
      state.targets.delete(target)
      if (state.targets.size) return
    }
    const { first: t, start } = state
    statuses.delete(k)
    if (start < 0) return
    results.push({
      id: '@status.' + t.seq,
      owner: t.step,
      worldFrame: t.t,
      label: t.note,
      track: '状态结果',
      start,
      endExclusive: Math.max(start + 1, end),
      color: '#4cc6a8',
      locked: true,
    })
  }
  const events: Trace[] = []
  // A log line need not exist for an executed command (notably HitStop and FaceTarget).
  // For presentation commands record only actual cues, after minGap/positiveOnly and binding checks.
  const fired = new Map<string, { id: string; count: number; frame?: number }>()
  function record(id: string) {
    // A scheduled HitStop can also be skipped, repeated or cut short. Record its real trigger.
    if (!s.steps[id]?.on && s.steps[id]?.op !== 'HitStop') return
    const frame = cast.active && frames[cast.frame] === w.time ? cast.frame : undefined
    const key = id + '@' + frame
    const point = fired.get(key)
    if (point) point.count++
    else fired.set(key, { id, count: 1, frame })
    if (!first.has(id)) first.set(id, w.time)
  }
  cast.observeStep = (step) => {
    switch (step.op) {
      case 'PlayCue':
      case 'CameraShake':
      case 'SceneDim':
      case 'PlaySound':
        return
      case 'HitStop':
        if (!cast.active) return
    }
    record(step.id)
  }
  let extraPoints = 0
  w.onTrace((t) => {
    // Index actual triggers, including branches, hit stop and projectile-local effects.
    if (t.kind === 'cue') {
      record(t.step)
      if (!first.has(t.step)) first.set(t.step, t.t)
      if (!cues.has(t.step)) cues.set(t.step, t)
      return
    }
    // A bare finish is emitted one tick after the final pose. Include that tick only
    // when a real event occurs, such as an end listener or a late projectile hit.
    if (t.kind !== 'finish') meaningfulLength = Math.max(meaningfulLength, t.t + 1)
    if (t.kind !== 'finish' && t.kind !== 'interrupt') lastEffect = t.t
    if (t.step && !first.has(t.step)) first.set(t.step, t.t)
    if (
      t.frame < 0 ||
      (!s.steps[t.step] &&
        !t.launcher &&
        !t.buff &&
        t.step !== 'incoming' &&
        !['remove', 'expire', 'death'].includes(t.kind))
    )
      return
    events.push(t)
  })
  // Status ticks run before the motor. Resolve a result's column after the whole tick,
  // otherwise a periodic hit gets the previous pose, or the last pose forever.
  function result(t: Trace, column: number) {
    const step = s.steps[t.step]
    // Never merge an incoming strike with damage dealt back in the same frame.
    if (
      t.step === 'incoming' &&
      t.target === w.hero.id &&
      t.caster !== t.target &&
      (t.kind === 'damage' || t.kind === 'blocked')
    ) {
      results.push({
        id: '@incoming.' + t.seq,
        worldFrame: t.t,
        track: '受击预演',
        start: column,
        label: t.kind === 'damage' ? '受击 −' + t.amount : t.note,
        color: t.kind === 'damage' ? '#ff8d80' : '#5bd9b5',
        locked: true,
      })
      return
    }
    const immune = t.kind === 'blocked' && t.reason === 'control_immune'
    if (immune || (t.kind === 'signal' && step && (isExtension(step.op) || step.op === 'SpawnProjectile'))) {
      // A control rejection never changes HP. Keep its marker independent from
      // a successful hit or delayed signal at the same tick, even in a crowd.
      const key = column + ':' + t.step + ':' + t.note
      const current = markers.get(key)
      if (current) current.count++
      else if (markers.size < 1024) {
        const def = step && CATALOG[step.op]
        markers.set(key, {
          count: 1,
          item: {
            id: '@' + t.kind + '.' + t.seq,
            owner: t.step,
            worldFrame: t.t,
            label: immune
              ? '霸体免控 · ' + (step?.label || def?.name || t.step)
              : (step.label || def.name) + ' · ' + t.note.split('.').at(-1),
            track: immune ? '控制结果' : '命令信号',
            start: column,
            color: immune ? '#ffcf6a' : def.color,
            locked: true,
          },
        })
      } else basic.incomplete = true
      return
    }
    if (t.kind === 'heal' && !t.amount) return
    if (t.kind === 'damage' || t.kind === 'heal' || t.kind === 'blocked') {
      const key = column + ':' + t.t
      const rec = groups.get(key) ?? { column, sum: 0, count: 0, x: t }
      rec.count++
      rec.x = t
      rec.sum += (t.kind === 'heal' ? 1 : -1) * t.amount
      groups.set(key, rec)
    }
    if (t.kind === 'add') {
      const id = s.steps[t.step]?.buff
      if (id) {
        if (!statuses.has(id)) statuses.set(id, { first: t, start: column, targets: new Set() })
        statuses.get(id)!.targets.add(t.target)
      }
    } else if ((t.kind === 'expire' || t.kind === 'remove') && !t.stacks)
      closeStatus(t.buff ?? t.step, column, t.target)
    else if (t.kind === 'death') {
      for (const id of statuses.keys()) closeStatus(id, column, t.target)
    }
  }
  let n = 0
  const start = performance.now()
  const limit = s.duration * (changesSpeed ? 10 : 1) + 3600
  while (n < limit && w.pending) {
    const before = cast.frame
    const slowing = cast.rate < 1 && !cast.paused
    p.step()
    recordRanges(w, ranges, first)
    // The first actual flight can start after the spawn event (child shots),
    // and may end before lifetime on collision, cancellation or interruption.
    for (const b of w.inspection!.travelled) {
      const sample = flights.get(b.step.id)
      if (!sample)
        flights.set(b.step.id, {
          start: w.time,
          end: w.time,
          ...(b.action ? { shot: b.id, actions: [{ id: b.action.id, frame: 0 }] } : {}),
        })
      else if ((sample.shot === undefined || sample.shot === b.id) && w.time - sample.start === b.age - 1) {
        sample.end = w.time
        if (b.action?.frame === 0) sample.actions?.push({ id: b.action.id, frame: b.age - 1 })
      }
    }
    if (cast.active) meaningfulLength = Math.max(meaningfulLength, w.time + 1)
    else finishedAt ??= w.time
    const frame = cast.frame
    if (cast.active && frame >= 0 && frame === before)
      clock.hold(frame, w.time, slowing && !w.locked(w.hero, 'advance'))
    const column = finishedAt === undefined ? frame : s.duration + w.time - finishedAt
    // Several action frames may fire in one tick. Keep each contact on its own F.
    // Status ticks before motion and effects after the cast use the post-tick column.
    for (const { id, count, frame: at } of fired.values()) {
      const point = { column: Math.max(0, at ?? column), worldFrame: w.time, count }
      const previous = triggers.get(id)
      if (!previous) triggers.set(id, [point])
      else if (previous.length < 128 && extraPoints < 2048) {
        previous.push(point)
        extraPoints++
      } else limited.add(id)
      lastEffect = w.time
      meaningfulLength = Math.max(meaningfulLength, w.time + 1)
    }
    fired.clear()
    for (const t of events) result(t, frames[t.frame] === w.time ? t.frame : column)
    events.length = 0
    n++
    if (n % 16 === 0 && performance.now() - start > 90) return { ...basic, results: [], incomplete: true }
  }
  // Play the last authored effect to completion, without extending combat for floating labels.
  for (const e of w.effects) {
    if (!e.step || e.boundCast !== undefined || e.cue === 'sound' || e.presentation?.op === 'PlaySound')
      continue
    const end = Math.min(36000, e.t + e.ticks)
    meaningfulLength = Math.max(meaningfulLength, end)
    lastEffect = Math.max(lastEffect, end - 1)
  }
  const tail =
    finishedAt !== undefined && lastEffect >= finishedAt
      ? { worldStart: finishedAt, length: lastEffect - finishedAt + 1 }
      : undefined
  for (const k of statuses.keys()) closeStatus(k, s.duration + (tail?.length ?? 0))
  for (const { column, sum, count, x } of groups.values()) {
    const label =
      (sum > 0 ? '+' : '') + (sum === 0 ? '抵挡' : String(sum)) + (count > 1 ? ' · ' + count + '次' : '')
    results.push({
      id: '@hp.' + x.seq,
      owner: x.launcher ?? x.step,
      buff: x.reason === 'tick' || x.reason === 'full' ? x.buff : undefined,
      worldFrame: x.t,
      label,
      track: '生命变化',
      start: column,
      color: sum < 0 ? '#ffaf68' : '#5bd9b5',
      locked: true,
    })
  }
  for (const { item, count } of markers.values()) {
    if (count > 1) item.label += ' ×' + count
    results.push(item)
  }
  return { ...basic, finishedAt, tail, length: meaningfulLength, incomplete: basic.incomplete || w.pending }
}

type StatusEvent = {
  tick: number
  kind: 'add' | 'blocked' | 'tick' | 'remove' | 'expire' | 'death'
  stacks?: number
  due?: number
  damage?: number
  reason?: string
}

/** Separate dry run. Keep positions, cooldowns, health and active effects between legal casts. */
export function trialBuff(skill: Skill, drill: DrillSetup, program: Program, id: string) {
  const p = new Preview(
    skill,
    { ...runtimeDrill(drill), visuals: false, trace: false, inspectCollisions: false },
    program,
  )
  const w = p.world
  const casts = [0]
  const targets = new Map<number, StatusEvent[]>()
  let truncated = false
  const tickSignal = 'buff.' + id + '.tick'
  w.onTrace((t) => {
    const step = skill.steps[t.step]
    const history = targets.get(t.target)
    let event: StatusEvent
    if ((t.kind === 'add' || t.kind === 'blocked') && step?.op === 'AddBuff' && step.buff === id) {
      event = {
        tick: t.t,
        kind: t.kind,
        stacks: t.kind === 'add' ? t.amount : undefined,
        ...(t.reason && { reason: t.reason }),
      }
    } else if ((t.kind === 'tick' || t.kind === 'remove' || t.kind === 'expire') && t.step === id) {
      // A per-layer toxin may have several live stacks but only one due on this tick.
      event = { tick: t.t, kind: t.kind, stacks: t.stacks, ...(t.kind === 'tick' ? { due: t.amount } : {}) }
    } else if (t.kind === 'death' && history) {
      event = { tick: t.t, kind: 'death' }
    } else if (t.kind === 'damage' && ((t.reason === 'tick' && t.buff === id) || step?.on === tickSignal)) {
      const last = history?.at(-1)
      if (last?.kind === 'tick' && last.tick === t.t) last.damage = (last.damage ?? 0) + t.amount
      return
    } else return
    if (!history) targets.set(t.target, [event])
    else if (history.length < 100) history.push(event)
    else truncated = true
  })
  const start = performance.now()
  while (w.pending || casts.length < 3) {
    if (w.time >= 35999 || ((w.time + 1) % 16 === 0 && performance.now() - start > 100)) {
      truncated = true
      break
    }
    if (!w.hero.alive && !w.options.respawn) break
    if (casts.length < 3 && !w.hero.cast?.active) {
      const next = w.cast(program)
      if (next) casts.push(next.started)
    }
    p.step(casts[casts.length - 1])
  }
  return { casts, targets, truncated: truncated || w.stats.warnings > 0 }
}
