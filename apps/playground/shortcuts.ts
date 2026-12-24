import defaults from './loadout.json'

export type Control = keyof typeof defaults.controls
export type Binding = number | Control
export type Layout = {
  ids: string[]
  keys: string[]
  controls: Record<Control, string>
  links: Record<string, string>
  demo: string
}
type Entries = readonly { program: { id: string } }[]
export const controlNames: Record<Control, string> = {
  counter: '反击',
  dodge: '闪避',
  combo: '连招演示',
  incoming: '模拟受击',
  cycleEnemies: '切换敌方 AI',
  boxes: '判定区域',
}
export const controlsList = Object.keys(controlNames) as Control[]
export const movement: Readonly<Record<string, number>> = {
  KeyW: 0,
  ArrowUp: 0,
  KeyA: 1,
  ArrowLeft: 1,
  KeyS: 2,
  ArrowDown: 2,
  KeyD: 3,
  ArrowRight: 3,
}
function reserved(key: string) {
  return key === 'R' || Object.hasOwn(movement, code(key))
}
export const rows = defaults.rows
const positions = rows.flatMap((row) =>
  row.skills.map((id, i) => ({ id, key: row.keys[i], color: row.color, divider: i === 0 })),
)
export const capacity = positions.length
const special: Record<string, string> = {
  Space: '空格',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
}
export function label(key: string) {
  return Object.hasOwn(special, key) ? special[key] : key.replace(/^Numpad/, 'N')
}
export function keyName(code: string) {
  if (code === 'Backquote') return '~'
  if (/^Key[A-Z]$|^Digit[0-9]$/.test(code)) return code.at(-1)!
  if (Object.hasOwn(special, code) || /^Numpad\d$/.test(code)) return code
  return ''
}
export function code(key: string) {
  if (key === '~') return 'Backquote'
  return /^[A-Z]$/.test(key) ? 'Key' + key : /^\d$/.test(key) ? 'Digit' + key : key
}
export function keyOf(loadout: Layout, binding: Binding) {
  return typeof binding === 'number' ? loadout.keys[binding] : loadout.controls[binding]
}
const bindings: Binding[] = [...positions.keys(), ...controlsList]
function assign(layout: Layout, target: Binding, key: string) {
  if (typeof target === 'number') layout.keys[target] = key
  else layout.controls[target] = key
}
// Swap bindings without changing which skill occupies either position.
export function rebind(layout: Layout, target: Binding, key: string) {
  if (reserved(key) || !key || keyName(code(key)) !== key) throw new Error('不可用的按键')
  const conflict = bindings.find((b) => b !== target && keyOf(layout, b) === key)
  if (conflict !== undefined) assign(layout, conflict, keyOf(layout, target))
  assign(layout, target, key)
  return conflict
}

export function equip(layout: Layout, to: number, id: string) {
  if (!Number.isInteger(to) || to < 0 || to >= capacity) return
  const from = id ? layout.ids.indexOf(id) : -1
  if (from >= 0) layout.ids[from] = layout.ids[to]
  layout.ids[to] = id
}

export function defaultLayout(entries?: Entries): Layout {
  const available = entries && new Set(entries.map((e) => e.program.id))
  const ids = positions.map((p) => (!available || available.has(p.id) ? p.id : ''))
  if (available) {
    for (const id of ids) available.delete(id)
    available.delete('counter')
    const extra = [...available]
    for (let i = 0; i < ids.length && extra.length; i++) if (!ids[i]) ids[i] = extra.shift()!
  }
  const links: Record<string, string> = {}
  for (const chain of defaults.chains) for (let i = 1; i < chain.length; i++) links[chain[i - 1]] = chain[i]
  return {
    ids,
    keys: positions.map((p) => p.key),
    controls: { ...defaults.controls },
    links,
    demo: defaults.demo,
  }
}
export function readLayout(data: string | null, entries: Entries): Layout {
  if (!data || data.length > 100000) return defaultLayout(entries)
  try {
    const v = JSON.parse(data)
    const id = (s: unknown): s is string => typeof s === 'string' && s.length <= 160
    const valid = (list: unknown): list is string[] =>
      Array.isArray(list) && list.length === capacity && list.every(id)
    if (
      !valid(v.ids) ||
      !valid(v.keys) ||
      !v.controls ||
      !id(v.demo) ||
      !v.links ||
      typeof v.links !== 'object' ||
      Array.isArray(v.links)
    )
      return defaultLayout(entries)
    const ids = v.ids.filter(Boolean)
    const keys = bindings.map((b) => keyOf(v, b))
    if (
      new Set(ids).size !== ids.length ||
      new Set(keys).size !== keys.length ||
      keys.some((k) => !id(k) || !k || reserved(k) || keyName(code(k)) !== k)
    )
      return defaultLayout(entries)
    const links = Object.entries(v.links).filter(([a, b]) => id(a) && id(b) && a !== b)
    return {
      ids: v.ids,
      keys: v.keys,
      controls: Object.fromEntries(controlsList.map((b) => [b, v.controls[b]])) as Layout['controls'],
      links: Object.fromEntries(links) as Layout['links'],
      demo: v.demo,
    }
  } catch {
    return defaultLayout(entries)
  }
}
export function nextId(layout: Layout, from: string) {
  return Object.hasOwn(layout.links, from) ? layout.links[from] : ''
}
// The automatic demonstration follows the same links as the manual guide. Stop on a cycle.
export function demoRoute(layout: Layout) {
  const ids: string[] = []
  let id = layout.demo
  while (id && layout.ids.includes(id) && !ids.includes(id)) {
    ids.push(id)
    id = nextId(layout, id)
  }
  return ids.length >= 2 ? ids : []
}

type Slot = {
  position: number
  slot: number
  key: string
  label: string
  color: string
  divider: boolean
  next?: number
}
export function shortcuts(entries: Entries, layout = defaultLayout(entries)) {
  const lookup = new Map(entries.map((e, i) => [e.program.id, i]))
  const bySlot: (Slot | undefined)[] = []
  const byCode = new Map<string, Binding>()
  for (const action of controlsList) byCode.set(code(layout.controls[action]), action)
  const order: Slot[] = positions.map((p, position) => {
    const id = layout.ids[position],
      key = layout.keys[position]
    const slot = lookup.get(id) ?? -1
    const item: Slot = {
      position,
      slot,
      key,
      label: label(key),
      color: p.color,
      divider: position > 0 && p.divider,
    }
    if (slot >= 0) {
      const next = nextId(layout, id)
      if (next && layout.ids.includes(next)) item.next = lookup.get(next)
      bySlot[slot] = item
      byCode.set(code(key), slot)
    }
    return item
  })
  return {
    order,
    bySlot,
    byCode,
    cycle: order.filter((p) => p.slot >= 0).map((p) => p.slot),
    dividers: rows.length - 1,
  }
}
