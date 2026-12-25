import { OPS, TRACKS, type Cue, type Field, type Op, type Operation } from '../schema/model'
import type { Actor, Cast, Context, ExtensionInstruction } from './model'
import type { TargetOptions } from './targeting'

export interface SpawnOptions {
  kind: string
  ticks: number
  interval: number
  offset: number
}

/** A synchronous callback for trusted application code. Context is valid only during this step. */
export interface CommandContext<Params extends object = {}> {
  step: ExtensionInstruction & Params & Record<string, unknown>
  cast: Cast
  caster: Actor
  target?: Actor
  point?: Readonly<NonNullable<Context['point']>>
  emitter?: Readonly<NonNullable<Context['emitter']>>
  time: number
  selectTargets(options?: TargetOptions): Actor[]
  getTargetList(list?: string): Actor[]
  emit(signal: string): void
  cue(cue: Cue, ticks: number, scale: number): void
  spawn(options: SpawnOptions): boolean
}

export type CommandHandler<Params extends object = {}> = (ctx: CommandContext<Params>) => void
export interface CommandDefinition<Params extends object = {}> {
  op: string
  name: string
  track: string
  color: string
  hint: string
  fields: readonly Field[]
  /** Local names such as "applied". World automatically emits "start". */
  signals: readonly string[]
  handler: CommandHandler<Params>
}

// Metadata and callbacks are separate so CLI/editor serialization never includes code.
export const operationTable: Record<Op, Operation> = Object.create(null)
const handlers = new Map<string, CommandHandler>()
export const isExtension = (op: string) => handlers.has(op)
export const commandHandler = (op: string) => handlers.get(op)
export let commandRevision = 0
const listeners = new Set<() => void>()
export function onCommandsChanged(callback: () => void) {
  listeners.add(callback)
}
function changed() {
  commandRevision++
  for (const update of listeners) update()
}

// Compiled fields and control flow must never come from a plugin's editable parameters.
const reserved = [
  'op',
  'id',
  'index',
  'label',
  'disabled',
  'start',
  'endExclusive',
  'on',
  'when',
  'condition',
  'repeat',
  'every',
  'order',
  'handler',
  'signals',
  'constructor',
  'prototype',
  '__proto__',
]
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const identifier = /^[a-z][a-zA-Z0-9_]{0,47}$/

function fieldCopy(f: Field, keys: Set<string>): Field {
  if (!f || !text(f.key) || !identifier.test(f.key) || keys.has(f.key) || !text(f.title))
    throw new Error('扩展命令字段无效、重复或保留 ' + f?.key)
  keys.add(f.key)
  const value = f.default
  const invalid = () => {
    throw new Error('扩展命令字段定义或默认值无效 ' + f.key)
  }
  switch (f.type) {
    case 'number':
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        (f.min !== undefined && (!Number.isFinite(f.min) || value < f.min)) ||
        (f.max !== undefined && (!Number.isFinite(f.max) || value > f.max)) ||
        (f.step !== undefined && (!Number.isFinite(f.step) || f.step <= 0)) ||
        (f.step === 1 && !Number.isInteger(value))
      )
        invalid()
      break
    case 'choice': {
      const choices = new Set<string>()
      if (!Array.isArray(f.options)) return invalid()
      const options = f.options.map((pair) => {
        if (!Array.isArray(pair) || !text(pair[0]) || !text(pair[1]) || choices.has(pair[0])) invalid()
        choices.add(pair[0])
        return Object.freeze([pair[0], pair[1]] as const)
      })
      if (typeof value !== 'string' || !choices.has(value)) invalid()
      return Object.freeze({ ...f, options: Object.freeze(options) })
    }
    case 'boolean':
      if (typeof value !== 'boolean') invalid()
      break
    case 'text':
    case 'buff':
    case 'projectile': {
      const pattern = f.pattern && new RegExp(f.pattern, 'u')
      if (
        typeof value !== 'string' ||
        (value !== '' &&
          (!value.trim() || Array.from(value).length > 48 || (pattern && !pattern.test(value))))
      )
        invalid()
      break
    }
    default:
      invalid()
  }
  return Object.freeze({ ...f })
}

/** Register before opening the editor or compiling data. Unregistering affects future compiles only. */
export function registerCommand<Params extends object = {}>(
  definition: CommandDefinition<Params>,
): () => void {
  const { op, name, track, color, hint, handler } = definition
  if (
    !text(op) ||
    !/^[A-Z][a-zA-Z0-9]{0,31}$/.test(op) ||
    [...OPS, 'Buff', 'Projectile'].some((key) => key.toLowerCase() === op.toLowerCase())
  )
    throw new Error('扩展命令名无效或已注册 ' + op)
  if (
    typeof handler !== 'function' ||
    !text(name) ||
    !text(hint) ||
    !text(color) ||
    !TRACKS.includes(track) ||
    !Array.isArray(definition.fields) ||
    !Array.isArray(definition.signals)
  )
    throw new Error('扩展命令缺少合法的处理函数、轨道或描述 ' + op)
  const keys = new Set(reserved)
  const fields = definition.fields.map((f) => fieldCopy(f, keys))
  const unique = new Set<string>()
  for (const key of definition.signals) {
    if (!text(key) || !identifier.test(key) || unique.has(key))
      throw new Error('扩展命令信号无效或重复 ' + key)
    unique.add(key)
  }
  unique.delete('start')
  const signals = ['start', ...unique]
  Object.freeze(fields)
  Object.freeze(signals)
  const entry = Object.freeze({ name, track, hint, color, fields, signals, triggerable: true })
  operationTable[op] = entry
  handlers.set(op, handler as CommandHandler)
  OPS.push(op)
  changed()
  return () => {
    if (operationTable[op] !== entry) return
    delete operationTable[op]
    handlers.delete(op)
    OPS.splice(OPS.indexOf(op), 1)
    changed()
  }
}
