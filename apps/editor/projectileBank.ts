import { projectileLibrary, skills } from '../../content'
import { validate, validateProjectileLibrary } from '../../packages/compiler'
import { changes } from '../../packages/ai-tools/patch'
import type { Projectile } from '../../packages/schema/model'
import type { Library } from './buffs'

export type Shelf = Record<string, Projectile>
export const SHELF_KEY = 'battlekit.projectile-library.1'
export const SHELF_BYTES = 2 * 1024 * 1024
const reservedSkills = new Set(skills.map((s) => s.id))
type Store = Pick<Storage, 'getItem' | 'setItem'>

export function validateShelf(data: unknown, allowBuiltins = false): asserts data is Shelf {
  if (data && typeof data === 'object' && Object.keys(data).length > 512)
    throw new Error('独立投射物最多保存 512 项')
  validateProjectileLibrary(data)
  if (!allowBuiltins)
    for (const id of Object.keys(data)) {
      if (Object.hasOwn(projectileLibrary, id)) throw new Error('内置投射物不能覆盖，请更换 ID · ' + id)
    }
  if (new TextEncoder().encode(JSON.stringify(data)).length > SHELF_BYTES)
    throw new Error('投射物库总计不能超过 2 MiB')
}

export function parseProjectileFile(value: unknown): Shelf {
  const data =
    value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    'definition' in value
      ? { [value.id]: value.definition }
      : value
  validateShelf(data, true)
  if (!Object.keys(data).length) throw new Error('没有可导入的投射物')
  return data
}

export function getShelf(storage: Pick<Store, 'getItem'> = localStorage) {
  const raw = storage.getItem(SHELF_KEY)
  const data: unknown = raw === null ? {} : JSON.parse(raw)
  validateShelf(data)
  return { raw, data }
}

export function storeShelf(data: Shelf, prev: string | null, storage: Store = localStorage) {
  validateShelf(data)
  if (storage.getItem(SHELF_KEY) !== prev) throw new Error('另一个窗口已更新投射物库，请刷新后再编辑')
  const raw = JSON.stringify(data)
  storage.setItem(SHELF_KEY, raw)
  return raw
}

// The editor stores links separately. Exported v1 skills always include portable snapshots.
export function updatedLinks(before: Library, next: Library, bank: Shelf, requested?: string): Library {
  if (before === next && !requested) return next
  const source = before.list.find((s) => s.id === before.id)
  const target = next.list.find((s) => s.id === next.id)
  if (!target || reservedSkills.has(target.id)) return next
  const prev = before.shotLinks?.[before.id] ?? []
  const ids = Object.keys(target.projectiles ?? {}).filter(
    (id) =>
      (prev.includes(id) || id === requested || !Object.hasOwn(source?.projectiles ?? {}, id)) &&
      Object.hasOwn(bank, id) &&
      !changes(target.projectiles![id], bank[id]).length,
  )
  const links = { ...next.shotLinks }
  if (before.id !== next.id && !reservedSkills.has(before.id)) delete links[before.id]
  if (ids.length) links[next.id] = ids
  else delete links[next.id]
  return { ...next, shotLinks: Object.keys(links).length ? links : undefined }
}

// Validate *all* dependents before committing an edit, including marker listeners.
export function refreshLinks(book: Library, bank: Shelf): Library {
  const links = book.shotLinks
  if (!links) return book
  let changed = false
  const list = book.list.map((s) => {
    if (reservedSkills.has(s.id) || !links[s.id]?.length || !s.projectiles) return s
    const projectiles = { ...s.projectiles }
    let touched = false
    for (const id of links[s.id]) {
      if (
        !Object.hasOwn(bank, id) ||
        !Object.hasOwn(projectiles, id) ||
        !changes(projectiles[id], bank[id]).length
      )
        continue
      projectiles[id] = structuredClone(bank[id])
      touched = true
    }
    if (!touched) return s
    const result = { ...s, projectiles }
    try {
      validate(result)
    } catch (error) {
      throw new Error('「' + s.name + '」仍依赖原定义 · ' + (error as Error).message)
    }
    changed = true
    return result
  })
  return changed ? { ...book, list } : book
}
