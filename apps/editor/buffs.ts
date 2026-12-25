import { conditionAtoms, rewriteCondition, usesBuff } from '../../packages/compiler/conditions'
import { isPublic, linkBuffs, validate, validateBuffLibrary } from '../../packages/compiler'
import { BUFF_FIELDS } from '../../packages/schema/catalog'
import type { Buff, Skill, Step, JsonPrimitive } from '../../packages/schema/model'
import { resourceRefs } from './commands'

export type BuffLibrary = Record<string, Buff>
export type Library = {
  list: Skill[]
  id: string
  buffLibrary: BuffLibrary
  shotLinks?: Record<string, string[]>
}
export const publicFields = BUFF_FIELDS.map((f) =>
  f.key === 'scope' ? { ...f, options: f.options?.filter(([k]) => k !== 'skill') } : f,
)
export const privateFields = BUFF_FIELDS.filter((f) => f.key !== 'scope')

export function linked(skill: Skill, id: string) {
  const def = skill.buffs?.[id]
  return !!def && isPublic(def)
}

// Buff definitions are flat. JSON object key order isn't part of a definition's identity.
export function sameBuff(a: Buff, b: Buff) {
  const keys = Object.keys(a) as (keyof Buff)[]
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

export function conflicts(current: BuffLibrary, incoming: BuffLibrary) {
  return Object.keys(incoming).filter(
    (id) => Object.hasOwn(current, id) && !sameBuff(current[id], incoming[id]),
  )
}

/** Called on already validated skills. Never silently prefer one copy of a disputed shared definition. */
export function collectBuffs(list: Skill[], seed: BuffLibrary = {}): BuffLibrary {
  const shared = { ...seed }
  for (const skill of list) {
    for (const [id, def] of Object.entries(skill.buffs ?? {})) {
      if (!isPublic(def)) continue
      if (Object.hasOwn(shared, id) && !sameBuff(shared[id], def)) {
        throw new Error('「' + skill.name + '」的公共 Buff ' + id + ' 与已有定义冲突。请先核对公共 Buff 库。')
      }
      shared[id] = def
    }
  }
  return shared
}

export function syncBuffs(skill: Skill, defs: BuffLibrary) {
  let changed = false
  const buffs = { ...skill.buffs }
  for (const [key, value] of Object.entries(buffs)) {
    if (!isPublic(value)) continue
    if (!Object.hasOwn(defs, key)) throw new Error('缺少公共 Buff ' + key)
    if (!sameBuff(defs[key], value)) {
      buffs[key] = { ...defs[key] }
      changed = true
    }
  }
  if (!changed) return skill
  const next = { ...skill, buffs }
  validate(next)
  return next
}

/** A library update and every linked skill are one undoable transaction. */
export function updateBuffs(book: Library, updates: BuffLibrary): Library {
  validateBuffLibrary(updates)
  const buffLibrary = { ...book.buffLibrary, ...updates }
  return { ...book, buffLibrary, list: book.list.map((s) => syncBuffs(s, buffLibrary)) }
}

export function editBuff(book: Library, id: string, field: string, value: JsonPrimitive | undefined) {
  const def = { ...book.buffLibrary[id], [field]: value }
  if (value === undefined) delete def[field as keyof Buff]
  return updateBuffs(book, { [id]: def })
}

export function references(s: Skill, id: string) {
  const signal = 'buff.' + id + '.'
  return Object.entries(s.steps).filter(
    ([, step]) =>
      resourceRefs(step, 'buff').some((ref) => ref.id === id) ||
      step.on?.startsWith(signal) ||
      conditionAtoms(step.when).some((c) => usesBuff(c, id)),
  )
}

export function setReference(book: Library, skillId: string, id: string, add: boolean): Library {
  if (!Object.hasOwn(book.buffLibrary, id)) throw new Error('公共 Buff 不存在')
  const list = book.list.map((skill) => {
    if (skill.id !== skillId || linked(skill, id) === add) return skill
    if (add) {
      if (skill.buffs?.[id]) throw new Error('此技能已有同名私有 Buff，请先改名')
      return linkBuffs({ ...skill, buffRefs: [id] }, book.buffLibrary)
    }
    const used = references(skill, id)
    if (used.length) throw new Error('请先处理引用 ' + id + ' 的事件 ' + used.map(([key]) => key).join('、'))
    const copy = { ...skill, buffs: { ...skill.buffs } }
    delete copy.buffs[id]
    validate(copy)
    return copy
  })
  return { ...book, list }
}

export function deleteBuff(book: Library, id: string) {
  if (book.list.some((s) => linked(s, id))) throw new Error('请先解除所有技能的引用')
  const buffLibrary = { ...book.buffLibrary }
  delete buffLibrary[id]
  return { ...book, buffLibrary }
}

function redirect(step: Step, id: string, next: string) {
  for (const ref of resourceRefs(step, 'buff')) if (ref.id === id) step[ref.key] = next
  const prefix = 'buff.' + id + '.'
  const rename = (name: string) => 'buff.' + next + '.' + name.slice(prefix.length)
  if (step.on?.startsWith(prefix)) step.on = rename(step.on)
  if (step.when)
    step.when = rewriteCondition(step.when, (c) =>
      usesBuff(c, id) ? (c.kind === 'signal' ? rename(c.name) : next) : undefined,
    )
}

export function renameBuff(book: Library, id: string, next: string): Library {
  if (next === id) return book
  if (Object.hasOwn(book.buffLibrary, next)) throw new Error('公共 Buff ID 已存在')
  const def = book.buffLibrary[id]
  validateBuffLibrary({ [next]: def })
  const buffLibrary = { ...book.buffLibrary, [next]: def }
  delete buffLibrary[id]
  const list = book.list.map((s) => {
    if (!linked(s, id)) return s
    if (s.buffs?.[next]) throw new Error('「' + s.name + '」中已有同名私有 Buff')
    const clone = structuredClone(s)
    clone.buffs![next] = clone.buffs![id]
    delete clone.buffs![id]
    for (const step of Object.values(clone.steps)) redirect(step, id, next)
    validate(clone)
    return clone
  })
  return { ...book, list, buffLibrary }
}
