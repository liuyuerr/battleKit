import { isId, PROJECTILE_CATALOG } from '../../packages/schema/catalog'
import {
  PROJECTILE_EXITS,
  type Projectile,
  type ProjectileAction,
  type ProjectileStep,
  type ProjectileOp,
} from '../../packages/schema/model'
import { clean, unique } from './doc'
import type { TimelineItem } from './timeline'

export const exits = { onHit: '命中时', onArrive: '抵达时', onLost: '失锁时', next: '到期时' } as const
export const events = { hit: '命中', arrive: '抵达', lost: '失锁', end: '到期' } as const
const modeNames = { line: '直飞', hover: '悬停', track: '追踪', return: '返回施法者' }
export function caption(s: ProjectileStep) {
  if (s.label) return s.label
  if (s.op === 'MoveProjectile') return modeNames[s.mode!] ?? '飞行'
  if (s.op === 'PlayCue') return s.cue ?? '特效'
  if (s.op === 'EmitSignal') return s.signal ?? '信号'
  return PROJECTILE_CATALOG[s.op].name
}
// This timeline uses the projectile's own frame, never a world or caster tick.
export function clips(
  a: ProjectileAction,
  samples?: readonly { action?: { frame: number; event?: string } }[],
) {
  return Object.entries(a.steps).map(([id, s]): TimelineItem => {
    const d = PROJECTILE_CATALOG[s.op]
    const item: TimelineItem = {
      id,
      op: s.op,
      commandName: d.name,
      track: d.track,
      start: s.start ?? 0,
      endExclusive: s.endExclusive,
      label: caption(s),
      disabled: s.disabled,
      color: d.color,
      kind: d.span ? 'region' : 'event',
    }
    if (s.on) {
      const source = samples?.find(({ action }) => action?.event === s.on)?.action
      item.start = source?.frame ?? (s.on === 'end' ? a.duration - 1 : 0)
      item.link = {
        signal: s.on,
        source: events[s.on],
        points: !s.disabled && source ? [{ column: source.frame, worldFrame: source.frame, count: 1 }] : [],
        incomplete: samples === undefined,
        unanchored: !source && s.on !== 'end',
        local: true,
      }
    }
    return item
  })
}
export function changeMotion(p: Projectile, motion: Projectile['motion']): Partial<Projectile> | undefined {
  if (p.motion === motion) return {}
  if (p.actions && !window.confirm('切换飞行模式会移除当前的独立动作和跳转，继续吗？')) return
  if (motion === 'actions') {
    const duration = Math.min(p.lifetime, 30)
    return {
      motion,
      startAction: 'launch',
      actions: {
        launch: {
          name: '飞出',
          duration,
          steps: {
            fly: {
              op: 'MoveProjectile',
              mode: 'line',
              speed: p.speed ?? 9,
              start: 0,
              endExclusive: duration,
            },
          },
        },
      },
    }
  }
  return { motion, startAction: undefined, actions: undefined }
}
export function renameAction(p: Projectile, from: string, to: string) {
  if (!isId(to) || Object.hasOwn(p.actions!, to)) throw new Error('动作 ID 需以小写字母开头且不能重复')
  const out = Object.fromEntries(
    Object.entries(p.actions!).map(([id, a]) => {
      const act = { ...a }
      for (const key of PROJECTILE_EXITS) if (act[key] === from) act[key] = to
      return [id === from ? to : id, act]
    }),
  )
  return { actions: out, startAction: p.startAction === from ? to : p.startAction }
}
export function removeAction(p: Projectile, id: string) {
  const actions = structuredClone(p.actions!)
  delete actions[id]
  const fallback = Object.keys(actions)[0]
  if (!fallback) throw new Error('请至少保留一个动作')
  for (const a of Object.values(actions)) for (const key of PROJECTILE_EXITS) if (a[key] === id) delete a[key]
  return { actions, startAction: id === p.startAction ? fallback : p.startAction }
}
export function resizeAction(a: ProjectileAction, duration: number) {
  const steps = { ...a.steps }
  for (const [id, s] of Object.entries(steps)) {
    if (s.start === undefined) continue
    if (
      s.start >= duration ||
      (s.endExclusive !== undefined && s.endExclusive > duration && s.endExclusive !== a.duration)
    )
      throw new Error('请先移动超出新时长的命令 · ' + caption(s))
    if (s.endExclusive === a.duration) steps[id] = { ...s, endExclusive: duration }
  }
  return { ...a, steps, duration }
}
export function newCommand(op: ProjectileOp, start: number, duration: number): ProjectileStep {
  switch (op) {
    case 'MoveProjectile':
      return { op, start, endExclusive: duration, mode: 'line', speed: 10 }
    case 'FindTarget':
      return { op, start, range: 8, sort: 'nearest', reacquire: true }
    case 'HitEvent':
      return { op, on: 'hit', power: 1 }
    case 'EmitSignal':
      return { op, start, signal: 'pulse_step' }
    case 'PlayCue':
      return { op, start, cue: 'spark', ticks: 14 }
  }
}

export function insertCommands(a: ProjectileAction, cmds: ProjectileStep[], at: number) {
  const first = Math.min(...cmds.map((v) => v.start ?? Infinity))
  const ids: string[] = [],
    steps = { ...a.steps }
  for (const row of cmds) {
    const s = clean(row)
    if (s.start !== undefined) {
      const offset = at - first
      s.start += offset
      if (s.endExclusive !== undefined) s.endExclusive += offset
      if ((s.endExclusive ?? s.start + 1) > a.duration)
        throw new Error('剩余帧不足，请向前移动播放头或延长动作')
    }
    const id = unique(s.op.toLowerCase(), Object.keys(steps))
    ids.push(id)
    steps[id] = s
  }
  return { steps, ids }
}
