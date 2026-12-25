import { conditionAtoms, parseCondition } from './conditions'
import type { Skill, Step } from '../schema/model'
import { validate } from './validate'

export function stagesOf(s: Skill) {
  const parts = Object.entries(s.steps)
    .filter(([, x]) => x.op === 'BeginStage' && !x.disabled)
    .sort((a, b) => a[1].start! - b[1].start!)
  return parts.map(([id, step], i) => ({
    id,
    label: step.label || id,
    start: step.start!,
    end: parts[i + 1]?.[1].start ?? s.duration,
  }))
}

/** Extract a self-contained segment. Reject crossed spans and invalid references. */
export function extractStage(source: Skill, id: string): Skill {
  validate(source)
  const part = stagesOf(source).find((p) => p.id === id)
  if (!part) throw new Error('未找到连段入口 ' + id)
  const s = structuredClone(source)
  const { start, end } = part
  const steps: Record<string, Step> = {}
  for (const [key, step] of Object.entries(s.steps)) {
    if (step.start === undefined) continue
    const finish = step.endExclusive ?? step.start + 1 + ((step.repeat ?? 1) - 1) * (step.every ?? 1)
    if (step.start >= end || finish <= start) continue
    if (step.start < start || finish > end) throw new Error('事件 ' + key + ' 跨段，请先拆开再提取')
    if (key === id) delete step.when
    step.start -= start
    if (step.endExclusive !== undefined) step.endExclusive -= start
    steps[key] = step
  }
  // Include reactions reachable from this segment regardless of declaration order.
  for (let changed = true; changed;) {
    changed = false
    for (const [key, step] of Object.entries(s.steps)) {
      if (!step.on || Object.hasOwn(steps, key)) continue
      const [owner, buff] = step.on.split('.')
      if (
        Object.hasOwn(steps, owner) ||
        owner === 'combat' ||
        (owner === 'buff' && Object.values(steps).some((t) => t.buff === buff))
      ) {
        steps[key] = step
        changed = true
      }
    }
  }
  // A standalone strike has no next stage to reserve. Remove only a pure
  // continuation lock. Keep windows that drive damage, buffs or any other effect.
  const refers = (s: Step, id: string) =>
    s.on?.startsWith(id + '.') ||
    conditionAtoms(s.when).some((c) => c.kind === 'signal' && c.name.startsWith(id + '.'))
  const onlyNegates = (when: string | undefined, signal: string) => {
    const c = when && parseCondition(when)
    return c && c.kind === 'signal' && c.name === signal && c.negated
  }
  for (const [key, step] of Object.entries(steps)) {
    if (step.op !== 'InputWindow') continue
    const signal = key + '.accept'
    if (
      !Object.values(source.steps).some(
        (x) =>
          x.op === 'BeginStage' &&
          !x.disabled &&
          x.start! >= end &&
          conditionAtoms(x.when).some((c) => c.kind === 'signal' && c.name === signal),
      )
    )
      continue
    const uses = Object.entries(steps).filter(([, x]) => refers(x, key))
    if (
      !uses.every(
        ([id, x]) =>
          x.op === 'AddCancelPoint' &&
          ((x.on === signal && !x.when && x.allowMove === false) ||
            (!x.on && x.allowMove !== false && onlyNegates(x.when, signal))) &&
          !Object.values(steps).some((y) => refers(y, id)),
      )
    )
      continue
    for (const [id, x] of uses) {
      if (x.on) delete steps[id]
      else delete x.when
    }
  }
  for (const [key, step] of Object.entries(steps)) {
    if (step.op === 'Transition' && step.to !== undefined && step.to >= 0) {
      if (step.to < start || step.to >= end) throw new Error('跳转 ' + key + ' 跨段，不能直接提取')
      step.to -= start
    }
    if (step.op === 'InputWindow' && !Object.values(steps).some((next) => refers(next, key)))
      delete steps[key]
  }
  const first = Object.values(steps).find((step) => step.op === 'HitWindow' || step.op === 'AreaQuery')
  s.id = source.id.slice(0, 23) + '_' + id.slice(0, 24)
  s.name = Array.from(source.name + ' · ' + part.label)
    .slice(0, 48)
    .join('')
  s.steps = steps
  s.duration = end - start
  s.category = '我的技能'
  delete s.variantOf
  s.description = '从「' + source.name + '」提取' + part.label + '，可单独施放。'
  s.design = '原动作 F' + start + '～' + (end - 1) + '。独立技能从 F0 开始，可自定义前摇和收招。'
  s.demo = { frame: first?.start ?? 0 }
  if (source.demo?.distance !== undefined) s.demo.distance = source.demo.distance
  if (source.demo?.targets !== undefined) s.demo.targets = source.demo.targets
  validate(s)
  return s
}
