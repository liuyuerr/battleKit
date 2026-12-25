import defaults from './loadout.json'
import jobKits from '../../content/jobs.json'
import { JOBS, type Job } from '../../packages/schema/model'

export type Control = keyof typeof defaults.controls
export type Binding = number | Control
export type Profile = Job | 'mixed'
type Deck = {
  ids: string[]
  links: Record<string, string>
  demo: string
}
export type Layout = Deck & {
  presetVersion: number
  keys: string[]
  controls: Record<Control, string>
  profile?: Profile
  saved?: Partial<Record<Profile, Deck>>
}
type Entries = readonly { program: { id: string } }[]
export const controlNames: Record<Control, string> = {
  basic: '普攻',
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
const presetVersion = 2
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

export function defaultLayout(entries?: Entries, profile: Profile = 'mixed'): Layout {
  const kit = profile === 'mixed' ? undefined : jobKits[profile]
  const available = entries && new Set(entries.map((e) => e.program.id))
  const ids = (kit?.ids ?? positions.map((p) => p.id)).map((id) =>
    !available || available.has(id) ? id : '',
  )
  if (available) {
    for (const id of ids) available.delete(id)
    available.delete('counter')
    for (const job of JOBS) available.delete(jobKits[job].basic)
    const extra = [...available]
    for (let i = 0; i < ids.length && extra.length; i++) if (!ids[i]) ids[i] = extra.shift()!
  }
  const links: Record<string, string> = {}
  for (const chain of kit?.chains ?? defaults.chains)
    for (let i = 1; i < chain.length; i++) links[chain[i - 1]] = chain[i]
  return {
    presetVersion,
    profile,
    saved: {},
    ids,
    keys: positions.map((p) => p.key),
    controls: { ...defaults.controls },
    links,
    demo: kit?.chains[0][0] ?? defaults.demo,
  }
}

export function switchProfile(layout: Layout, profile: Profile, entries: Entries): Layout {
  const { ids, links, demo } = layout
  const previous = layout.profile ?? 'mixed'
  if (previous === profile) return layout
  const saved = { ...layout.saved, [previous]: { ids, links, demo } }
  const deck = saved[profile] ?? defaultLayout(entries, profile)
  delete saved[profile]
  return { ...layout, profile, saved, ids: deck.ids, links: deck.links, demo: deck.demo }
}

// Switching professions used to store even an untouched preset. Upgrade only exact matches,
// and mark future saves so an intentional switch back to the original layout survives reload.
function upgradePresets(layout: Layout) {
  if (
    positions.some((p, i) => layout.keys[i] !== p.key) ||
    controlsList.some((k) => layout.controls[k] !== defaults.controls[k])
  )
    return
  for (const job of ['archer', 'mage'] as const) {
    const deck = layout.profile === job ? layout : layout.saved?.[job]
    if (!deck) continue
    const old = defaultLayout(undefined, job)
    if (job === 'archer') equip(old, old.keys.indexOf('Z'), 'star_rain')
    else {
      old.links.fireball = 'ignition'
      old.links.ignition = 'detonate'
      delete old.links.detonate
    }
    if (
      old.demo !== deck.demo ||
      old.ids.some((id, i) => id !== deck.ids[i]) ||
      Object.keys(old.links).length !== Object.keys(deck.links).length ||
      Object.entries(old.links).some(([from, to]) => deck.links[from] !== to)
    )
      continue
    const updated = defaultLayout(undefined, job)
    deck.ids = updated.ids
    deck.links = updated.links
  }
}
export function readLayout(data: string | null, entries: Entries): Layout {
  if (!data || data.length > 100000) return defaultLayout(entries)
  try {
    const v = JSON.parse(data)
    const id = (s: unknown): s is string => typeof s === 'string' && s.length <= 160
    const valid = (list: unknown): list is string[] =>
      Array.isArray(list) && list.length === capacity && list.every(id)
    const deck = (x: Partial<Deck> | undefined): Deck | undefined => {
      if (
        !x ||
        !valid(x.ids) ||
        !id(x.demo) ||
        !x.links ||
        typeof x.links !== 'object' ||
        Array.isArray(x.links)
      )
        return
      const ids = x.ids.filter(Boolean)
      if (new Set(ids).size !== ids.length) return
      const links = Object.entries(x.links).filter(([a, b]) => id(a) && id(b) && a !== b)
      return { ids: x.ids, demo: x.demo, links: Object.fromEntries(links) }
    }
    const current = deck(v)
    if (!current || !valid(v.keys) || !v.controls) return defaultLayout(entries)
    // v1 stored J as counter. Respect user rebindings and allocate a spare only on conflict.
    if (!Object.hasOwn(v.controls, 'basic')) {
      const taken = new Set([...v.keys, ...Object.values(v.controls)])
      const spare = [...'LJUTYOPMN567890BCEFGHIKQVXZ1234'].find((key) => !taken.has(key))
      if (v.controls.counter === 'J') {
        v.controls.counter = spare
        v.controls.basic = 'J'
      } else v.controls.basic = taken.has('J') ? spare : 'J'
    }
    const keys = bindings.map((b) => keyOf(v, b))
    if (
      new Set(keys).size !== keys.length ||
      keys.some((k) => !id(k) || !k || reserved(k) || keyName(code(k)) !== k)
    )
      return defaultLayout(entries)
    const profile: Profile = JOBS.includes(v.profile) ? v.profile : 'mixed'
    const saved: Layout['saved'] = {}
    for (const name of ['mixed', ...JOBS] as const) {
      const value = deck(v.saved?.[name])
      if (value && name !== profile) saved[name] = value
    }
    const result: Layout = {
      ...current,
      presetVersion,
      profile,
      saved,
      keys: v.keys,
      controls: Object.fromEntries(controlsList.map((b) => [b, v.controls[b]])) as Layout['controls'],
    }
    if (v.presetVersion === undefined) upgradePresets(result)
    return result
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
