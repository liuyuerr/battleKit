import { linkProjectiles } from '../compiler'
import type { Buff, Skill, Projectile } from '../schema/model'

export type EditOp =
  { op: 'add' | 'replace' | 'test'; path: string; value: unknown } | { op: 'remove'; path: string }
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object'
const parts = (path: string) =>
  path
    .split('/')
    .slice(1)
    .map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'))
const show = (k: string) => k.replace(/~/g, '~0').replace(/\//g, '~1')
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
}
/** Small, atomic JSON Patch subset. Only JSON-compatible own fields below the document root. */
export function patchSkill(
  skill: Skill,
  patch: unknown,
  library: Record<string, Buff> = {},
  projectiles: Record<string, Projectile> = {},
): Skill {
  if (!Array.isArray(patch) || patch.length > 256) throw new Error('补丁最多 256 条操作')
  const next = structuredClone(skill)
  for (const [i, entry] of patch.entries()) {
    const error = (why: string) =>
      new Error(
        '第 ' + (i + 1) + ' 条补丁 ' + (typeof entry?.path === 'string' ? entry.path : '') + ' ' + why,
      )
    if (
      !isObj(entry) ||
      !['test', 'add', 'replace', 'remove'].includes(String(entry.op)) ||
      typeof entry.op !== 'string'
    )
      throw error('不支持的操作类型')
    const { op, path, value } = entry
    if (typeof path !== 'string' || !path.startsWith('/') || path.length > 512 || /~(?![01])/.test(path))
      throw error('路径应为以 / 开头的 JSON Pointer')
    if (op !== 'remove' && !Object.hasOwn(entry, 'value')) throw error('缺少 value')
    const keys = parts(path)
    if (keys.length > 10 || keys.some((k) => !k || ['__proto__', 'prototype', 'constructor'].includes(k)))
      throw error('无效路径')
    let node: Obj = next as unknown as Obj
    for (const k of keys.slice(0, -1)) {
      const child = node[k]
      if (!Object.hasOwn(node, k) || !isObj(child)) throw error('父级不存在')
      node = child
    }
    const key = keys.at(-1)!
    if (op !== 'add' && !Object.hasOwn(node, key)) throw error('字段不存在')
    if (Array.isArray(node)) {
      const index = key === '-' ? node.length : Number(key)
      if (!(key === '-' && op === 'add') && !/^(0|[1-9][0-9]*)$/.test(key)) throw error('无效的数组下标')
      if (index > (op === 'add' ? node.length : node.length - 1)) throw error('数组下标越界')
      if (op === 'add') {
        node.splice(index, 0, structuredClone(value))
        continue
      }
      if (op === 'remove') {
        node.splice(index, 1)
        continue
      }
    }
    if (op === 'remove') delete node[key]
    else if (op === 'test') {
      if (!same(value, node[key])) throw error('原值与预期不一致，已取消全部修改')
    } else node[key] = structuredClone(value)
  }
  linkProjectiles(next, projectiles, library)
  return next
}

/** Stable pointers for an AI or review UI. Arrays are replaced as a unit to avoid shifted indices. */
export function changes(before: unknown, after: unknown, path = ''): EditOp[] {
  if (same(before, after)) return []
  if (!isObj(before) || !isObj(after) || Array.isArray(before) || Array.isArray(after))
    return [{ op: 'replace', path, value: after }]
  const edits: EditOp[] = []
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const k of keys) {
    const child = path + '/' + show(k)
    if (!Object.hasOwn(before, k)) edits.push({ op: 'add', path: child, value: after[k] })
    else if (!Object.hasOwn(after, k)) edits.push({ op: 'remove', path: child })
    else edits.push(...changes(before[k], after[k], child))
  }
  return edits
}
