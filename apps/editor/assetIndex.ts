import { CATALOG, PROJECTILE_FIELDS } from '../../packages/schema/catalog'
import { ICONS, POSES, type Buff, type Projectile, type Skill } from '../../packages/schema/model'
import type { Sprite } from '../../packages/renderer/art'
import { resourceRefs } from './commands'
import { unique, type Resource } from './doc'

export type Usage = {
  skill?: Skill
  event?: string
  resource?: Resource
  prototypeId?: string
  buff?: string
  label: string
  disabled?: boolean
}
export type ArtEntry = {
  id: string
  name: string
  origin: 'builtin' | 'local' | 'missing'
  kind: 'cue' | 'appearance' | 'sprite'
  sprite?: Sprite
  links: Usage[]
}
const artNames = new Set<string>([...ICONS, ...POSES, 'none'])
const cueNames = CATALOG.PlayCue.fields.find((f) => f.key === 'cue')!.options!
const skins = PROJECTILE_FIELDS.find((f) => f.key === 'appearance')!.options!
export const motionNames = Object.fromEntries(PROJECTILE_FIELDS.find((f) => f.key === 'motion')!.options!)
// Editor index includes disabled and unbound resources. Exports still pack live dependencies only.
export function effectsIn(
  skills: readonly Skill[],
  sprites: readonly Sprite[],
  shared: Record<string, Buff>,
  prototypes: Readonly<Record<string, Projectile>> = {},
) {
  const known = new Map<string, ArtEntry>()
  for (const [id, name] of cueNames) known.set(id, { id, name, origin: 'builtin', kind: 'cue', links: [] })
  for (const [id, name] of skins)
    known.set(id, { id, name, origin: 'builtin', kind: 'appearance', links: [] })
  for (const sprite of sprites)
    known.set(sprite.id, {
      id: sprite.id,
      name: sprite.id,
      origin: 'local',
      kind: 'sprite',
      sprite,
      links: [],
    })
  function ref(id: string | undefined, link: Usage) {
    if (!id || id === 'none') return
    let item = known.get(id)
    if (!item) {
      if (artNames.has(id)) return
      item = { id, name: id, origin: 'missing', kind: 'sprite', links: [] }
      known.set(id, item)
    }
    item.links.push(link)
  }
  function actionRefs(def: Projectile, from: Usage) {
    for (const a of Object.values(def.actions ?? {}))
      for (const cmd of Object.values(a.steps))
        if (cmd.op === 'PlayCue')
          ref(cmd.cue ?? cueNames[0][0], {
            ...from,
            label: from.label + ' · ' + a.name,
            disabled: cmd.disabled,
          })
  }
  for (const skill of skills) {
    if (!artNames.has(skill.icon) || known.get(skill.icon)?.sprite)
      ref(skill.icon, { skill, label: '技能图标' })
    for (const [event, s] of Object.entries(skill.steps)) {
      if (s.op === 'PlayCue' || s.op === 'Pose') {
        if (s.op === 'Pose' && (!s.pose || (artNames.has(s.pose) && !known.get(s.pose)?.sprite))) continue
        ref(s.op === 'Pose' ? s.pose : (s.cue ?? cueNames[0][0]), {
          skill,
          event,
          label: s.label || event,
          disabled: s.disabled,
        })
      }
    }
    for (const [id, p] of Object.entries(skill.projectiles ?? {})) {
      actionRefs(p, { skill, label: p.name, resource: { type: 'projectiles', id } })
      ref(p.appearance ?? skins[0][0], {
        skill,
        label: '投射物 · ' + p.name,
        resource: { type: 'projectiles', id },
      })
    }
    for (const [id, b] of Object.entries(skill.buffs ?? {})) {
      if (!b.scope || b.scope === 'skill')
        ref(b.tickCue, { skill, resource: { type: 'buffs', id }, label: '周期 · ' + b.name })
    }
  }
  for (const [buff, b] of Object.entries(shared)) ref(b.tickCue, { buff, label: '公共状态 · ' + b.name })
  for (const [prototypeId, p] of Object.entries(prototypes)) {
    ref(p.appearance ?? skins[0][0], { prototypeId, label: '独立投射物 · ' + p.name })
    actionRefs(p, { prototypeId, label: p.name })
  }
  return Array.from(known.values())
}

export interface ProjectileEntry {
  id: string
  def: Projectile
  owners: { skill: Skill; events: string[] }[]
  uses: number
  registered?: boolean
  conflict: boolean
}
function stable(value: unknown): string {
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return (
      '{' +
      Object.keys(obj)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stable(obj[k]))
        .join(',') +
      '}'
    )
  }
  return JSON.stringify(value)
}
// Never merge two projectiles solely because the author typed the same ID in two skills.
export function projectilesIn(
  skills: readonly Skill[],
  prototypes: Readonly<Record<string, Projectile>> = {},
) {
  const groups = new Map<string, Map<string, ProjectileEntry>>()
  const items: ProjectileEntry[] = []
  function obtain(id: string, def: Projectile) {
    const versions = groups.get(id) ?? new Map<string, ProjectileEntry>()
    groups.set(id, versions)
    const signature = stable(def)
    let group = versions.get(signature)
    if (!group) {
      group = { id, def, owners: [], uses: 0, conflict: versions.size > 0 }
      if (versions.size === 1) versions.values().next().value!.conflict = true
      versions.set(signature, group)
      items.push(group)
    }
    return group
  }
  for (const [id, def] of Object.entries(prototypes)) obtain(id, def).registered = true
  for (const skill of skills) {
    if (!skill.projectiles) continue
    const users = new Map<string, string[]>()
    for (const [key, s] of Object.entries(skill.steps)) {
      for (const ref of resourceRefs(s, 'projectile')) {
        const list = users.get(ref.id) ?? []
        if (!list.includes(key)) list.push(key)
        users.set(ref.id, list)
      }
    }
    for (const [id, def] of Object.entries(skill.projectiles)) {
      const group = obtain(id, def)
      const events = users.get(id) ?? []
      group.owners.push({ skill, events })
      group.uses += events.length
    }
  }
  return items
}

/** Copy a prototype into a skill. Listeners, coordinates and gameplay belong to its source skill. */
export function assignProjectile(skill: Skill, row: Pick<ProjectileEntry, 'id' | 'def'>, frame?: number) {
  const defs = (skill.projectiles ??= {})
  const keys = Object.keys(defs)
  let id = row.id
  if (Object.hasOwn(defs, id) && stable(defs[id]) !== stable(row.def)) {
    const prefix = id.slice(0, 88) + '_'
    id =
      keys.find(
        (k) =>
          k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length)) && stable(defs[k]) === stable(row.def),
      ) ?? ''
    if (!id) {
      let next = 2
      while (Object.hasOwn(defs, prefix + next)) next++
      id = prefix + next
    }
  }
  if (!Object.hasOwn(defs, id)) defs[id] = structuredClone(row.def)
  if (frame === undefined) return { id }
  const launch = unique('launch', Object.keys(skill.steps))
  skill.steps[launch] = {
    op: 'SpawnProjectile',
    label: '发射' + Array.from(row.def.name).slice(0, 28).join(''),
    projectile: id,
    start: Math.max(0, Math.min(skill.duration - 1, frame)),
  }
  return { id, launch }
}
