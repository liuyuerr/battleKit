import { conditionAtoms, usesBuff } from './conditions'
import type { FieldKey, ProjectileFieldKey, SpanOp } from '../schema/catalog'
import { PROJECTILE_CATALOG, BUFF_FIELDS, CATALOG, PROJECTILE_FIELDS, defaults } from '../schema/catalog'
import {
  isHitEvent,
  type Skill,
  type StepFields,
  type BuiltinOp,
  type Buff,
  type ProjectileAction,
  type ProjectileStep,
  type ProjectileOp,
  type Projectile,
} from '../schema/model'
import { commandHandler, type CommandHandler } from '../runtime/commands'
import { isPublic, landingLauncher, parseCondition, validate, type Condition } from './validate'
export * from './validate'

type Header = Pick<StepFields, 'start' | 'on' | 'when' | 'repeat' | 'every'> &
  Required<Pick<StepFields, 'order' | 'element' | 'label'>> & {
    id: string
    condition?: Condition
    index: number
  }
// Only catalog parameters have defaults. Scheduling fields keep their actual optionality.
export type Command<O extends BuiltinOp> = O extends BuiltinOp
  ? Header & { op: O; handler?: never; signals?: never } & Required<Pick<StepFields, FieldKey<O>>> &
      (O extends SpanOp ? { start: number; endExclusive: number } : { endExclusive?: never }) &
      (O extends 'BeginStage' ? { start: number } : {})
  : never
export type SpanCommand = Command<SpanOp>
export type ExtensionInstruction = Header & {
  op: string
  handler?: CommandHandler
  signals: readonly string[]
  endExclusive?: never
  target?: StepFields['target']
}
export type Instruction = Command<Exclude<BuiltinOp, 'Damage'>> | ExtensionInstruction
// A projectile command has its own timing and a smaller field set than its character namesake.
export type ProjectileCommand<O extends ProjectileOp = ProjectileOp> = O extends ProjectileOp
  ? Pick<ProjectileStep, 'start' | 'on'> & {
      op: O
      id: string
      label: string
      element: Skill['element']
    } & Required<Pick<ProjectileStep, ProjectileFieldKey<O>>> &
      (O extends 'MoveProjectile'
        ? { start: number; endExclusive: number }
        : O extends 'HitEvent'
          ? { metric: 'none'; target: 'hit'; on: 'hit' }
          : O extends 'FindTarget'
            ? { start: number }
            : {})
  : never
export type ProjectileMove = ProjectileCommand<'MoveProjectile'>
export type ProjectileSearch = ProjectileCommand<'FindTarget'>
export type ProjectileActionPlan = Omit<ProjectileAction, 'steps'> & {
  schedule: Record<string, ProjectileCommand[]>
}
export type ProjectilePlan = Required<Omit<Projectile, 'timeline' | 'actions' | 'startAction'>> & {
  frames?: Record<number, string[]>
  startAction?: string
  actions?: Record<string, ProjectileActionPlan>
}

/** Compile local frame commands and exits into the same JSON-safe sparse tables.
 * Namespacing keeps a projectile hit separate from same-named launcher steps. */
function compileActions(pid: string, actions: Record<string, ProjectileAction>, element: Skill['element']) {
  return Object.fromEntries(
    Object.entries(actions).map(([key, { steps, ...meta }]) => {
      const schedule: ProjectileActionPlan['schedule'] = {}
      // Field names are stable tie-breakers, never the authority for finding a
      // target before consuming it or notifying the launcher about a contact.
      const order = { FindTarget: 0, MoveProjectile: 1, HitEvent: 2, PlayCue: 3, EmitSignal: 4 }
      for (const id of Object.keys(steps).sort(
        (a, b) => order[steps[a].op] - order[steps[b].op] || (a < b ? -1 : a > b ? 1 : 0),
      )) {
        const src = steps[id]
        if (src.disabled) continue
        const d = PROJECTILE_CATALOG[src.op],
          when = src.on ?? src.start!
        const cmd = {
          ...defaults(d.fields),
          element,
          label: d.name,
          ...(src.op === 'HitEvent' ? { metric: 'none', target: 'hit' } : {}),
          ...src,
          id: '@' + pid + '/' + key + '/' + id,
        } as ProjectileCommand
        ;(schedule[when] ??= []).push(cmd)
      }
      return [key, { ...meta, schedule }]
    }),
  )
}

/** Expand once per definition at compile time, shared by every instance and launcher.
 * A sparse table keeps lookups constant-time and survives JSON plan export. */
function compileProjectile(id: string, p: Projectile, element: Skill['element']) {
  const { timeline, actions, ...fields } = p
  const def = { ...defaults(PROJECTILE_FIELDS), element, ...fields } as ProjectilePlan
  if (actions) def.actions = compileActions(id, actions, def.element)
  if (timeline) {
    const frames: Record<number, string[]> = {}
    for (const name of Object.keys(timeline).sort()) {
      const row = timeline[name]
      for (let j = 0; j < (row.repeat ?? 1); j++) {
        const tick = row.start + j * (row.every ?? 1)
        ;(frames[tick] ??= []).push(name)
      }
    }
    def.frames = frames
  }
  return def
}
export interface Program {
  id: string
  name: string
  duration: number
  cooldown: number
  actionType?: Skill['actionType']
  job?: Skill['job']
  castMode?: Skill['castMode']
  ultimate?: boolean
  hasInput: boolean
  element: Skill['element']
  schedule: ReadonlyMap<number, Instruction[]>
  listeners: ReadonlyMap<string, Instruction[]>
  buffs: Record<string, Required<Buff>>
  projectiles: Record<string, ProjectilePlan>
  ops: Instruction[]
}
function put(map: Map<number, Instruction[]>, key: number, i: Instruction): void
function put(map: Map<string, Instruction[]>, key: string, i: Instruction): void
function put(map: Map<any, Instruction[]>, key: any, i: Instruction) {
  const list = map.get(key)
  if (list) list.push(i)
  else map.set(key, [i])
}
const compare = (a: Instruction, b: Instruction) =>
  Number(b.op === 'BeginStage') - Number(a.op === 'BeginStage') ||
  a.order - b.order ||
  (a.id < b.id ? -1 : a.id === b.id ? 0 : 1)
export function compile(data: unknown): Program {
  validate(data)
  const s = data
  const schedule = new Map<number, Instruction[]>(),
    listeners = new Map<string, Instruction[]>()
  const buffs = Object.fromEntries(
    Object.entries(s.buffs ?? {}).map(([id, b]) => [
      id,
      { ...defaults(BUFF_FIELDS), element: isPublic(b) ? 'physical' : s.element, ...b },
    ]),
  ) as Program['buffs']
  const projectiles = Object.fromEntries(
    Object.entries(s.projectiles ?? {}).map(([id, p]) => [id, compileProjectile(id, p, s.element)]),
  ) as Program['projectiles']
  const ops: Instruction[] = []
  for (const [id, src] of Object.entries(s.steps)) {
    if (src.disabled) continue
    const op = src.op === 'Damage' ? 'HitEvent' : src.op
    const d = CATALOG[op]
    const handler = commandHandler(op)
    const params = defaults(d.fields)
    const i = {
      ...params,
      element: handler ? (params.element ?? s.element) : s.element,
      label: d.name,
      order: 0,
      ...src,
      op,
      id,
      index: ops.length,
      condition: src.when ? parseCondition(src.when) : undefined,
      ...(handler ? { handler, signals: d.signals } : {}),
    } as Instruction
    // Legacy fall prototypes stored the launch height in the definition. A step may override it.
    if (!i.signals && i.op === 'SpawnProjectile' && src.offsetY === undefined) {
      const def = projectiles[i.projectile]
      if (def.motion === 'fall' && (!i.socket || i.anchor === 'point' || i.anchor === 'world'))
        i.offsetY = def.height
    }
    ops.push(i)
    if (src.on) put(listeners, src.on, i)
    else for (let j = 0; j < (src.repeat ?? 1); j++) put(schedule, src.start! + j * (src.every ?? 1), i)
  }
  for (const list of schedule.values()) list.sort(compare)
  for (const list of listeners.values()) list.sort(compare)
  return {
    id: s.id,
    name: s.name,
    ...(s.actionType ? { actionType: s.actionType } : {}),
    ...(s.job ? { job: s.job } : {}),
    ...(s.castMode ? { castMode: s.castMode } : {}),
    ...(s.ultimate ? { ultimate: true } : {}),
    duration: s.duration,
    cooldown: s.cooldown ?? 0,
    element: s.element,
    buffs,
    projectiles,
    ops,
    schedule,
    listeners,
    hasInput: ops.some((s) => s.op === 'InputWindow'),
  }
}
/** Export only gameplay dependencies. The result stays valid v1 source for every target. */
export function stripEditorData(s: Skill): Skill {
  validate(s)
  const out = structuredClone(s)
  delete out.description
  delete out.design
  delete out.category
  delete out.variantOf
  delete out.demo
  const conditions = new Map(Object.values(out.steps).map((step) => [step, conditionAtoms(step.when)]))
  for (const [key, step] of Object.entries(out.steps)) {
    delete step.label
    if (
      step.disabled &&
      !Object.values(out.steps).some((x) => {
        return (
          x.on?.startsWith(key + '.') ||
          landingLauncher(x) === key ||
          (x.op === 'EndProjectile' && x.launcher === key) ||
          conditions
            .get(x)!
            .some(
              (c) =>
                (c.kind === 'signal' && c.name.startsWith(key + '.')) ||
                (step.op === 'SetVariable' && c.kind === 'var' && c.name === step.variable),
            )
        )
      })
    )
      delete out.steps[key]
  }
  const used = Object.values(out.steps)
  const references = (type: 'buff' | 'projectile', id: string) =>
    used.some((step) =>
      CATALOG[step.op].fields.some((f) => f.type === type && (step[f.key] ?? f.default) === id),
    )
  for (const id of Object.keys(out.buffs ?? {})) {
    if (
      references('buff', id) ||
      used.some((x) => {
        return (
          (x.op === 'SettleBuff' && !x.buff && x.tag === out.buffs![id].tag) ||
          (isHitEvent(x.op) &&
            x.metric &&
            x.metric !== 'none' &&
            !x.buff &&
            (!x.tag || x.tag === out.buffs![id].tag)) ||
          x.on?.startsWith('buff.' + id + '.') ||
          conditions.get(x)!.some((c) => usesBuff(c, id))
        )
      })
    )
      continue
    delete out.buffs![id]
  }
  for (const [id, def] of Object.entries(out.projectiles ?? {})) {
    if (!references('projectile', id)) delete out.projectiles![id]
    else {
      for (const row of Object.values(def.timeline ?? {})) delete row.label
      for (const act of Object.values(def.actions ?? {}))
        for (const [sid, cmd] of Object.entries(act.steps)) {
          if (cmd.disabled && cmd.op !== 'EmitSignal') delete act.steps[sid]
          else delete cmd.label
        }
    }
  }
  if (out.buffs && !Object.keys(out.buffs).length) delete out.buffs
  if (out.projectiles && !Object.keys(out.projectiles).length) delete out.projectiles
  validate(out)
  return out
}
