import { conditionAtoms, rewriteCondition } from '../../packages/compiler/conditions'
import { projectileLibrary, buffLibrary as defaultBuffs, skills as builtins } from '../../content'
import {
  CATALOG,
  DEFAULT_SHAKE_STRENGTH,
  TRACKS,
  track,
  isExtension,
  isId,
} from '../../packages/schema/catalog'
import { referenceId, timedTarget } from './commands'
import {
  validate,
  diagnose,
  stepEnd,
  landingLauncher,
  linkProjectiles,
  validateBuffLibrary,
} from '../../packages/compiler'
import { isHitEvent, type InputKey, type Op, type Skill, type Step } from '../../packages/schema/model'
import type { TimelineItem } from './timeline'
import type { rehearse } from './rehearse'
import { decodePayload, MAX_PAYLOAD } from '../../packages/runtime/codec'
import { patchSkill, changes } from '../../packages/ai-tools/patch'
import {
  collectBuffs,
  conflicts,
  sameBuff,
  syncBuffs,
  updateBuffs,
  type BuffLibrary,
  type Library,
} from './buffs'

/** Let designers find a named mark using the generic term 烙印 as well. */
export function skillSearchName(skill: Skill) {
  const aliases = Object.values(skill.buffs ?? {})
    .filter((buff) => buff.kind === 'mark' && buff.name && skill.name.includes(buff.name))
    .map((buff) => skill.name.replace(buff.name!, '烙印'))
  return [skill.name, ...aliases].join(' ')
}

export type { Library }
export type Inspect = 'step' | 'skill' | 'resources'
export type Tab = 'timeline' | 'design' | 'logic' | 'code' | 'log' | 'video'
export type Resource = { type: 'buffs' | 'projectiles'; id: string; focus?: 'dotPower' }
export type { DrillSetup } from './training'
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export const STORE = 'battlekit.skill-library.1'
export const MAX_BYTES = MAX_PAYLOAD
export const MAX_LIBRARY = 120
export const keyLabels: Record<InputKey, string> = { attack: '技能键', charge: '技能键', dodge: 'K' }
export const display = (v: number, places = 2) => Number(v.toFixed(places)).toString()
export const asFrames = (v: number) => String(v).padStart(3, '0')
export function fresh(): Library {
  return { id: builtins[0].id, list: structuredClone(builtins), buffLibrary: structuredClone(defaultBuffs) }
}
const builtinIds = new Set(builtins.map((s) => s.id))
export const isBuiltin = (id: string) => builtinIds.has(id)

/** A copy has its own identity. Category and parent only describe the bundled gallery. */
export function customCopy(source: Skill, occupied: Skill[], edit: Skill = source): Skill {
  const copy = structuredClone(edit)
  if (copy.id === source.id) {
    const base = source.id.slice(0, 39) + '_copy'
    copy.id = unique(
      base,
      occupied.map((s) => s.id),
    )
  }
  if (copy.name === source.name) {
    const base = Array.from(source.name).slice(0, 39).join('') + ' 副本'
    copy.name = base
    let n = 2
    while (occupied.some((s) => s.name === copy.name)) copy.name = base + ' ' + n++
  }
  delete copy.category
  delete copy.variantOf
  validate(copy)
  return copy
}

export function writeSkill(book: Library, next: Skill, publish = false): Library {
  const old = book.list.find((s) => s.id === book.id)!
  if (!changes(old, next).length) return book
  if (book.list.some((s) => s !== old && s.id === next.id)) throw new Error('技能 ID 与现有技能重复')
  const fork = isBuiltin(old.id)
  if (fork && book.list.length >= MAX_LIBRARY) throw new Error('技能库已满，请先腾出空间再建立自定义副本')
  const doc = fork ? customCopy(old, book.list, next) : next
  const list = fork ? [...book.list, doc] : book.list.map((s) => (s === old ? doc : s))
  const changed = { ...book, list, id: doc.id }
  return publish
    ? updateBuffs(changed, collectBuffs([doc]))
    : { ...changed, buffLibrary: collectBuffs([doc], book.buffLibrary) }
}

/** Shared Buff values belong to the project. Structural edits (including linking or
 * renaming a reference) must never write into a bundled skill. */
export function protectExamples(before: Library, next: Library, fromInspector = false): Library {
  if (next === before) return before
  const defs = { ...next.buffLibrary }
  const list = next.list.slice()
  let id = next.id
  for (const source of before.list) {
    if (!isBuiltin(source.id)) continue
    const index = list.findIndex((s) => s.id === source.id)
    if (index < 0) throw new Error('内置示例不能删除')
    if (list[index] === source) continue
    for (const [key, def] of Object.entries(collectBuffs([source]))) defs[key] ??= def
    const original = syncBuffs(source, defs)
    const editedHere = fromInspector && source.id === next.id && changes(source, list[index]).length > 0
    if (!editedHere && !changes(original, list[index]).length) continue
    const copy = customCopy(source, list, list[index])
    list[index] = original
    list.push(copy)
    if (id === source.id) id = copy.id
  }
  if (list.length > MAX_LIBRARY) throw new Error('技能库已满，请先腾出空间')
  return { ...next, id, list, buffLibrary: defs }
}

/** Only user documents and project-wide definitions are written on explicit save. */
export function storeLibrary(
  book: Pick<Library, 'id' | 'list'> & Partial<Library>,
  templates: Skill[] = builtins,
) {
  const base = templates === builtins ? defaultBuffs : collectBuffs(templates)
  const buffLibrary = book.buffLibrary ?? { ...base, ...collectBuffs(book.list) }
  const builtinBuffIds = Object.keys(base)
  const inheritedBuffs = builtinBuffIds.filter((k) => buffLibrary[k] && sameBuff(buffLibrary[k], base[k]))
  const reserved = new Map(templates.map((s) => [s.id, s]))
  const list = book.list.filter((s) => {
    const template = reserved.get(s.id)
    if (!template) return true
    if (changes(syncBuffs(template, buffLibrary), s).length)
      throw new Error('请先为「' + s.name + '」生成自定义副本')
    return false
  })
  return JSON.stringify({
    format: 2,
    id: book.id,
    list,
    buffLibrary,
    inheritedBuffs,
    builtinBuffIds,
    shotLinks: book.shotLinks,
  })
}

export function restoreLibrary(data: string, templates: Skill[] = builtins): Library {
  const {
    format,
    id: active,
    list: stored,
    shotLinks,
    inherited,
    buffLibrary: saved = {},
    inheritedBuffs,
    builtinBuffIds,
  } = JSON.parse(data)
  if (format !== undefined && format !== 2) throw new Error('未知的技能库版本')
  if (format !== 2 || !Array.isArray(stored) || stored.length) validateLibrary(stored)
  const list: Skill[] = stored
  validateBuffLibrary(saved)
  const buffLibrary = collectBuffs(list, saved)
  const base = templates === builtins ? defaultBuffs : collectBuffs(templates)
  const required = collectBuffs(templates)
  for (const [key, def] of Object.entries(base)) {
    const untouched = Array.isArray(inheritedBuffs) && inheritedBuffs.includes(key)
    const missing =
      !buffLibrary[key] && (required[key] || !(Array.isArray(builtinBuffIds) && builtinBuffIds.includes(key)))
    if (untouched || missing) buffLibrary[key] = { ...def }
    // Keep a user's custom poison tuning. Only fill the old preset's omitted element.
    else if (
      templates === builtins &&
      key === 'poison' &&
      buffLibrary[key]?.category === 'poison' &&
      !buffLibrary[key].element
    )
      buffLibrary[key] = { ...buffLibrary[key], element: 'poison' }
  }
  // 0.8 stored the entire library. Recover actual edits under new IDs once, never
  // load a previous build's unedited demos over the bundled defaults.
  const examples = templates.map((s) => syncBuffs(structuredClone(s), buffLibrary))
  const custom: Skill[] = []
  const taken = [...examples, ...list]
  let id = active
  // Pre-0.9 books included untouched examples, even if the next build retires one.
  const retired = templates === builtins && active === 'meteor'
  for (const s of list) {
    if (
      templates === builtins &&
      s.id === 'meteor' &&
      format !== 2 &&
      Array.isArray(inherited) &&
      inherited.includes(s.id)
    )
      continue
    const source = examples.find((t) => t.id === s.id)
    if (!source) {
      custom.push(syncBuffs(s, buffLibrary))
      continue
    }
    if (format !== 2 && Array.isArray(inherited) && inherited.includes(s.id)) continue
    const old = syncBuffs(s, buffLibrary)
    if (!changes(source, old).length) continue
    const copy = customCopy(source, taken, old)
    custom.push(copy)
    taken.push(copy)
    if (id === s.id) id = copy.id
  }
  const resolved = [...examples, ...custom]
  validateLibrary(resolved)
  if (retired && !custom.some((s) => s.id === active)) id = 'meteor_rain'
  const book: Library = {
    list: resolved,
    buffLibrary,
    id: resolved.some((s) => s.id === id) ? id : resolved[0].id,
  }
  if (shotLinks !== undefined) {
    if (!shotLinks || typeof shotLinks !== 'object' || Array.isArray(shotLinks))
      throw new Error('投射物引用记录无效')
    for (const s of custom) {
      if (!Object.hasOwn(shotLinks, s.id)) continue
      const ids = shotLinks[s.id]
      if (
        !Array.isArray(ids) ||
        ids.some((k) => typeof k !== 'string' || !Object.hasOwn(s.projectiles ?? {}, k))
      )
        throw new Error('「' + s.name + '」的投射物引用记录无效')
      if (ids.length) (book.shotLinks ??= {})[s.id] = [...new Set<string>(ids)]
    }
  }
  return book
}
export function validateLibrary(list: unknown): asserts list is Skill[] {
  if (!Array.isArray(list) || !list.length || list.length > MAX_LIBRARY)
    throw new Error('请提供 1～' + MAX_LIBRARY + ' 个技能')
  const ids = new Set<string>()
  for (const s of list) {
    validate(s)
    if (ids.has(s.id)) throw new Error('技能 ID 重复 ' + s.id)
    ids.add(s.id)
  }
}
export function loadLibrary(): { library: Library; error?: string; locked?: boolean } {
  try {
    const data = localStorage.getItem(STORE)
    if (data) {
      return { library: restoreLibrary(data) }
    }
  } catch (err) {
    return {
      library: fresh(),
      locked: true,
      error: '原始草稿已保留，无法写入本地。' + issueText(err),
    }
  }
  return { library: fresh() }
}
export function unique(base: string, keys: string[]) {
  const used = new Set(keys)
  if (!used.has(base)) return base
  let i = 2
  while (used.has(base.slice(0, 43) + '_' + i)) i++
  return base.slice(0, 43) + '_' + i
}
export function pickStep(s: Skill) {
  const all = Object.entries(s.steps)
  return (
    all.find(([, e]) =>
      ['HitWindow', 'AreaQuery', 'FindTarget', 'Chain', 'SpawnProjectile'].includes(e.op),
    )?.[0] ?? all[0]?.[0]
  )
}
export function selectedStep(s: Skill) {
  const item = pickStep(s)
  return item ? [item] : []
}
export function nameOf(s: Step) {
  return s.label || CATALOG[s.op].name
}
export function summary(s: Step) {
  if (isHitEvent(s.op)) return (s.power ?? 1) + '×' + (s.flat ? ' + ' + s.flat : '')
  if (isExtension(s.op)) return s.op
  if (s.op === 'AddBuff' || s.op === 'RemoveBuff' || s.op === 'SettleBuff') return s.buff ?? s.tag
  if (s.op === 'FindTarget' || s.op === 'TargetOperation') return s.list ?? 'targets'
  if (s.op === 'SpawnProjectile') return s.projectile + ' ×' + (s.count ?? 1)
  if (s.op === 'HitWindow' || s.op === 'AreaQuery')
    return (s.shape ?? 'box') === 'box'
      ? (s.width ?? 3) + ' × ' + (s.depth ?? 2) + ' m'
      : (s.radius ?? 3) + ' m'
  if (s.op === 'PlayCue') return s.cue ?? 'slash'
  if (s.op === 'PlaySound') return s.soundId ?? 'impact'
  if (s.op === 'SceneDim') return '暗化 ' + Math.round((s.opacity ?? 0.42) * 100) + '%'
  if (s.op === 'CameraShake') return '震屏 ' + Math.round((s.strength ?? DEFAULT_SHAKE_STRENGTH) * 100) + '%'
  if (s.op === 'HitStop') return (s.ticks ?? 3) + ' 帧'
  if (s.op === 'ActionSpeed') return (s.rate ?? 1.5) + '×'
  if (s.op === 'InputWindow') return keyLabels[s.input ?? 'attack']
  if (s.op === 'Knockback') return (s.force ?? 0.6) + ' m'
  return CATALOG[s.op].name
}
const outcomes: Record<string, string> = {
  start: '开始时',
  captured: '记录成功',
  found: '找到首个目标',
  each: '逐个目标',
  rest: '其余目标',
  empty: '没有目标',
  hit: '命中时',
  end: '结束时',
  applied: '生效时',
  blocked: '被抵挡',
  block: '格挡成功',
  kill: '击倒时',
  removed: '移除后',
  settled: '结算后',
  expire: '到期时',
  accept: '输入成功',
  miss: '错过输入',
  tick: '周期触发',
  full: '满层时',
  remove: '移除时',
  incoming: '受到攻击前',
  damaged: '受到伤害',
  spawned: '生成时',
  pulse: '脉冲时',
}
function signalName(id: string) {
  return Object.hasOwn(outcomes, id) ? outcomes[id] : id
}
export function outcome(s: Skill, step: Step | undefined, key: string) {
  const mark = step?.op === 'SpawnProjectile' ? s.projectiles?.[step.projectile!]?.timeline?.[key] : undefined
  return mark ? (mark.label || key) + ' · F' + mark.start : signalName(key)
}
export function signalText(s: Skill, signal: string) {
  const parts = signal.split('.')
  const owner =
    parts.length === 3 ? s.buffs?.[parts[1]]?.name : s.steps[parts[0]] ? nameOf(s.steps[parts[0]]) : '战斗'
  return owner + ' · ' + outcome(s, parts.length === 2 ? s.steps[parts[0]] : undefined, parts.at(-1)!)
}
type Rehearsal = ReturnType<typeof rehearse>
// Dedicated editor rows make short hit feedback visible together without changing the command catalog.
export const feedbackRows: Partial<Record<Op, string>> = {
  ActionSpeed: '变速',
  HitStop: '顿帧',
  CameraShake: '震屏',
  SceneDim: '暗化',
}
const trackOrder = [TRACKS[0], ...Object.values(feedbackRows), ...TRACKS.slice(1)]

function feedbackLabel(a: Step, ticks: number | undefined) {
  switch (a.op) {
    case 'ActionSpeed':
      return ' · ' + (a.rate ?? 1.5) + '×'
    case 'HitStop':
      return ' · ' + ticks + ' 帧'
    case 'CameraShake':
      return ' · ' + Math.round((a.strength ?? DEFAULT_SHAKE_STRENGTH) * 100) + '% · ' + ticks + ' 帧'
    case 'SceneDim':
      return ' · ' + Math.round((a.opacity ?? 0.42) * 100) + '% · ' + ticks + ' 帧'
    default:
      return ''
  }
}

function effectLength(a: Step) {
  if (!feedbackRows[a.op] && a.op !== 'PlayCue') return
  const field = CATALOG[a.op].fields.find((f) => f.key === 'ticks')
  return a.ticks ?? (typeof field?.default === 'number' ? field.default : undefined)
}

/** Inactive branches stay near their nearest known source. A guide is never a scheduled tick. */
function sourceColumn(skill: Skill, signal: string, run?: Rehearsal) {
  const seen = new Set<string>()
  while (!seen.has(signal)) {
    seen.add(signal)
    const [owner, event, status] = signal.split('.')
    let id = owner
    if (status && owner === 'buff') {
      const sources = Object.keys(skill.steps).filter(
        (k) => skill.steps[k].op === 'AddBuff' && skill.steps[k].buff === event,
      )
      if (sources.length !== 1) return
      id = sources[0]
    }
    const step = skill.steps[id]
    if (!step) return
    const first = run?.triggers.get(id)?.[0]
    if (first) return first.column
    if (step.start !== undefined) return step.start
    if (!step.on) return
    signal = step.on
  }
}

export function timeline(s: Skill, run?: Rehearsal): TimelineItem[] {
  const last = s.duration + (run?.tail?.length ?? 0) - 1
  const items = Object.entries(s.steps).map(([id, a]): TimelineItem => {
    const ticks = effectLength(a)
    const item: TimelineItem = {
      id,
      op: a.op,
      commandName: CATALOG[a.op].name,
      ticks,
      label: nameOf(a) + feedbackLabel(a, ticks) + ((a.repeat ?? 1) > 1 ? ' ×' + a.repeat : ''),
      track: feedbackRows[a.op] ?? track(a.op, a.cue),
      start: a.start ?? 0,
      endExclusive: a.endExclusive,
      color: CATALOG[a.op].color,
      disabled: a.disabled,
      kind: a.endExclusive !== undefined ? 'region' : 'cue',
    }
    if (a.on) {
      const points = run?.triggers.get(id)?.filter((p) => p.column <= last) ?? []
      const position = points[0]?.column ?? sourceColumn(s, a.on, run)
      item.start = Math.min(position ?? 0, last)
      item.worldFrame = points[0]?.worldFrame
      item.link = {
        signal: a.on,
        source: signalText(s, a.on),
        points,
        incomplete: !run || run.incomplete || run.limited.has(id),
        unanchored: position === undefined || position > last,
      }
    }
    return item
  })
  return items.sort((a, b) => trackOrder.indexOf(a.track) - trackOrder.indexOf(b.track) || a.start - b.start)
}
export function clean<T>(data: T): T {
  return JSON.parse(JSON.stringify(data))
}
export function cloneDocument(src: Skill, mutate: (d: Skill) => void): Skill {
  const draft = structuredClone(src)
  mutate(draft)
  const result = clean(draft)
  validate(result)
  return result
}
export function rename(s: Skill, old: string, key: string) {
  if (old === key) return
  if (!s.steps[old] || key in s.steps) throw new Error('事件 ID 已存在')
  s.steps = Object.fromEntries(Object.entries(s.steps).map(([k, a]) => [k === old ? key : k, a]))
  for (const a of Object.values(s.steps)) redirect(a, { [old]: key })
}
function redirect(a: Step, names: Record<string, string>) {
  if (a.op === 'EndProjectile' && a.launcher && Object.hasOwn(names, a.launcher))
    a.launcher = names[a.launcher]
  for (const key of ['object', 'endObject'] as const) {
    const ref = a[key]
    if (ref?.startsWith('shot:') && Object.hasOwn(names, ref.slice(5))) a[key] = 'shot:' + names[ref.slice(5)]
  }
  function signal(value: string) {
    const parts = value.split('.')
    return parts.length === 2 && Object.hasOwn(names, parts[0]) ? names[parts[0]] + '.' + parts[1] : value
  }
  if (a.on) a.on = signal(a.on)
  if (a.when) a.when = rewriteCondition(a.when, (c) => (c.kind === 'signal' ? signal(c.name) : undefined))
}
export function dependencies(s: Skill, ids: string[]) {
  const remove = new Set(ids)
  const writers = new Map<string, string[]>()
  const sources = Object.entries(s.steps).map(([id, a]) => {
    if (a.op === 'SetVariable' && a.variable) {
      const ids = writers.get(a.variable) ?? []
      ids.push(id)
      writers.set(a.variable, ids)
    }
    const atoms = conditionAtoms(a.when)
    const counters = atoms.filter((c) => c.kind === 'var').map((c) => c.name)
    const signals = atoms.filter((c) => c.kind === 'signal').map((c) => c.name)
    if (a.on) signals.push(a.on)
    const owners = signals.filter((v) => v.split('.').length === 2).map((v) => v.split('.')[0])
    const launcher = a.op === 'EndProjectile' ? a.launcher : landingLauncher(a)
    if (launcher) owners.push(launcher)
    return { id, owners, counters }
  })
  for (;;) {
    const n = remove.size
    for (const { id, owners, counters } of sources) {
      // Multiple steps may supply the same counter. Removing one does not orphan its readers.
      if (
        owners.some((owner) => remove.has(owner)) ||
        counters.some((name) => writers.get(name)?.every((writer) => remove.has(writer)))
      )
        remove.add(id)
    }
    if (n === remove.size) break
  }
  return [...remove]
}
export function makeStep(s: Skill, op: Op, start: number, on?: string, prototypes = projectileLibrary) {
  const name = op.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase()).slice(1, 49)
  const id = unique(isId(name) ? name : 'event_' + name, Object.keys(s.steps)),
    d = CATALOG[op]
  const a: Step = { op }
  if (d.triggerable && on) a.on = on
  else {
    a.start = clamp(Math.round(start), 0, s.duration - 1)
    if (d.span) a.endExclusive = Math.min(s.duration, a.start + d.span)
  }
  const custom = isExtension(op)
  for (const field of d.fields) {
    if (field.type === 'buff' || field.type === 'projectile') {
      if (field.required || field.default) a[field.key] = referenceId(s, field, prototypes)
    } else if (custom && (field.required || field.default !== '')) {
      a[field.key] = field.default === '' ? field.key.toLowerCase() : field.default
    }
  }
  if (!a.on) Object.assign(a, timedTarget(a))
  else if (
    s.steps[a.on.split('.')[0]]?.op === 'SpawnProjectile' &&
    !a.on.endsWith('.start') &&
    d.fields.some((f) => f.key === 'anchor' && f.options?.some(([value]) => value === 'hit'))
  )
    a.anchor = 'hit'
  if (op === 'FindTarget' || op === 'TargetOperation') {
    const writers = Object.values(s.steps).filter((step) => step.op === 'FindTarget' && !step.disabled)
    const names = writers.map((step) => step.list ?? 'targets')
    if (op === 'FindTarget') {
      a.list = unique('targets', names)
      a.shape = 'circle'
      a.radius = 6
      a.maxTargets = 3
    } else {
      const source = on ? s.steps[on.split('.')[0]] : undefined
      const latest = writers
        .filter((w) => w.start !== undefined && w.start <= start)
        .sort((a, b) => b.start! - a.start!)[0]
      a.list = (source?.op === 'FindTarget' ? source : (latest ?? writers[0]))?.list ?? 'targets'
    }
  }
  if (op === 'EndProjectile') {
    const source = on?.split('.')[0]
    const shots = Object.entries(s.steps).filter(
      ([, step]) => step.op === 'SpawnProjectile' && !step.disabled,
    )
    a.launcher =
      source && s.steps[source]?.op === 'SpawnProjectile'
        ? source
        : (shots
            .filter(([, step]) => step.start !== undefined && step.start <= start)
            .sort((a, b) => b[1].start! - a[1].start!)[0]?.[0] ??
          shots[0]?.[0] ??
          'spawn_projectile')
  }
  if (op === 'SetVariable') a.variable = 'combo'
  if (op === 'SettleBuff') {
    const dot = Object.entries(s.buffs ?? {}).find(([, v]) => v.dotPower || v.dotFlat)
    if (dot) a.buff = dot[0]
    else a.tag = 'dot'
  }
  if (op === 'EmitSignal') a.signal = 'phase_change'
  s.steps[id] = a
  return id
}
export function resize(s: Skill, len: number) {
  if (!Number.isInteger(len) || len < 1 || len > 1800) throw new Error('总长度需要在 1 到 1800 帧之间')
  s.duration = len
  if (s.demo?.frame !== undefined) s.demo.frame = Math.min(len - 1, s.demo.frame)
}
export function stepSpan(s: Step) {
  return stepEnd(s) + ((s.repeat ?? 1) - 1) * (s.every ?? 1)
}
export function pasteSteps(s: Skill, entries: Record<string, Step>, frame: number) {
  const timed = Object.values(entries).filter((a) => a.start !== undefined)
  const min = Math.min(...timed.map((a) => a.start!)),
    max = Math.max(...timed.map(stepSpan))
  const offset = timed.length ? clamp(frame - min, -min, 1800 - max) : 0
  if (max + offset > s.duration) resize(s, max + offset)
  const ids = Object.keys(s.steps),
    map: Record<string, string> = {}
  for (const id of Object.keys(entries)) {
    const newId = unique(id, ids)
    map[id] = newId
    ids.push(newId)
  }
  for (const [id, src] of Object.entries(entries)) {
    const a = structuredClone(src)
    if (a.start !== undefined) a.start += offset
    if (a.endExclusive !== undefined) a.endExclusive += offset
    redirect(a, map)
    s.steps[map[id]] = a
  }
  return Object.values(map)
}
export function issueText(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.split('\n').slice(0, 2).join(' · ').slice(0, 220)
}
export function validateJson(
  text: string,
  source?: Skill,
  library: BuffLibrary = defaultBuffs,
  prototypes = projectileLibrary,
) {
  let data: unknown
  try {
    data = JSON.parse(text)
    if (Array.isArray(data) && source) data = patchSkill(source, data, library, prototypes)
    if (data && typeof data === 'object' && (Object.hasOwn(data, 'buffRefs') || Object.hasOwn(data, 'steps')))
      data = linkProjectiles(data, prototypes, library)
  } catch (e) {
    return { errors: [issueText(e)], warnings: [] }
  }
  const issues = diagnose(data)
  const show = (type: 'warning' | 'error') =>
    issues.filter((i) => i.level === type).map((i) => i.path + ' ' + i.message)
  const errors = show('error')
  return { data: errors.length ? undefined : (data as Skill), errors, warnings: show('warning') }
}
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 12000)
}
export function jsonFile(name: string, value: unknown, pretty = true) {
  download(
    name,
    new Blob([JSON.stringify(value, null, pretty ? 2 : 0) + '\n'], {
      type: 'application/json;charset=UTF-8',
    }),
  )
}
function resolveImport(value: unknown, library: BuffLibrary, prototypes: typeof projectileLibrary) {
  const skill = linkProjectiles(value, prototypes, library)
  // A raw author file can reference a registry. Embedded exports stay private even if identical.
  const embedded = (value as Skill).projectiles ?? {}
  const links = Object.keys(skill.projectiles ?? {}).filter(
    (k) => !Object.hasOwn(embedded, k) && !Object.hasOwn(projectileLibrary, k),
  )
  return { skill, links }
}

/** New always adds a single independent skill, even when the pasted ID is already in use. */
export function prepareSkillImport(
  text: string,
  { list, buffLibrary }: Pick<Library, 'list' | 'buffLibrary'>,
  prototypes = projectileLibrary,
) {
  if (text.length > MAX_BYTES || new TextEncoder().encode(text).byteLength > MAX_BYTES)
    throw new Error('技能 JSON 不应超过 2 MiB')
  const raw = text.trim()
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\n```$/i.exec(raw)
  let value: unknown
  try {
    value = JSON.parse(fenced?.[1] ?? raw)
  } catch (err) {
    throw new Error('JSON 格式错误。' + issueText(err))
  }
  if (Array.isArray(value)) {
    if (value[0]?.op && typeof value[0].path === 'string')
      throw new Error('这是修改补丁，请在原技能的「JSON」面板应用。新建需要完整技能。')
    if (value.length !== 1) throw new Error('每次新建一个技能。批量文件请使用顶部「导入」。')
    value = value[0]
  }
  if (list.length >= MAX_LIBRARY) throw new Error('技能库已满，请先腾出空间再导入')
  const { skill, links } = resolveImport(value, buffLibrary, prototypes)
  const existing = list.find((s) => s.id === skill.id)
  const added = existing ? customCopy(existing, list, skill) : skill
  const defs = collectBuffs([added])
  const shared = conflicts(buffLibrary, defs)
  // Match addDoc: preview the local public definitions without changing other skills.
  const next = shared.length ? syncBuffs(added, { ...defs, ...buffLibrary }) : added
  return { skill: next, links, copy: !!existing, shared }
}

export async function readSkillFile(
  file: File,
  library: BuffLibrary = defaultBuffs,
  prototypes = projectileLibrary,
  external?: Map<Skill, string[]>,
) {
  if (file.size > MAX_BYTES) throw new Error('单个文件不应超过 2 MiB')
  const value = await decodePayload(await file.arrayBuffer())
  const list = (Array.isArray(value) ? value : [value]).map((s) => {
    const { skill, links } = resolveImport(s, library, prototypes)
    if (links.length) external?.set(skill, links)
    return skill
  })
  validateLibrary(list)
  return list as Skill[]
}
