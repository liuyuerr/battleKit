import { CATALOG, commandTiming, isExtension, isId, isProjectileId } from '../../packages/schema/catalog'
import { changes } from '../../packages/ai-tools/patch'
import { OPS, type Projectile, type Field, type Op, type Skill, type Step } from '../../packages/schema/model'

// Keep the legacy reader and inspector, but always author new reactions with HitEvent.
export function editorCommands(on?: string) {
  return OPS.filter((op) => op !== 'Damage' && (!on || CATALOG[op].triggerable))
}

export function describeFields(fields: Field[], extended = false) {
  return fields
    .map((f) => {
      const range =
        (f.type === 'text' && f.options
          ? 'string，示例 ' + f.options.map(([k]) => k).join('|')
          : f.options?.map(([k]) => k).join('|')) ??
        (f.type === 'number' && (f.min !== undefined || f.max !== undefined)
          ? (f.min ?? '') + '..' + (f.max ?? '')
          : f.type)
      const extra = extended
        ? ' (' +
          [
            f.title,
            f.unit,
            f.step && '步长 ' + f.step,
            f.pattern && '格式 ' + f.pattern,
            f.default !== '' && '默认 ' + JSON.stringify(f.default),
            f.hint,
          ]
            .filter(Boolean)
            .join('，') +
          ')'
        : ''
      return f.key + (f.required ? '*' : '') + '=' + range + extra
    })
    .join(', ')
}

export function describeCommand(op: Op) {
  const v = CATALOG[op],
    custom = isExtension(op)
  return (
    op +
    ' ' +
    v.name +
    ' ' +
    commandTiming(op) +
    ' ' +
    describeFields(v.fields, custom) +
    ' → ' +
    v.signals.join('|') +
    (custom ? '。' + v.hint : '')
  )
}

export function resourceRefs(step: Step, type: 'buff' | 'projectile') {
  const group = type === 'buff' ? 'buffs' : 'projectiles'
  return CATALOG[step.op].fields.flatMap((f) => {
    if (f.type !== type) return []
    const value = step[f.key] ?? f.default
    return typeof value === 'string' && value ? [{ key: f.key, type: group, id: value } as const] : []
  })
}

/** Choose an existing resource for a required reference, adding a local definition only when needed. */
export function referenceId(s: Skill, f: Field, bank: Readonly<Record<string, Projectile>> = {}) {
  const defs = f.type === 'buff' ? s.buffs : s.projectiles
  const pattern = f.pattern && new RegExp(f.pattern, 'u')
  const preferred = String(f.default)
  if (preferred && defs && Object.hasOwn(defs, preferred)) return preferred
  const existing = Object.keys(defs ?? {}).find((id) => !pattern || pattern.test(id))
  if (existing) return existing
  const id = isId(preferred) ? preferred : f.type === 'buff' ? 'mark' : 'shot'
  if (f.type === 'buff') (s.buffs ??= {})[id] = { kind: 'mark', name: '印记', duration: 90, maxStacks: 1 }
  else if (Object.hasOwn(bank, id)) (s.projectiles ??= {})[id] = structuredClone(bank[id])
  else (s.projectiles ??= {})[id] = { name: '能量球', motion: 'line', lifetime: 70, appearance: 'orb' }
  return id
}
export function timedTarget(step: Step) {
  const field = CATALOG[step.op].fields.find((f) => f.key === 'target')
  return field && (step.target ?? field.default) === 'hit' && field.options?.some(([k]) => k === 'nearest')
    ? { target: 'nearest' as const }
    : {}
}

/** A reference edit either selects an existing local definition or clones a template once.
 * No lookups or implicit shared state at run time. */
export function bindProjectile(
  s: Skill,
  stepId: string,
  key: string,
  value: string,
  library: readonly Skill[] = [],
  prototypes: Readonly<Record<string, Projectile>> = {},
) {
  if (!isProjectileId(value))
    throw new Error('投射物 ID 需要 1～96 位资源名，可使用中英文、数字、下划线及 . - / : @ 和空格')
  const step = s.steps[stepId]
  const field = CATALOG[step.op].fields.find((f) => f.type === 'projectile' && f.key === key)
  if (!field) throw new Error('当前字段不是投射物引用')
  const prev = String(step[key] ?? field.default)
  const defs = (s.projectiles ??= {})
  let message = ''
  if (!Object.hasOwn(defs, value) && Object.hasOwn(prototypes, value)) {
    defs[value] = structuredClone(prototypes[value])
    message = '已从投射物库引用 ' + value
  } else if (!Object.hasOwn(defs, value)) {
    const donors = library.filter(
      (doc) => doc.id !== s.id && doc.projectiles && Object.hasOwn(doc.projectiles, value),
    )
    const sample = donors[0]?.projectiles?.[value]
    if (sample) {
      if (donors.some((d) => changes(d.projectiles![value], sample).length))
        throw new Error('其他技能存在同名但内容不同的定义，请先指定唯一 ID 或在资源页新建本技能的定义')
      defs[value] = structuredClone(sample)
      message = '已从「' + donors[0].name + '」复制 ' + value + ' 到本技能'
    } else {
      const base = Object.hasOwn(defs, prev) ? defs[prev] : undefined
      defs[value] = base
        ? { ...base, name: value.slice(0, 48) }
        : { name: value.slice(0, 48), motion: 'line', lifetime: 70, appearance: 'orb' }
      message = base ? '已复制当前投射物为 ' + value + '，可单独编辑' : '已新建投射物 ' + value
    }
  }
  step[key] = value
  return message
}

export function renameProjectile(s: Skill, id: string, next: string) {
  if (id === next) return
  if (!isProjectileId(next)) throw new Error('无效的投射物 ID')
  const defs = s.projectiles
  if (!defs || !Object.hasOwn(defs, id) || Object.hasOwn(defs, next))
    throw new Error('投射物不存在或新 ID 已被使用')
  defs[next] = defs[id]
  delete defs[id]
  for (const step of Object.values(s.steps)) {
    for (const ref of resourceRefs(step, 'projectile')) if (ref.id === id) step[ref.key] = next
  }
}

/** Keep references intact for an unambiguous single-writer capture. */
export function renamePoint(s: Skill, id: string, next: string) {
  if (!isId(next)) throw new Error('位置名称需用小写字母开头，可含数字和下划线')
  const current = s.steps[id]
  const old = current.slot ?? 'aim'
  if (current.op !== 'CapturePoint' || old === next) return
  const steps = Object.values(s.steps)
  if (steps.some((v) => v.op === 'CapturePoint' && (v.slot ?? 'aim') === next))
    throw new Error('位置名称已存在，请换一个名称')
  const alone = !steps.some((v) => v !== current && v.op === 'CapturePoint' && (v.slot ?? 'aim') === old)
  current.slot = next
  if (alone)
    for (const step of steps) {
      if (isExtension(step.op)) continue
      if (step.anchor === 'point' && (step.point ?? 'aim') === old) step.point = next
      if (
        ((step.endAnchor === 'point' || step.shape === 'segment') && (step.endPoint ?? 'aim') === old) ||
        (step.op === 'PlayCue' && step.endPoint === old)
      )
        step.endPoint = next
    }
}

/** Multiple writers may intentionally refresh one list. Only redirect readers of a unique writer. */
export function renameTargetList(s: Skill, id: string, next: string) {
  if (!isId(next)) throw new Error('列表名需用小写字母开头，可含小写字母、数字和下划线')
  const current = s.steps[id]
  const old = current.list ?? 'targets'
  if (current.op !== 'FindTarget' || old === next) return
  const steps = Object.values(s.steps)
  current.list = next
  if (steps.some((step) => step.op === 'FindTarget' && (step.list ?? 'targets') === old)) return
  for (const step of steps)
    if (step.op === 'TargetOperation' && (step.list ?? 'targets') === old) step.list = next
}
